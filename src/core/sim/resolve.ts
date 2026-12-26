import {
  buildBurstStaminaMultiplier,
  buildBurstTimingBonus,
  buildChainWrestlingBonus,
  buildClinchControlBonus,
  buildEscapeBonus,
  buildGrappleTransitionBonus,
  buildGuardRetentionBonus,
  buildMobilitySlipBonus,
  buildSubmissionDefenseBonus,
  buildSubmissionSetupBonus,
} from '../config/builds';
import { isLegLockSubmission } from '../config/submissions';
import { signatureBonusForAction } from '../config/backgrounds';
import { CALIBRATION as C } from '../config/calibration';
import { clamp, Rng, sigmoid } from '../rng';
import type {
  DamageDelta,
  EventImportance,
  FightAction,
  FightActionResult,
  FightEvent,
  RoundStatLine,
  StrikeAction,
  SubmissionName,
  WrestlingAction,
} from '../types/fight';
import type { Decision } from './ai';
import { effective, spendStamina } from './effective';
import { isCombination, isKick, isSpinning, STRIKE_PROFILE } from './strikes';
import {
  addDamage,
  GROUND_VALUE,
  isStocktonSide,
  isVikingBerserkerMovement,
  isVikingBerserkerSide,
  opponentOf,
  publicPosition,
  resetToStanding,
  totalLegDamage,
  zeroDamage,
  type FightState,
  type GroundPosition,
  type SideState,
} from './state';

export interface ResolveCtx {
  st: FightState;
  rng: Rng;
  push: (e: Omit<FightEvent, 'seq'>) => void;
}

export interface ResolveOutcome {
  timeUsed: number;
  /** Set when the action ended the fight. */
  finish: {
    method: 'ko' | 'tko-strikes' | 'tko-ground-strikes' | 'submission' | 'technical-submission';
    winnerIdx: 0 | 1;
    submissionName?: SubmissionName;
    finishingStrike?: StrikeAction;
  } | null;
}

const NO_FINISH: ResolveOutcome['finish'] = null;

function emptyDelta(): DamageDelta {
  return zeroDamage();
}

function statsOf(side: SideState): RoundStatLine[] {
  return [side.roundStats, side.fightStats];
}

function bump(side: SideState, key: keyof RoundStatLine, n = 1): void {
  for (const s of statsOf(side)) s[key] += n;
}

/** Records a strike attempt and, when landed, the landed counters for every dimension. */
function recordStrike(
  attacker: SideState,
  landed: boolean,
  significant: boolean,
  count: number,
  target: 'head' | 'body' | 'leg',
  zone: 'distance' | 'clinch' | 'ground'
): void {
  bump(attacker, 'totalStrikesAttempted', count);
  if (landed) bump(attacker, 'totalStrikesLanded', count);
  if (significant) {
    bump(attacker, 'sigStrikesAttempted', count);
    if (landed) bump(attacker, 'sigStrikesLanded', count);
    const tgtA = target === 'head' ? 'headAttempted' : target === 'body' ? 'bodyAttempted' : 'legAttempted';
    const tgtL = target === 'head' ? 'headLanded' : target === 'body' ? 'bodyLanded' : 'legLanded';
    bump(attacker, tgtA, count);
    if (landed) bump(attacker, tgtL, count);
    const zoneA = zone === 'distance' ? 'distanceAttempted' : zone === 'clinch' ? 'clinchAttempted' : 'groundAttempted';
    const zoneL = zone === 'distance' ? 'distanceLanded' : zone === 'clinch' ? 'clinchLanded' : 'groundLanded';
    bump(attacker, zoneA, count);
    if (landed) bump(attacker, zoneL, count);
  }
}

function zoneOf(st: FightState): 'distance' | 'clinch' | 'ground' {
  if (st.position.zone === 'standing') return 'distance';
  if (st.position.zone === 'clinch') return 'clinch';
  return 'ground';
}

/**
 * The share of a strike contest on the ground that the grappling domains decide. None standing,
 * and none over a fighter just knocked down, where it is still a striker's finishing moment.
 */
function groundShare(st: FightState, share: number): number {
  return st.position.zone === 'ground' && st.position.downedIdx === null && st.position.ground !== 'scramble' ? share : 0;
}

/** The grappling domain a fighter works from in the current ground position: offense on top, defense underneath. */
function groundRole(st: FightState, side: SideState, bonus = 0): number {
  return effective(st, side, st.position.controller === side.idx ? 'ground-offense' : 'ground-defense', { bonus });
}

/**
 * Damage scaling. Power is a product of striking effectiveness, division, build and
 * commitment. It is deliberately not a stored rating.
 */
function computeDamage(
  ctx: ResolveCtx,
  attacker: SideState,
  defender: SideState,
  name: StrikeAction,
  target: 'head' | 'body' | 'leg',
  power: number,
  quality: number
): DamageDelta {
  const prof = STRIKE_PROFILE[name];
  const st = ctx.st;
  const base =
    target === 'head' ? C.damage.baseCleanHead : target === 'body' ? C.damage.baseCleanBody : C.damage.baseCleanLeg;
  const groundBase = st.position.zone === 'ground' ? C.damage.baseGroundStrike / C.damage.baseCleanHead : 1;

  // Ground and pound force comes from posture and position as well as from the hands.
  const powerShare = groundShare(st, C.grappling.groundPowerGrapplingShare);
  const powerRating = effective(st, attacker, 'power') * (1 - powerShare) + (powerShare > 0 ? groundRole(st, attacker) : 0) * powerShare;
  const durability = effective(st, defender, 'strike-defense', { bonus: defender.base.durability - defender.base.striking });
  const skillTerm = 1 + (powerRating - 65) * 0.014;
  const durabilityTerm = 1 - (durability - 65) * C.damage.durabilityScale;
  const commitment = 0.55 + power * 0.75;
  const variance = 0.72 + ctx.rng.next() * 0.62;

  const magnitude =
    base *
    prof.damage *
    groundBase *
    skillTerm *
    clamp(durabilityTerm, 0.45, 1.6) *
    commitment *
    quality *
    attacker.powerFactor *
    variance;

  const d = emptyDelta();
  if (target === 'head') {
    d.head = magnitude;
    d.balance = magnitude * 0.35;
    if (ctx.rng.chance(clamp(C.damage.cutBaseChance * prof.cut * (1 + power), 0, 0.35))) {
      d.cut = magnitude * 0.8;
    }
    d.swelling = magnitude * 0.3;
  } else if (target === 'body') {
    d.body = magnitude;
  } else {
    // Kicks land on the lead leg most of the time.
    const leadLeft = attacker.fighter.stance !== 'southpaw';
    if (leadLeft) d.legLeft = magnitude;
    else d.legRight = magnitude;
  }
  return d;
}

function knockdownChance(
  st: FightState,
  attacker: SideState,
  defender: SideState,
  name: StrikeAction,
  target: 'head' | 'body' | 'leg',
  power: number
): number {
  if (target === 'leg') {
    // Leg kicks only drop a fighter whose legs are already badly compromised. It is a rare
    // knockdown in real fights; at the old threshold it was most of the knockdowns recorded.
    const legs = totalLegDamage(defender.damage);
    if (legs < C.knockdown.legDropThreshold) return 0;
    return clamp((legs - C.knockdown.legDropThreshold) * C.knockdown.legDropScale, 0, C.knockdown.legDropMax);
  }
  const prof = STRIKE_PROFILE[name];
  const strikeAdv = effective(st, attacker, 'power') - effective(st, defender, 'strike-defense');
  const durabilityDeficit = 70 - defender.base.durability;
  let p = C.knockdown.base * prof.knockdown * attacker.powerFactor;
  p *= 1 + clamp(strikeAdv, -30, 40) * C.knockdown.strikingScale;
  p *= 1 + clamp(durabilityDeficit, -35, 40) * C.knockdown.durabilityScale;
  p *= 1 + defender.damage.head * C.knockdown.accumulationScale;
  p *= 0.55 + power * 0.9;
  if (defender.stunSecondsRemaining > 0) p *= C.knockdown.stunnedMultiplier;
  if (defender.stamina < 35) p *= C.knockdown.fatiguedMultiplier;
  if (target === 'body') p *= 0.22;
  if (st.position.zone === 'ground') p *= 0.35;
  return clamp(p, 0, 0.75);
}

function importanceOf(result: FightActionResult, damage: DamageDelta, tags: string[]): EventImportance {
  if (tags.includes('knockdown') || tags.includes('finish')) return 'decisive';
  if (tags.includes('stun') || tags.includes('takedown') || tags.includes('submission-secured') || tags.includes('sweep')) return 'major';
  const total = damage.head + damage.body + damage.legLeft + damage.legRight;
  if (result === 'clean-land' && total > 7) return 'notable';
  if (result === 'clean-land') return 'minor';
  if (result === 'countered') return 'notable';
  return 'trivial';
}

/**
 * Non-automatic mental frustration check when facing Stockton pressure tactics.
 * Never mutates personality and never gives free combat stat advantages: high composure,
 * fight IQ, or disciplined temperaments can stay completely calm. Elevated frustration only
 * nudges the opponent's tactical risk and rushing in AI decisions.
 */
function maybeEscalateFrustration(
  ctx: ResolveCtx,
  source: SideState,
  target: SideState,
  baseAmount: number,
  tags: string[]
): void {
  if (!isStocktonSide(source)) return;
  const comp = target.sub?.composure ?? target.base.durability;
  const iq = target.sub?.fightIq ?? 55;
  const traits = target.fighter.personality?.traits ?? [];
  const hasCalmTrait =
    traits.includes('calm') ||
    traits.includes('disciplined') ||
    traits.includes('patient') ||
    traits.includes('humble');
  const hasVolatileTrait =
    traits.includes('hot-tempered') ||
    traits.includes('emotional') ||
    traits.includes('reckless') ||
    traits.includes('arrogant');
  const temperDial = target.fighter.personality ? (target.fighter.personality.temper - 50) / 150 : 0;
  const disciplineDial = target.fighter.personality ? (target.fighter.personality.discipline - 50) / 150 : 0;
  const calmTrait = clamp(
    (hasCalmTrait ? 0.58 : hasVolatileTrait ? 1.28 : 1.0) + temperDial - disciplineDial,
    0.35,
    1.5
  );
  const pressureFactor = 0.72 + target.plan.pressure * 0.45 + target.aggression * 0.2;
  const resistance = clamp(1 - ((comp - 50) * 0.008 + (iq - 50) * 0.006), 0.25, 1.35);
  const triggerChance = clamp(0.48 * resistance * calmTrait * (0.75 + pressureFactor * 0.2), 0.14, 0.85);
  if (!ctx.rng.chance(triggerChance)) return;

  const prev = target.frustration ?? 0;
  const gain = baseAmount * resistance * calmTrait * (0.65 + pressureFactor * 0.25);
  const next = clamp(prev + gain, 0, 100);
  target.frustration = next;
  if (next >= 22 && next - prev >= 3.5 && !tags.includes('opponent-frustrated')) {
    tags.push('opponent-frustrated');
    // Frustrated fighters may abandon patience slightly, never losing raw skill.
    target.aggression = clamp(target.aggression + 0.04, 0.1, 1.55);
    target.plan.caution = clamp(target.plan.caution - 0.03, 0.05, 0.95);
  }
}

// ---------------------------------------------------------------------------
// Striking
// ---------------------------------------------------------------------------

export function resolveStrike(ctx: ResolveCtx, attacker: SideState, dec: Decision, extraTags?: string[]): ResolveOutcome {
  const st = ctx.st;
  const defender = opponentOf(st, attacker);
  const action = dec.action as Extract<FightAction, { kind: 'strike' }>;
  const name = action.name;
  const prof = STRIKE_PROFILE[name];
  const target = dec.target ?? 'head';
  const zone = zoneOf(st);
  const power = dec.power;
  const stateBefore = publicPosition(st.position, attacker.idx);

  const isBurstStrike = isCombination(name) || power >= 0.75 || Boolean(extraTags?.includes('counter'));
  const stocktonStaminaMult =
    attacker.movementStyle === 'stockton-pressure-movement' &&
    (prof.cost === 'punch' || prof.cost === 'powerPunch')
      ? 0.91
      : 1;
  // Extended 6-8 punch exchanges visibly tax the attacker's gas tank.
  const longExchangeCostMult =
    prof.strikeCount >= 8 ? 1.24 : prof.strikeCount >= 7 ? 1.16 : prof.strikeCount >= 6 ? 1.1 : 1;
  const cost =
    C.stamina.costs[prof.cost] *
    (1 + power * 0.8) *
    attacker.plan.staminaMult *
    stocktonStaminaMult *
    longExchangeCostMult *
    buildBurstStaminaMultiplier(attacker.fighter.build, isBurstStrike);
  const spent = spendStamina(attacker, cost);

  // Accuracy contest. Technique difficulty and commitment both reduce the chance to land.
  // On the ground, landing depends on pinning the opponent as much as on hand skill, and avoiding
  // strikes depends on framing and tying up rather than head movement, so part of the contest is
  // the grappling one. Adding the grappling gap on top of the full striking contest still let a
  // good striker on his back shut out the ground and pound of a much better grappler, and a
  // takedown won the grappler almost nothing.
  const share = groundShare(st, C.grappling.groundStrikeGrapplingShare);
  const clinchStrikeEdge = zone === 'clinch' ? buildClinchControlBonus(attacker.fighter.build) : 0;
  const burstBonus = buildBurstTimingBonus(attacker.fighter.build, isBurstStrike);
  const atkStrike = effective(st, attacker, 'strike-offense', { bonus: -prof.difficulty - power * 5 + burstBonus + clinchStrikeEdge });
  const defStrike = effective(st, defender, 'strike-defense', { bonus: zone === 'distance' ? buildMobilitySlipBonus(defender.fighter.build) : 0 });
  const atkGround = share > 0 ? groundRole(st, attacker, -prof.difficulty - power * 5) : 0;
  const defGround = share > 0 ? groundRole(st, defender) : 0;
  const atk = atkStrike * (1 - share) + atkGround * share;
  const def = (defStrike * (1 - share) + defGround * share) * C.striking.defenseWeight;
  const sigStrike = signatureBonusForAction(attacker.fighter.signatureTechniques, name, stateBefore);

  // Bruce Lee / JKD signature kicks: modest, skill-scaled situational bonus (never automatic or overpowered).
  const isLeadingSideKick =
    name === 'leading-side-kick' ||
    name === 'straight-lead-leading-side-kick' ||
    name === 'leading-side-kick-cross' ||
    name === 'straight-lead-hook-leading-side-kick';
  const isJeetTek =
    name === 'jeet-tek' ||
    name === 'stop-kick-intercepting-cross' ||
    name === 'jeet-tek-lead-cross' ||
    name === 'stop-kick-side-step-hook';
  const oppPressuring =
    defender.aggression > 0.68 ||
    defender.movementStyle === 'forward-pressure' ||
    defender.movementStyle === 'stationary-pressure' ||
    defender.movementStyle === 'stockton-pressure-movement' ||
    defender.movementStyle === 'viking-berserker-movement' ||
    defender.plan.pressure > 0.6;
  const isVikingAttacker = isVikingBerserkerSide(attacker);
  const southpawAttacker = attacker.fighter.stance === 'southpaw';
  const isVikingLeftHand =
    isVikingAttacker &&
    zone !== 'ground' &&
    (southpawAttacker
      ? name === 'cross' || name === 'overhand' || name === 'hook-cross' || name === 'jab-cross' || name === 'jab-cross-hook' || name === 'body-jab-head-cross' || name === 'jab-slip-counter-cross'
      : name === 'hook' || name === 'lead-hook-rear-straight' || name === 'body-hook-head-hook' || name === 'jab-cross-hook' || name === 'hook-cross' || name === 'body-punch');
  let jkdBonus = 0;
  if (isLeadingSideKick) {
    const jkdSkill = attacker.sub
      ? (attacker.sub.speed + attacker.sub.timing + attacker.sub.accuracy + attacker.sub.footwork) / 4
      : attacker.base.striking;
    jkdBonus = clamp(((jkdSkill - 55) / 45) * 4, -1, 4.5) + (attacker.fighter.fightingBackground === 'jkd' ? 2.5 : 0);
  } else if (isJeetTek) {
    const jtSkill = attacker.sub
      ? (attacker.sub.speed + attacker.sub.timing + attacker.sub.reaction) / 3
      : attacker.base.striking;
    jkdBonus =
      clamp(((jtSkill - 55) / 45) * 4, -1, 4.5) +
      (attacker.fighter.fightingBackground === 'jkd' ? 2.2 : 0) +
      (oppPressuring ? 2.8 : 0);
  } else if (isVikingLeftHand && oppPressuring) {
    // Situational left-hand intercept punishing advancing opponents, scaled by timing/striking skill.
    const timingSkill = attacker.sub
      ? (attacker.sub.timing * 0.6 + attacker.sub.reaction * 0.4)
      : attacker.base.striking;
    jkdBonus = clamp(((timingSkill - 55) / 45) * 2.8, 0, 2.8);
  }

  const landChance = clamp(
    sigmoid((atk + jkdBonus - def) / C.actionSpread) * C.striking.landScale * (sigStrike ? sigStrike.multiplier : 1),
    0.03,
    0.93
  );

  const roll = ctx.rng.next();
  let result: FightActionResult;
  let quality = 1;
  const tags: string[] = sigStrike ? [zone, 'signature'] : [zone];
  if (extraTags?.length) tags.push(...extraTags);

  if (roll < landChance * 0.72) {
    result = 'clean-land';
  } else if (roll < landChance) {
    result = 'partial-land';
    quality = C.damage.partialMultiplier;
  } else {
    // The defender's response depends on what they are good at and how they fight.
    const defRoll = ctx.rng.next();
    const blockBias = clamp(0.3 + (defender.base.durability - 60) / 200, 0.15, 0.6);
    const slipBias = clamp(0.25 + (defender.base.striking - 60) / 180 + defender.tendencies.counter * 0.2, 0.1, 0.6);
    if (defRoll < blockBias) {
      result = 'blocked';
      quality = C.damage.blockedMultiplier;
    } else if (defRoll < blockBias + slipBias) {
      result = 'slipped';
      quality = 0;
    } else {
      result = 'missed';
      quality = 0;
    }
  }

  const isStocktonSlap = name === 'stockton-slap';
  const isStocktonCombo =
    name === 'jab-cross-jab-cross' ||
    name === 'double-jab-cross-hook' ||
    name === 'jab-body-cross-head-hook' ||
    name === 'body-hook-head-hook-cross' ||
    name === 'jab-cross-body-hook-head-hook' ||
    name === 'jab-cross-body-hook-cross-hook' ||
    name === 'double-jab-cross-lead-hook-body-head' ||
    name === 'stockton-seven-punch-flurry' ||
    name === 'stockton-eight-punch-mix';
  if (isLeadingSideKick) tags.push('leading-side-kick');
  if (isJeetTek) tags.push('jeet-tek', 'stop-kick');
  if (isStocktonSlap) tags.push('stockton-slap');
  if (isStocktonCombo) tags.push('stockton-pressure');
  if (isStocktonCombo && (target === 'body' || name.includes('body'))) tags.push('body-volume');
  if (isVikingLeftHand) {
    tags.push('viking-left-hand');
    if (oppPressuring && (result === 'clean-land' || result === 'partial-land')) {
      tags.push('viking-entry-punish');
    }
  }
  if (st.position.nearFence && st.position.zone === 'standing' && st.position.range === 'pocket') {
    tags.push('fence-work');
  }

  if (isBurstStrike && attacker.fighter.build === 'explosive' && result === 'clean-land') {
    tags.push('explosive-burst');
  }

  // Two different questions. A blocked shot still connects with the guard and does its small
  // blocked damage, but stat keepers and judges do not count it as landed: counting it inflated
  // accuracy to about seventy percent and let a fighter whose punches all hit gloves win rounds.
  const connects = result === 'clean-land' || result === 'partial-land' || result === 'blocked';
  const scored = result === 'clean-land' || result === 'partial-land';
  const significant = zone === 'distance' || power >= 0.35;
  recordStrike(attacker, scored, significant, prof.strikeCount, target, zone);
  attacker.lastStrikeThrown = name;
  if (isCombination(name)) {
    if (result === 'clean-land') {
      bump(attacker, 'combinations');
      tags.push('combo-clean');
    } else if (result === 'partial-land') {
      bump(attacker, 'combinations');
      tags.push('combo-partial');
      if (prof.strikeCount >= 2) {
        const landedCount = Math.max(1, Math.min(prof.strikeCount - 1, Math.floor(prof.strikeCount * 0.6)));
        tags.push(`combo-landed:${landedCount}/${prof.strikeCount}`);
      }
    } else if (result === 'blocked' || result === 'slipped') {
      tags.push('combo-interrupted');
    }
  }
  if (
    isCombination(name) &&
    scored &&
    zone === 'distance' &&
    st.position.zone === 'standing' &&
    ((attacker.sub?.footwork ?? 50) >= 62 ||
      attacker.fighter.build === 'agile' ||
      attacker.movementStyle === 'mobile-outfighter' ||
      attacker.movementStyle === 'lateral-mover' ||
      attacker.movementStyle === 'angle-fighter') &&
    ctx.rng.chance(0.32)
  ) {
    tags.push('angle-exit');
  }

  let damage = emptyDelta();
  const finish: ResolveOutcome['finish'] = NO_FINISH;

  if (connects && quality > 0) {
    damage = computeDamage(ctx, attacker, defender, name, target, power, quality);
    if (isLeadingSideKick && scored && target === 'body') {
      damage.body *= 1.18;
    }
    addDamage(defender.damage, damage);
    if (scored && target === 'body') {
      // Accumulated body work drains defender stamina directly and compounds mobility loss over long rounds.
      const priorBodyDmg = defender.damage.body;
      const cumulativeMult = priorBodyDmg >= 32 ? 1.32 : priorBodyDmg >= 16 ? 1.16 : 1.0;
      const bodyDrain =
        (result === 'clean-land' ? 2.2 : 1.0) *
        (isStocktonCombo ? 1.22 : 1.0) *
        cumulativeMult *
        (0.75 + power * 0.45);
      spendStamina(defender, bodyDrain);
      if (defender.damage.body >= 22) {
        defender.damage.balance += result === 'clean-land' ? 2.0 : 0.8;
        if (result === 'clean-land') tags.push('body-drain');
      }
      if (isStocktonCombo && result === 'clean-land') {
        maybeEscalateFrustration(ctx, attacker, defender, 5.5, tags);
      }
      // Mixing downstairs resets the high-guard counter.
      defender.headGuardHits = Math.max(0, (defender.headGuardHits ?? 0) - 1);
    } else if (result === 'blocked' && target === 'head') {
      defender.headGuardHits = (defender.headGuardHits ?? 0) + 1;
    }
    if (damage.cut > 0) tags.push('cut');
  }

  // Leading Side Kick pushes advancing opponents outward and disrupts posture on real contact.
  if (isLeadingSideKick && scored && st.position.zone === 'standing') {
    tags.push('disrupt');
    defender.damage.balance += result === 'clean-land' ? 7 : 3;
    if (st.position.range === 'pocket') st.position.range = 'boxing';
    else if (st.position.range === 'boxing') st.position.range = 'kick';
    else if (st.position.range === 'kick') st.position.range = 'long';
    if (result === 'clean-land' && ctx.rng.chance(0.34)) {
      defender.stunSecondsRemaining = Math.max(defender.stunSecondsRemaining, 1.8);
    }
  }

  // Jeet Tek (Stop Kick) halts forward pressure and opens a brief intercepting window.
  if (isJeetTek && scored && st.position.zone === 'standing') {
    if (oppPressuring) tags.push('intercept');
    defender.damage.balance += result === 'clean-land' ? 6 : 3;
    attacker.unansweredAgainst = 0;
    if (oppPressuring && result === 'clean-land') {
      defender.stunSecondsRemaining = Math.max(defender.stunSecondsRemaining, 1.4);
    }
  }

  // Stockton Slap: open-palm provocation with modest damage/balance disruption and real counter risk.
  if (isStocktonSlap && scored && st.position.zone !== 'ground') {
    tags.push('provocation');
    defender.damage.balance += result === 'clean-land' ? 4 : 1.5;
    maybeEscalateFrustration(ctx, attacker, defender, result === 'clean-land' ? 11.5 : 6.0, tags);
    if (result === 'clean-land' && ctx.rng.chance(0.18)) {
      defender.stunSecondsRemaining = Math.max(defender.stunSecondsRemaining, 1.1);
    }
  }

  // Late-round Stockton output marker: emitted strictly when cardio & gas tank genuinely back it.
  if (
    isStocktonSide(attacker) &&
    (st.round === 3 || st.round === 5) &&
    scored &&
    attacker.base.cardio >= 70 &&
    attacker.stamina >= 34 &&
    (isStocktonCombo || prof.strikeCount >= 5) &&
    attacker.lastSurgeRound !== st.round
  ) {
    attacker.lastSurgeRound = st.round;
    tags.push('late-round-surge');
  }

  // Extended Stockton exchanges landing cleanly can also build frustration non-automatically.
  if (isStocktonCombo && prof.strikeCount >= 5 && result === 'clean-land') {
    maybeEscalateFrustration(ctx, attacker, defender, 6.5, tags);
  }

  if (result === 'clean-land') {
    defender.unansweredAgainst += prof.strikeCount;
    attacker.unansweredAgainst = 0;
    st.position.inactivitySeconds = 0;
  }

  // Stun and knockdown checks only on a genuinely clean shot.
  if (result === 'clean-land' && target !== 'leg') {
    const kdChance = knockdownChance(st, attacker, defender, name, target, power);
    if (ctx.rng.chance(kdChance)) {
      tags.push('knockdown');
      defender.knockdownsTaken++;
      attacker.knockdownsScored++;
      defender.composureShake = clamp((defender.composureShake ?? 0) + 0.65, 0, 2.0);
      bump(attacker, 'knockdowns');
      defender.damage.balance += 22;
      defender.stunSecondsRemaining = Math.max(defender.stunSecondsRemaining, C.stun.durationSeconds);
      defender.vulnerableSecondsRemaining = C.knockdown.vulnerabilitySeconds;
      st.position.downedIdx = defender.idx;
      st.position.zone = 'ground';
      st.position.ground = 'guard';
      st.position.controller = attacker.idx;
      st.position.heldSeconds = 0;
    } else {
      const stunAdv = effective(st, attacker, 'power') - effective(st, defender, 'strike-defense');
      const isFreshSingleShotStockton =
        isStocktonSide(defender) &&
        (defender.recentHardShots ?? 0) <= 1.6 &&
        defender.base.durability >= 66 &&
        (defender.sub?.composure ?? 50) >= 64 &&
        defender.damage.head < 34;
      const stunChance = clamp(
        C.stun.base *
          prof.knockdown *
          (1 + clamp(stunAdv, -25, 35) * 0.016) *
          (0.5 + power) *
          (1 + defender.damage.head * 0.006) *
          (st.position.zone === 'ground' ? C.stun.groundMultiplier : 1) *
          (isFreshSingleShotStockton ? 0.78 : 1),
        0,
        0.45
      );
      if (ctx.rng.chance(stunChance)) {
        tags.push('stun');
        defender.composureShake = clamp((defender.composureShake ?? 0) + 0.35, 0, 2.0);
        bump(attacker, 'stuns');
        defender.stunSecondsRemaining = Math.max(defender.stunSecondsRemaining, C.stun.durationSeconds * (0.5 + power * 0.6));
      }
    }
  } else if (result === 'clean-land' && target === 'leg') {
    const kdChance = knockdownChance(st, attacker, defender, name, target, power);
    if (ctx.rng.chance(kdChance)) {
      tags.push('leg-drop');
      defender.knockdownsTaken++;
      attacker.knockdownsScored++;
      bump(attacker, 'knockdowns');
      st.position.downedIdx = defender.idx;
      st.position.zone = 'ground';
      st.position.ground = 'guard';
      st.position.controller = attacker.idx;
    }
  }

  // Grounded composure check: a Stockton Pressure fighter who eats a single hard clean shot
  // without being dropped, stunned, or buried in a barrage can keep marching forward.
  // Multiple consecutive heavy shots still accumulate and break rhythm normally.
  const totalDealt = damage.head + damage.body + damage.legLeft + damage.legRight;
  if (result === 'clean-land' && totalDealt >= 5.0) {
    defender.recentHardShots = (defender.recentHardShots ?? 0) + 1;
    defender.composureShake = clamp((defender.composureShake ?? 0) + (isStocktonSide(defender) ? 0.14 : 0.24), 0, 2.0);
  }
  if (
    result === 'clean-land' &&
    totalDealt >= 5.2 &&
    !tags.includes('knockdown') &&
    !tags.includes('leg-drop') &&
    !tags.includes('stun') &&
    defender.stamina > 20 &&
    defender.stunSecondsRemaining <= 0 &&
    (defender.recentHardShots ?? 0) <= 1.8 &&
    isStocktonSide(defender) &&
    (defender.sub?.composure ?? 50) >= 62 &&
    defender.base.durability >= 60 &&
    ctx.rng.chance(clamp(0.46 + ((defender.sub?.composure ?? 60) - 60) * 0.008 + (defender.base.durability - 60) * 0.005, 0.35, 0.78))
  ) {
    tags.push('pressed-through-damage');
    if (ctx.rng.chance(0.55)) {
      tags.push('no-sell-reaction');
      maybeEscalateFrustration(ctx, defender, attacker, 9.0, tags);
    }
  }

  // Record real observed events for opponent mid-fight tactical adaptation.
  if (defender.oppLastAction === name) defender.oppActionRepeatCount = (defender.oppActionRepeatCount ?? 0) + 1;
  else {
    defender.oppLastAction = name;
    defender.oppActionRepeatCount = 1;
  }
  const isKickAction = name.includes('kick');
  if (isKickAction) {
    attacker.lastKickThrownClock = st.clock;
    if (result === 'clean-land' || result === 'partial-land') {
      defender.oppKicksLanded = (defender.oppKicksLanded ?? 0) + 1;
    }
  }
  if (result === 'missed' || result === 'slipped') {
    defender.oppMissedStrikes = (defender.oppMissedStrikes ?? 0) + 1;
  }

  // A miss on a committed strike can be punished (boosted by timing, reaction, and fight IQ).
  let counterEvent = false;
  let timingTag: string | null = null;
  if ((result === 'missed' || result === 'slipped') && st.position.zone === 'standing') {
    const exposure = prof.counterExposure * (0.5 + power);
    const subCounterBoost = defender.sub
      ? clamp((defender.sub.timing * 0.45 + defender.sub.reaction * 0.35 + defender.sub.fightIq * 0.2 - 55) * 0.003, -0.05, 0.1)
      : 0;
    const balancePunish = attacker.damage.balance > 12 ? 0.06 : 0;
    const frustrationOpenness = (attacker.frustration ?? 0) >= 25 ? clamp(((attacker.frustration ?? 0) - 20) * 0.0022, 0, 0.12) : 0;
    const vikingRiskExposure = isVikingAttacker ? 1.14 : 1;
    const counterChance = clamp(
      (C.striking.counterBase + defender.tendencies.counter * C.striking.counterTendencyScale + subCounterBoost + balancePunish + frustrationOpenness) *
        exposure *
        vikingRiskExposure *
        (defender.stunSecondsRemaining > 0 ? 0.3 : 1),
      0,
      0.56
    );
    if (ctx.rng.chance(counterChance)) {
      counterEvent = true;
      timingTag = balancePunish > 0 ? 'timing-balance-punish' : isKickAction ? 'timing-after-kick' : 'timing-counter';
      if (timingTag) tags.push(timingTag);
    }
  }

  const timeUsed = C.timeCost[prof.time] * (0.8 + ctx.rng.next() * 0.4);

  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: attacker.id,
    defenderId: defender.id,
    stateBefore,
    action: { kind: 'strike', name },
    target,
    result,
    stateAfter: publicPosition(st.position, attacker.idx),
    damage,
    staminaCost: spent,
    scoreImpact: result === 'clean-land' ? 1 * prof.strikeCount : result === 'partial-land' ? 0.4 : 0,
    importance: importanceOf(result, damage, tags),
    tags,
  });

  if (counterEvent) {
    const counterDec: Decision = {
      action: { kind: 'strike', name: ctx.rng.chance(0.5) ? 'cross' : 'hook' },
      target: 'head',
      power: clamp(0.5 + defender.tendencies.counter * 0.4, 0.3, 1),
    };
    bump(defender, 'counters');
    const out = resolveStrike(ctx, defender, counterDec, ['counter']);
    return { timeUsed: timeUsed + out.timeUsed, finish: out.finish };
  }

  return { timeUsed, finish };
}

// ---------------------------------------------------------------------------
// Wrestling
// ---------------------------------------------------------------------------

const TAKEDOWN_DIFFICULTY: Partial<Record<WrestlingAction, number>> = {
  'double-leg': 0,
  'single-leg': 1.5,
  'body-lock': -1,
  'outside-trip': 1,
  'inside-trip': 2,
  'foot-sweep': 4,
  'hip-throw': 6,
  'reactive-takedown': -3,
  'catch-kick-takedown': -5,
  'fence-takedown': -2,
  'mat-return': -4,
  'guard-pull': 1,
};

export function resolveTakedown(ctx: ResolveCtx, attacker: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const defender = opponentOf(st, attacker);
  const action = dec.action as Extract<FightAction, { kind: 'wrestle' }>;
  const name = action.name;
  const stateBefore = publicPosition(st.position, attacker.idx);

  // Guard pull is a deliberate BJJ entry to bottom guard, not an offensive wrestling takedown.
  if (name === 'guard-pull') {
    const spent = spendStamina(attacker, C.stamina.costs.takedownAttempt * 0.55 * attacker.plan.staminaMult);
    const timeUsed = C.timeCost.takedownAttempt * (0.75 + ctx.rng.next() * 0.35);
    const pullAtk = effective(st, attacker, 'submission-offense', { bonus: (attacker.base.grappling - 65) * 0.35 });
    const pullDef = effective(st, defender, 'takedown-defense', { bonus: st.position.zone === 'clinch' ? -4 : 2 });
    const pullP = clamp(0.46 + sigmoid((pullAtk - pullDef) / C.grappleSpread) * 0.42, 0.25, 0.88);
    const tags: string[] = ['guard-pull'];
    const sigPull = signatureBonusForAction(attacker.fighter.signatureTechniques, name, stateBefore);
    if (sigPull) tags.push('signature');

    let result: FightActionResult;
    if (ctx.rng.chance(pullP)) {
      result = 'completed';
      st.position.zone = 'ground';
      // Defender is on top, attacker pulls straight into preferred bottom guard.
      st.position.controller = defender.idx;
      st.position.downedIdx = null;
      st.position.heldSeconds = 1;
      st.position.inactivitySeconds = 0;
      const qualityRoll = ctx.rng.next();
      const bjjEdge = (attacker.base.submissions + attacker.base.grappling) / 2;
      if (qualityRoll < 0.14 && bjjEdge < 74) {
        st.position.ground = 'half-guard';
        tags.push('guard-pull-awkward');
      } else if (qualityRoll < 0.48) {
        st.position.ground = 'guard';
      } else if (qualityRoll < 0.78) {
        st.position.ground = 'open-guard';
      } else {
        st.position.ground = 'butterfly-guard';
      }
      if ((attacker.chainDepth ?? 0) === 0 && bjjEdge >= 76 && ctx.rng.chance(0.2)) {
        tags.push('guard-pull-threat');
      }
    } else {
      result = 'stuffed';
      tags.push('guard-pull-denied');
      if (st.position.zone === 'standing') {
        st.position.range = 'boxing';
      }
    }

    ctx.push({
      round: st.round,
      clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
      actorId: attacker.id,
      defenderId: defender.id,
      stateBefore,
      action: { kind: 'wrestle', name: 'guard-pull' },
      result,
      stateAfter: publicPosition(st.position, attacker.idx),
      damage: emptyDelta(),
      staminaCost: spent,
      scoreImpact: result === 'completed' ? 0.2 : 0,
      importance: result === 'completed' ? 'notable' : 'minor',
      tags,
    });
    return { timeUsed, finish: NO_FINISH };
  }

  const tags: string[] = ['takedown-attempt'];
  if (st.position.zone === 'clinch' && st.position.clinchKind === 'fence') tags.push('cage');
  if (name === 'outside-trip' || name === 'inside-trip' || name === 'foot-sweep') tags.push('trip');
  if (name === 'hip-throw') tags.push('throw');
  if ((attacker.chainDepth ?? 0) > 0) tags.push('chain-wrestling');

  const spent = spendStamina(attacker, C.stamina.costs.takedownAttempt * attacker.plan.staminaMult);
  spendStamina(defender, C.stamina.costs.takedownDefense * 0.7);

  const difficulty = TAKEDOWN_DIFFICULTY[name] ?? 0;
  const fenceBonus = st.position.clinchKind === 'fence' && st.position.controller === attacker.idx ? 3 : 0;
  // From the clinch the trips, throws and body locks are as much grappling as wrestling, so half
  // the contest is the clinch one. Shots from open space stay a pure wrestling contest.
  const clinchShare = st.position.zone === 'clinch' ? C.wrestling.clinchTakedownShare : 0;
  const atkTd = effective(st, attacker, 'takedown-offense', { bonus: -difficulty + fenceBonus });
  const defTd = effective(st, defender, 'takedown-defense');
  const atkClinch = clinchShare > 0 ? effective(st, attacker, 'clinch', { bonus: -difficulty + fenceBonus + buildClinchControlBonus(attacker.fighter.build) }) : 0;
  const defClinch = clinchShare > 0 ? effective(st, defender, 'clinch', { bonus: buildClinchControlBonus(defender.fighter.build) }) : 0;
  const atk = (atkTd * (1 - clinchShare) + atkClinch * clinchShare) * C.wrestling.entryWeight;
  const def = defTd * (1 - clinchShare) + defClinch * clinchShare;
  const sigTd = signatureBonusForAction(attacker.fighter.signatureTechniques, name, stateBefore);
  if (sigTd) tags.push('signature');
  const p = clamp(
    sigmoid((atk - def) / C.grappleSpread) * 0.95 * (sigTd ? sigTd.multiplier : 1),
    0.03,
    0.94
  );

  bump(attacker, 'takedownsAttempted');

  const roll = ctx.rng.next();
  let result: FightActionResult;
  let timeUsed = C.timeCost.takedownAttempt * (0.8 + ctx.rng.next() * 0.5);

  if (roll < p * 0.78) {
    result = 'completed';
    attacker.lastFailedTd = null;
    attacker.failedTdCount = 0;
    tags.push('takedown');
    bump(attacker, 'takedownsLanded');
    // Track setback shake so composed fighters can steady themselves after being put down.
    const tdShake = isStocktonSide(defender) && (defender.sub?.composure ?? 50) >= 64 ? 0.28 : 0.48;
    defender.composureShake = clamp((defender.composureShake ?? 0) + tdShake, 0, 2.0);
    st.position.zone = 'ground';
    st.position.controller = attacker.idx;
    st.position.downedIdx = null;
    st.position.heldSeconds = 0;
    st.position.inactivitySeconds = 0;
    st.position.nearFence = false;
    const dominant = ctx.rng.chance(C.wrestling.dominantLandingChance * (1 + (attacker.base.grappling - 65) / 120));
    if (dominant) {
      const domRoll = ctx.rng.next();
      st.position.ground = domRoll < 0.5 ? 'side-control' : domRoll < 0.85 ? 'half-guard' : 'north-south';
    } else {
      const guardRoll = ctx.rng.next();
      st.position.ground = guardRoll < 0.42 ? 'guard' : guardRoll < 0.65 ? 'open-guard' : guardRoll < 0.8 ? 'butterfly-guard' : 'half-guard';
    }
    // A takedown lands a fighter on the mat, not under the man who shot. A clearly better
    // grappler often comes up into a scramble on the way down, so being taken down by a worse
    // grappler does not hand him minutes of top position the way it hands them to anyone else.
    const landingGap = effective(st, defender, 'ground-defense') - effective(st, attacker, 'ground-offense') - C.wrestling.landingScrambleDifficulty;
    const comeUp = sigmoid(landingGap / C.grappleSpread) * C.wrestling.landingScrambleScale;
    if (ctx.rng.chance(comeUp)) {
      st.position.ground = 'scramble';
      tags.push('scramble');
    }
  } else if (roll < p) {
    result = 'partial';
    tags.push('partial-takedown');
    if (st.position.zone === 'standing') {
      st.position.zone = 'clinch';
      st.position.clinchKind = ctx.rng.chance(C.wrestling.fenceStallChance + 0.35) ? 'fence' : 'open';
      st.position.controller = attacker.idx;
    }
    timeUsed *= 1.2;
  } else {
    result = 'stuffed';
    if (attacker.lastFailedTd === name) attacker.failedTdCount = (attacker.failedTdCount ?? 0) + 1;
    else {
      attacker.lastFailedTd = name;
      attacker.failedTdCount = 1;
    }
    tags.push('stuffed');
    if (ctx.rng.chance(C.wrestling.stuffCounterChance)) {
      // A badly timed shot can be turned around.
      tags.push('counter-position');
      if (ctx.rng.chance(0.5)) {
        st.position.zone = 'ground';
        st.position.controller = defender.idx;
        st.position.ground = ctx.rng.chance(0.4) ? 'turtle' : 'guard';
      } else {
        st.position.zone = 'clinch';
        st.position.clinchKind = 'fence';
        st.position.controller = defender.idx;
      }
    } else if (st.position.zone === 'standing') {
      st.position.range = 'boxing';
    }
    spendStamina(attacker, C.stamina.costs.takedownAttempt * 0.45);
  }
  // Track real observed takedown outcomes for both sides' adaptation.
  if (result === 'completed') {
    attacker.oppTdLanded = (attacker.oppTdLanded ?? 0) + 1;
  } else if (result === 'stuffed') {
    defender.oppTdDefended = (defender.oppTdDefended ?? 0) + 1;
  }

  // Opportunistic timing intercept: defender catches a sloppy shot with a knee/punch or punishes entry.
  const canChain = (attacker.chainDepth ?? 0) < 1;
  const timedIntercept =
    result === 'stuffed' &&
    canChain &&
    st.position.zone === 'standing' &&
    (defender.sub?.timing ?? defender.base.striking) >= 62 &&
    ctx.rng.chance(
      clamp(
        0.08 +
          (((defender.sub?.timing ?? defender.base.striking) + (defender.sub?.reaction ?? defender.base.striking) - 120) *
            0.0028),
        0.04,
        0.26
      )
    );
  if (timedIntercept) {
    tags.push('timing-td-intercept');
    const interceptDmg = emptyDelta();
    interceptDmg.head = 2.2 + Math.max(0, defender.base.striking - 60) * 0.08;
    addDamage(attacker.damage, interceptDmg);
  }

  // Smarter chain wrestling (hard-capped to 1 chained follow-up; zero infinite loops).
  let chainAction: WrestlingAction | null = null;
  if (result === 'stuffed' && canChain && !timedIntercept && attacker.stamina > 30) {
    const iqAndClinch = attacker.sub
      ? clamp((attacker.sub.fightIq + attacker.sub.clinchControl) / 200, 0.2, 0.8)
      : clamp(attacker.base.wrestling / 115, 0.2, 0.72);
    const wrestlingFactor = clamp((attacker.base.wrestling - 50) / 45, 0.15, 1.0);
    const buildChainBonus = buildChainWrestlingBonus(attacker.fighter.build);
    const chainProb = (base: number) => clamp(base * iqAndClinch * (0.55 + wrestlingFactor * 0.55) + buildChainBonus, 0.05, 0.4);

    if (name === 'double-leg' && st.position.zone === 'standing') {
      if (ctx.rng.chance(chainProb(0.32))) {
        chainAction = 'single-leg';
        tags.push('chain-double-to-single');
      } else if (ctx.rng.chance(0.24)) {
        st.position.zone = 'clinch';
        st.position.clinchKind = 'fence';
        st.position.controller = attacker.idx;
        tags.push('chain-td-to-fence-clinch');
      }
    } else if (name === 'single-leg' && st.position.zone === 'standing') {
      if (ctx.rng.chance(chainProb(0.28))) {
        const rollNext = ctx.rng.next();
        if (rollNext < 0.45) {
          chainAction = 'body-lock';
          tags.push('chain-single-to-body-lock');
        } else {
          chainAction = rollNext < 0.75 ? 'outside-trip' : 'inside-trip';
          tags.push('chain-single-to-trip');
        }
        st.position.zone = 'clinch';
        st.position.clinchKind = ctx.rng.chance(0.45) ? 'fence' : 'open';
        st.position.controller = attacker.idx;
      } else if (ctx.rng.chance(0.22)) {
        st.position.zone = 'clinch';
        st.position.clinchKind = 'fence';
        st.position.controller = attacker.idx;
        tags.push('chain-td-to-fence-clinch');
      }
    } else if (name === 'body-lock' && (st.position.zone === 'clinch' || st.position.zone === 'standing')) {
      if (ctx.rng.chance(chainProb(0.26))) {
        if (st.position.zone === 'clinch' && st.position.clinchKind === 'fence') {
          chainAction = 'fence-takedown';
          tags.push('chain-to-fence-td');
        } else {
          chainAction = ctx.rng.chance(0.55) ? 'outside-trip' : 'inside-trip';
          tags.push('chain-body-lock-to-trip');
          st.position.zone = 'clinch';
          st.position.controller = attacker.idx;
        }
      }
    }
  }

  // A shot stuffed by a dangerous submission artist leaves the neck behind.
  const frontHeadlock =
    result === 'stuffed' &&
    !chainAction &&
    st.position.zone !== 'ground' &&
    ctx.rng.chance(counterSubmissionChance(st, defender, attacker, C.submission.counterOnStuffedChance));

  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: attacker.id,
    defenderId: defender.id,
    stateBefore,
    action: { kind: 'wrestle', name },
    result,
    stateAfter: publicPosition(st.position, attacker.idx),
    damage: emptyDelta(),
    staminaCost: spent,
    scoreImpact: result === 'completed' ? 3 : result === 'partial' ? 0.6 : 0,
    importance: importanceOf(result, emptyDelta(), tags),
    tags,
  });

  if (chainAction) {
    spendStamina(attacker, C.stamina.costs.takedownAttempt * 0.35);
    attacker.chainDepth = (attacker.chainDepth ?? 0) + 1;
    const chained = resolveTakedown(ctx, attacker, { action: { kind: 'wrestle', name: chainAction }, power: 0.65 });
    attacker.chainDepth = Math.max(0, (attacker.chainDepth ?? 1) - 1);
    return { timeUsed: timeUsed + chained.timeUsed, finish: chained.finish };
  }

  if (frontHeadlock) {
    st.position.zone = 'ground';
    st.position.ground = 'front-headlock';
    st.position.controller = defender.idx;
    st.position.heldSeconds = 1;
    const fhlPool: SubmissionName[] = ['guillotine', 'darce-choke', 'anaconda-choke', 'japanese-necktie', 'peruvian-necktie'];
    const favFhl = (defender.fighter.favoriteSubmissions ?? []).filter((s) => fhlPool.includes(s));
    const subName: SubmissionName =
      favFhl.length > 0 && ctx.rng.chance(0.68)
        ? ctx.rng.pick(favFhl)
        : ctx.rng.chance(0.55)
          ? 'guillotine'
          : ctx.rng.chance(0.65)
            ? 'darce-choke'
            : ctx.rng.chance(0.6)
              ? 'anaconda-choke'
              : 'japanese-necktie';
    const counter = resolveSubmission(ctx, defender, { action: { kind: 'submission', name: subName, stage: 'entry' }, power: 0.7 });
    return { timeUsed: timeUsed + counter.timeUsed, finish: counter.finish };
  }
  return { timeUsed, finish: NO_FINISH };
}

/**
 * Chance that a mistake by `victim` hands `hunter` a submission attempt: a stuffed shot that
 * leaves the neck, a failed pass that leaves an arm. Scaled by the submission matchup, so the
 * Submissions rating decides more than the few attempts a fighter sets up himself, and a poor
 * submission artist almost never gets one.
 */
function counterSubmissionChance(st: FightState, hunter: SideState, victim: SideState, base: number): number {
  const edge = effective(st, hunter, 'submission-offense') - effective(st, victim, 'submission-defense');
  return base * clamp(1 + edge * C.submission.counterEdgeScale, 0, 3);
}

// ---------------------------------------------------------------------------
// Grappling transitions
// ---------------------------------------------------------------------------

const ADVANCE_CHAIN: Record<GroundPosition, GroundPosition> = {
  guard: 'half-guard',
  'open-guard': 'half-guard',
  'butterfly-guard': 'half-guard',
  'half-guard': 'side-control',
  'side-control': 'mount',
  'north-south': 'mount',
  mount: 'back',
  back: 'back',
  turtle: 'back',
  'front-headlock': 'turtle',
  'leg-entanglement': 'side-control',
  scramble: 'open-guard',
};

export function resolveGrapple(ctx: ResolveCtx, actor: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const defender = opponentOf(st, actor);
  const action = dec.action as Extract<FightAction, { kind: 'grapple' }>;
  const name = action.name;
  const pos = st.position;
  const stateBefore = publicPosition(pos, actor.idx);
  const controlling = pos.controller === actor.idx;
  const tags: string[] = ['grappling'];
  let result: FightActionResult = 'no-effect';
  let timeUsed = C.timeCost.positionAdvance * (0.8 + ctx.rng.next() * 0.5);
  let scoreImpact = 0;

  let counterSub: SubmissionName | null = null;
  const atkDomain = controlling ? 'ground-offense' : 'ground-defense';
  const defDomain = controlling ? 'ground-defense' : 'ground-offense';

  switch (name) {
    case 'advance-position': {
      const spent = spendStamina(actor, C.stamina.costs.scramble * 0.8);
      let next = ADVANCE_CHAIN[pos.ground];
      const wasGuard = pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard' || pos.ground === 'half-guard';
      if (pos.ground === 'guard' && ctx.rng.chance(0.38)) next = 'open-guard';
      else if ((pos.ground === 'open-guard' || pos.ground === 'butterfly-guard') && ctx.rng.chance(0.32)) next = 'side-control';
      else if (pos.ground === 'side-control' && ctx.rng.chance(0.36)) next = 'north-south';
      else if (pos.ground === 'north-south' && ctx.rng.chance(0.35)) next = 'back';
      else if (pos.ground === 'front-headlock' && ctx.rng.chance(0.4)) next = 'back';
      else if (pos.ground === 'front-headlock' && ctx.rng.chance(0.4)) next = 'side-control';
      else if (pos.ground === 'turtle' && ctx.rng.chance(0.28)) next = 'front-headlock';
      const resistance = GROUND_VALUE[pos.ground] * 8;
      const atk = effective(st, actor, atkDomain, { bonus: -resistance + buildGrappleTransitionBonus(actor.fighter.build) });
      const retentionBonus = controlling ? buildGuardRetentionBonus(defender.fighter.build, pos.ground) : 0;
      const def = effective(st, defender, defDomain, { bonus: retentionBonus });
      const p = clamp(C.grappling.advanceBase + sigmoid((atk - def) / C.grappleSpread) * C.grappling.advanceScale, 0.05, 0.82);
      if (ctx.rng.chance(p)) {
        pos.ground = next;
        pos.heldSeconds = 0;
        pos.inactivitySeconds = 0;
        result = 'completed';
        tags.push('advance');
        if (wasGuard && (next === 'side-control' || next === 'north-south' || next === 'mount')) tags.push('guard-pass');
        else if (next === 'side-control' || next === 'mount' || next === 'back') tags.push('underhook');
        scoreImpact = 1.6;
      } else if (ctx.rng.chance(0.16)) {
        pos.ground = 'scramble';
        result = 'escaped';
        tags.push('scramble');
      } else {
        result = 'defended';
        // Passing the guard of a real submission artist is where arms and necks get caught.
        const inGuard =
          pos.ground === 'guard' ||
          pos.ground === 'open-guard' ||
          pos.ground === 'butterfly-guard' ||
          pos.ground === 'half-guard';
        if (inGuard && ctx.rng.chance(counterSubmissionChance(st, defender, actor, C.submission.counterOnPassChance))) {
          const guardPool =
            (pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard') &&
            defender.fighter.build === 'supple'
              ? SUPPLE_GUARD_COUNTERS
              : pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard'
                ? GUARD_COUNTERS
                : HALF_GUARD_COUNTERS;
          const favCounters = (defender.fighter.favoriteSubmissions ?? []).filter((s) => guardPool.includes(s));
          counterSub = favCounters.length > 0 && ctx.rng.chance(0.65) ? ctx.rng.pick(favCounters) : ctx.rng.pick(guardPool);
        }
      }
      void spent;
      break;
    }
    case 'hold-position':
    case 'rest-in-position': {
      spendStamina(actor, C.stamina.costs.groundControlPerSecond * C.timeCost.groundControl * (name === 'rest-in-position' ? 0.4 : 1));
      timeUsed = C.timeCost.groundControl * (0.85 + ctx.rng.next() * 0.5);
      pos.inactivitySeconds += timeUsed;
      result = 'stalled';
      scoreImpact = controlling ? 0.5 : 0;
      tags.push('control');
      break;
    }
    case 'posture-up': {
      spendStamina(actor, C.stamina.costs.groundControlPerSecond * 4);
      result = ctx.rng.chance(0.6) ? 'completed' : 'defended';
      timeUsed = C.timeCost.groundStrike * 1.2;
      break;
    }
    case 'sweep':
    case 'reversal': {
      const spent = spendStamina(actor, C.stamina.costs.scramble * (name === 'reversal' ? 1.2 : 1));
      const atk = effective(st, actor, 'ground-offense', { bonus: buildGrappleTransitionBonus(actor.fighter.build) });
      const def = effective(st, defender, 'ground-defense');
      const base =
        name === 'sweep'
          ? C.grappling.sweepBase * (pos.ground === 'butterfly-guard' ? 1.18 : 1)
          : C.grappling.sweepBase * 0.75;
      // Turning over a man who is on top is hard unless the guard is clearly the better game.
      const p = clamp(base + sigmoid((atk - def - C.grappling.sweepDifficulty) / C.grappleSpread) * C.grappling.sweepScale, 0.02, 0.72);
      if (ctx.rng.chance(p)) {
        const likesLegLocks = (actor.fighter.favoriteSubmissions ?? []).some(isLegLockSubmission);
        const legHunt =
          (pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard' || pos.ground === 'half-guard') &&
          actor.base.submissions >= (likesLegLocks ? 56 : 62) &&
          ctx.rng.chance((likesLegLocks ? 0.28 : 0.08) + actor.tendencies.submissionHunt * 0.14);
        pos.controller = actor.idx;
        pos.ground = legHunt ? 'leg-entanglement' : name === 'reversal' ? 'half-guard' : ctx.rng.chance(0.55) ? 'guard' : 'open-guard';
        pos.heldSeconds = 0;
        pos.inactivitySeconds = 0;
        result = 'reversed';
        tags.push(legHunt ? 'leg-entry' : 'sweep');
        if (!legHunt && ctx.rng.chance(0.35)) tags.push('underhook');
        bump(actor, 'reversals');
        scoreImpact = legHunt ? 1.8 : 2.2;
      } else {
        result = 'defended';
      }
      void spent;
      break;
    }
    case 'guard-recovery':
    case 'escape-back': {
      const spent = spendStamina(actor, C.stamina.costs.scramble * 0.85);
      const escapeBonus = buildEscapeBonus(actor.fighter.build, pos.ground);
      const atk = effective(st, actor, 'ground-defense', { bonus: escapeBonus });
      const def = effective(st, defender, 'ground-offense');
      const difficulty = GROUND_VALUE[pos.ground] * 10;
      const p = clamp(sigmoid((atk - def - difficulty + 6) / C.grappleSpread) * 0.72, 0.03, 0.74);
      if (ctx.rng.chance(p)) {
        const downgrade: Record<GroundPosition, GroundPosition> = {
          back: 'turtle',
          mount: 'half-guard',
          'north-south': 'side-control',
          'side-control': 'half-guard',
          'half-guard': 'butterfly-guard',
          'butterfly-guard': 'open-guard',
          'open-guard': 'guard',
          guard: 'guard',
          turtle: 'front-headlock',
          'front-headlock': 'open-guard',
          'leg-entanglement': 'open-guard',
          scramble: 'open-guard',
        };
        const next = downgrade[pos.ground];
        if (pos.ground === 'side-control' && ctx.rng.chance(0.35)) {
          pos.ground = 'butterfly-guard';
          tags.push('escape');
        } else if (pos.ground === 'north-south' && ctx.rng.chance(0.4)) {
          pos.ground = 'open-guard';
          tags.push('escape');
        } else if (pos.ground === 'half-guard' && ctx.rng.chance(0.5)) {
          pos.ground = 'guard';
          tags.push('escape');
        } else if (next === pos.ground && pos.ground === 'guard') {
          pos.ground = 'scramble';
          tags.push('scramble');
        } else {
          pos.ground = next;
          tags.push('escape');
        }
        pos.heldSeconds = 0;
        pos.inactivitySeconds = 0;
        result = 'escaped';
        scoreImpact = 0.9;
      } else {
        result = 'defended';
      }
      void spent;
      break;
    }
    case 'take-back': {
      spendStamina(actor, C.stamina.costs.scramble);
      const atk = effective(st, actor, 'ground-offense');
      const def = effective(st, defender, 'ground-defense');
      if (ctx.rng.chance(clamp(sigmoid((atk - def) / C.grappleSpread) * 0.45, 0.03, 0.55))) {
        pos.ground = 'back';
        pos.controller = actor.idx;
        result = 'completed';
        tags.push('advance');
        scoreImpact = 2.4;
      } else {
        result = 'defended';
      }
      break;
    }
    case 'scramble-reset': {
      spendStamina(actor, C.stamina.costs.scramble);
      const atk = effective(st, actor, 'scramble');
      const def = effective(st, defender, 'scramble');
      timeUsed = C.timeCost.scramble;
      if (ctx.rng.chance(clamp(sigmoid((atk - def) / C.grappleSpread), 0.08, 0.9))) {
        const likesLegLocks = (actor.fighter.favoriteSubmissions ?? []).some(isLegLockSubmission);
        const legEntry =
          actor.base.submissions >= (likesLegLocks ? 56 : 65) &&
          ctx.rng.chance((likesLegLocks ? 0.2 : 0.06) + actor.tendencies.submissionHunt * 0.1);
        pos.controller = actor.idx;
        pos.ground = legEntry
          ? 'leg-entanglement'
          : ctx.rng.chance(0.32)
            ? 'half-guard'
            : ctx.rng.chance(0.55)
              ? 'open-guard'
              : 'front-headlock';
        result = 'completed';
        if (legEntry) tags.push('leg-entry');
        scoreImpact = 0.8;
      } else {
        pos.controller = defender.idx;
        pos.ground = ctx.rng.chance(0.45) ? 'half-guard' : ctx.rng.chance(0.55) ? 'guard' : 'open-guard';
        result = 'defended';
      }
      pos.heldSeconds = 0;
      break;
    }
    case 'turtle-transition': {
      pos.ground = 'turtle';
      result = 'completed';
      timeUsed = C.timeCost.scramble * 0.8;
      break;
    }
  }

  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: actor.id,
    defenderId: defender.id,
    stateBefore,
    action: { kind: 'grapple', name },
    result,
    stateAfter: publicPosition(pos, actor.idx),
    damage: emptyDelta(),
    staminaCost: 0,
    scoreImpact,
    importance: importanceOf(result, emptyDelta(), tags),
    tags,
  });

  if (counterSub) {
    const counter = resolveSubmission(ctx, defender, { action: { kind: 'submission', name: counterSub, stage: 'entry' }, power: 0.7 });
    return { timeUsed: timeUsed + counter.timeUsed, finish: counter.finish };
  }
  return { timeUsed, finish: NO_FINISH };
}

const GUARD_COUNTERS: SubmissionName[] = ['triangle-choke', 'armbar', 'guillotine', 'kimura', 'reverse-armbar', 'baratoplata', 'wrist-lock'];
const SUPPLE_GUARD_COUNTERS: SubmissionName[] = ['triangle-choke', 'armbar', 'omoplata', 'gogoplata', 'baratoplata', 'guillotine', 'kimura', 'reverse-armbar'];
const HALF_GUARD_COUNTERS: SubmissionName[] = ['kimura', 'guillotine', 'darce-choke', 'straight-armlock'];

/** Stand up and wall walk share a resolution path but differ in cost and difficulty. */
export function resolveStandUp(ctx: ResolveCtx, actor: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const pos = st.position;
  const defender = opponentOf(st, actor);
  const action = dec.action as Extract<FightAction, { kind: 'wrestle' }>;
  const stateBefore = publicPosition(pos, actor.idx);
  const isWallWalk = action.name === 'wall-walk';
  const spent = spendStamina(actor, isWallWalk ? C.stamina.costs.wallWalk : C.stamina.costs.standUp);

  const controlling = pos.controller === actor.idx;
  let p: number;
  if (controlling) {
    // Disengaging from top is mostly a choice, not a contest.
    p = 0.9;
  } else {
    const atk = effective(st, actor, 'ground-defense', { bonus: isWallWalk ? 4 : 0 });
    const def = effective(st, defender, 'ground-offense');
    p = clamp(C.grappling.standUpBase + sigmoid((atk - def) / C.grappleSpread) * C.grappling.standUpScale - GROUND_VALUE[pos.ground] * 0.3, 0.03, 0.8);
  }

  const timeUsed = C.timeCost.standUp * (0.8 + ctx.rng.next() * 0.5);
  let result: FightActionResult;
  if (ctx.rng.chance(p)) {
    result = 'completed';
    resetToStanding(pos, 'boxing');
    if (!controlling && ctx.rng.chance(0.3)) {
      pos.zone = 'clinch';
      pos.clinchKind = 'fence';
      pos.controller = defender.idx;
    }
  } else {
    result = 'defended';
    pos.inactivitySeconds += timeUsed * 0.5;
  }

  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: actor.id,
    defenderId: defender.id,
    stateBefore,
    action,
    result,
    stateAfter: publicPosition(pos, actor.idx),
    damage: emptyDelta(),
    staminaCost: spent,
    scoreImpact: result === 'completed' && !controlling ? 0.6 : 0,
    importance: result === 'completed' ? 'minor' : 'trivial',
    tags: ['stand-up'],
  });

  return { timeUsed, finish: NO_FINISH };
}

// ---------------------------------------------------------------------------
// Submissions
// ---------------------------------------------------------------------------

const SUBMISSION_DIFFICULTY: Record<SubmissionName, number> = {
  'rear-naked-choke': -2,
  guillotine: 2,
  'arm-triangle': 3,
  'triangle-choke': 3,
  armbar: 1,
  kimura: 2,
  americana: 4,
  'heel-hook': 1,
  'inside-heel-hook': 0.5,
  'outside-heel-hook': 2.5,
  kneebar: 4,
  'ankle-lock': 5,
  'darce-choke': 4,
  'anaconda-choke': 5,
  'von-flue-choke': 9,
  'neck-crank': 5,
  'calf-slicer': 8,
  'shoulder-choke': 5,
  'peruvian-necktie': 7,
  'japanese-necktie': 6,
  'bulldog-choke': 5.5,
  'buggy-choke': 10,
  gogoplata: 10,
  twister: 11,
  'north-south-choke': 5,
  omoplata: 6,
  baratoplata: 7.5,
  'straight-armlock': 3.5,
  'reverse-armbar': 6,
  's-mount-armbar': 0.5,
  'wrist-lock': 8.5,
  'toe-hold': 6,
  'ezekiel-choke': 7,
};

export const SUBMISSION_LABEL: Record<SubmissionName, string> = {
  'rear-naked-choke': 'rear naked choke',
  guillotine: 'guillotine',
  'arm-triangle': 'arm triangle',
  'triangle-choke': 'triangle choke',
  armbar: 'armbar',
  kimura: 'kimura',
  americana: 'americana',
  'heel-hook': 'heel hook',
  'inside-heel-hook': 'inside heel hook',
  'outside-heel-hook': 'outside heel hook',
  kneebar: 'kneebar',
  'ankle-lock': 'ankle lock',
  'darce-choke': "d'arce choke",
  'anaconda-choke': 'anaconda choke',
  'von-flue-choke': 'von flue choke',
  'neck-crank': 'neck crank',
  'calf-slicer': 'calf slicer',
  'shoulder-choke': 'shoulder choke',
  'peruvian-necktie': 'peruvian necktie',
  'japanese-necktie': 'japanese necktie',
  'bulldog-choke': 'bulldog choke',
  'buggy-choke': 'buggy choke',
  gogoplata: 'gogoplata',
  twister: 'twister',
  'north-south-choke': 'north south choke',
  omoplata: 'omoplata',
  baratoplata: 'baratoplata',
  'straight-armlock': 'straight armlock',
  'reverse-armbar': 'reverse armbar',
  's-mount-armbar': 's-mount armbar',
  'wrist-lock': 'wrist lock',
  'toe-hold': 'toe hold',
  'ezekiel-choke': 'ezekiel choke',
};

const JOINT_LOCKS: SubmissionName[] = [
  'armbar',
  's-mount-armbar',
  'reverse-armbar',
  'straight-armlock',
  'kimura',
  'americana',
  'wrist-lock',
  'heel-hook',
  'inside-heel-hook',
  'outside-heel-hook',
  'kneebar',
  'ankle-lock',
  'calf-slicer',
  'omoplata',
  'baratoplata',
  'twister',
  'toe-hold',
];

export interface SubmissionRequirement {
  zones: ('ground' | 'clinch')[];
  ground: GroundPosition[];
  role: 'controller' | 'bottom' | 'either';
  /** Minimum submissions rating recommended to execute cleanly; below it suffers an entry penalty. */
  minSkill: number;
  /** Seconds of positional control needed before clean setup; early rushes suffer an entry penalty. */
  minControlSeconds: number;
  /** Position the defender earns when reversing or countering a failed attempt. */
  counterPosition: GroundPosition;
}

export const SUBMISSION_REQUIREMENTS: Record<SubmissionName, SubmissionRequirement> = {
  'rear-naked-choke': { zones: ['ground'], ground: ['back', 'turtle'], role: 'controller', minSkill: 42, minControlSeconds: 3, counterPosition: 'guard' },
  guillotine: { zones: ['clinch', 'ground'], ground: ['guard', 'open-guard', 'butterfly-guard', 'half-guard', 'front-headlock', 'scramble'], role: 'either', minSkill: 44, minControlSeconds: 0, counterPosition: 'side-control' },
  'arm-triangle': { zones: ['ground'], ground: ['mount', 'half-guard', 'side-control'], role: 'controller', minSkill: 52, minControlSeconds: 4, counterPosition: 'half-guard' },
  'triangle-choke': { zones: ['ground'], ground: ['guard', 'open-guard', 'butterfly-guard', 'half-guard', 'mount'], role: 'either', minSkill: 50, minControlSeconds: 2, counterPosition: 'side-control' },
  armbar: { zones: ['ground'], ground: ['guard', 'open-guard', 'mount', 'side-control', 'back'], role: 'either', minSkill: 46, minControlSeconds: 2, counterPosition: 'guard' },
  's-mount-armbar': { zones: ['ground'], ground: ['mount'], role: 'controller', minSkill: 56, minControlSeconds: 4, counterPosition: 'guard' },
  'reverse-armbar': { zones: ['ground'], ground: ['guard', 'open-guard', 'side-control'], role: 'either', minSkill: 60, minControlSeconds: 2, counterPosition: 'half-guard' },
  'straight-armlock': { zones: ['ground'], ground: ['guard', 'side-control', 'mount'], role: 'either', minSkill: 54, minControlSeconds: 2, counterPosition: 'half-guard' },
  kimura: { zones: ['ground'], ground: ['guard', 'open-guard', 'half-guard', 'side-control', 'north-south'], role: 'either', minSkill: 48, minControlSeconds: 2, counterPosition: 'half-guard' },
  americana: { zones: ['ground'], ground: ['side-control', 'north-south', 'mount'], role: 'controller', minSkill: 48, minControlSeconds: 4, counterPosition: 'half-guard' },
  'wrist-lock': { zones: ['ground'], ground: ['guard', 'side-control', 'mount', 'back'], role: 'either', minSkill: 66, minControlSeconds: 2, counterPosition: 'guard' },
  'heel-hook': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 66, minControlSeconds: 2, counterPosition: 'side-control' },
  'inside-heel-hook': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 68, minControlSeconds: 2, counterPosition: 'side-control' },
  'outside-heel-hook': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 66, minControlSeconds: 2, counterPosition: 'half-guard' },
  kneebar: { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 62, minControlSeconds: 2, counterPosition: 'half-guard' },
  'ankle-lock': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 54, minControlSeconds: 1, counterPosition: 'guard' },
  'darce-choke': { zones: ['clinch', 'ground'], ground: ['side-control', 'half-guard', 'guard', 'turtle', 'front-headlock'], role: 'controller', minSkill: 58, minControlSeconds: 2, counterPosition: 'half-guard' },
  'anaconda-choke': { zones: ['ground'], ground: ['side-control', 'turtle', 'front-headlock'], role: 'controller', minSkill: 60, minControlSeconds: 2, counterPosition: 'scramble' },
  'von-flue-choke': { zones: ['ground'], ground: ['side-control'], role: 'either', minSkill: 60, minControlSeconds: 4, counterPosition: 'guard' },
  'neck-crank': { zones: ['ground'], ground: ['back', 'side-control'], role: 'controller', minSkill: 52, minControlSeconds: 3, counterPosition: 'guard' },
  'calf-slicer': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 74, minControlSeconds: 3, counterPosition: 'half-guard' },
  'shoulder-choke': { zones: ['ground'], ground: ['side-control', 'mount'], role: 'controller', minSkill: 58, minControlSeconds: 4, counterPosition: 'half-guard' },
  'peruvian-necktie': { zones: ['ground'], ground: ['turtle', 'front-headlock'], role: 'controller', minSkill: 68, minControlSeconds: 2, counterPosition: 'scramble' },
  'japanese-necktie': { zones: ['ground'], ground: ['turtle', 'front-headlock'], role: 'controller', minSkill: 64, minControlSeconds: 2, counterPosition: 'scramble' },
  'bulldog-choke': { zones: ['ground'], ground: ['turtle', 'front-headlock', 'scramble'], role: 'controller', minSkill: 58, minControlSeconds: 1, counterPosition: 'guard' },
  'buggy-choke': { zones: ['ground'], ground: ['side-control', 'north-south'], role: 'bottom', minSkill: 72, minControlSeconds: 3, counterPosition: 'mount' },
  gogoplata: { zones: ['ground'], ground: ['guard', 'open-guard'], role: 'bottom', minSkill: 74, minControlSeconds: 3, counterPosition: 'side-control' },
  twister: { zones: ['ground'], ground: ['back'], role: 'controller', minSkill: 78, minControlSeconds: 5, counterPosition: 'scramble' },
  'north-south-choke': { zones: ['ground'], ground: ['north-south', 'side-control'], role: 'controller', minSkill: 64, minControlSeconds: 4, counterPosition: 'guard' },
  omoplata: { zones: ['ground'], ground: ['guard', 'open-guard'], role: 'bottom', minSkill: 60, minControlSeconds: 2, counterPosition: 'side-control' },
  baratoplata: { zones: ['ground'], ground: ['guard', 'open-guard'], role: 'bottom', minSkill: 68, minControlSeconds: 2, counterPosition: 'side-control' },
  'toe-hold': { zones: ['ground'], ground: ['leg-entanglement'], role: 'either', minSkill: 64, minControlSeconds: 2, counterPosition: 'half-guard' },
  'ezekiel-choke': { zones: ['ground'], ground: ['mount', 'guard'], role: 'either', minSkill: 62, minControlSeconds: 4, counterPosition: 'half-guard' },
};

/** Realistic no-gi follow-up submission chains triggered when an initial hold is defended. */
const SUBMISSION_CHAINS: Partial<Record<SubmissionName, SubmissionName[]>> = {
  'triangle-choke': ['armbar', 'omoplata', 'gogoplata'],
  armbar: ['triangle-choke', 'omoplata', 'straight-armlock'],
  's-mount-armbar': ['triangle-choke', 'arm-triangle'],
  kimura: ['armbar', 'straight-armlock', 'baratoplata'],
  omoplata: ['triangle-choke', 'baratoplata', 'armbar'],
  guillotine: ['darce-choke', 'anaconda-choke', 'japanese-necktie'],
  'darce-choke': ['anaconda-choke', 'japanese-necktie'],
  'anaconda-choke': ['darce-choke', 'peruvian-necktie'],
  'heel-hook': ['kneebar', 'toe-hold', 'ankle-lock'],
  'inside-heel-hook': ['kneebar', 'toe-hold', 'outside-heel-hook'],
  'outside-heel-hook': ['ankle-lock', 'toe-hold', 'kneebar'],
  kneebar: ['ankle-lock', 'toe-hold', 'heel-hook'],
};

/**
 * A submission is a staged sequence, not a single roll. Entry, secured, defense,
 * adjustment, resolution. Each stage emits its own event so the narrative can describe
 * the scramble honestly.
 */
export function resolveSubmission(ctx: ResolveCtx, attacker: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const defender = opponentOf(st, attacker);
  const action = dec.action as Extract<FightAction, { kind: 'submission' }>;
  const name = action.name;
  const pos = st.position;
  const difficulty = SUBMISSION_DIFFICULTY[name];
  let timeUsed = 0;

  const emit = (
    stage: 'entry' | 'secured' | 'defense' | 'adjustment' | 'resolution',
    result: FightActionResult,
    tags: string[],
    scoreImpact: number,
    damage = emptyDelta()
  ): void => {
    const chainTag = (attacker.chainDepth ?? 0) > 0 ? ['chain'] : [];
    ctx.push({
      round: st.round,
      clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
      actorId: attacker.id,
      defenderId: defender.id,
      stateBefore: publicPosition(pos, attacker.idx),
      action: { kind: 'submission', name, stage },
      result,
      stateAfter: publicPosition(pos, attacker.idx),
      damage,
      staminaCost: 0,
      scoreImpact,
      importance: importanceOf(result, damage, [...tags, ...chainTag]),
      tags: ['submission', ...chainTag, ...tags],
    });
  };

  // A failed attempt costs position far less often for the better submission grappler, who
  // knows how to chain to the next grip rather than give up the top. A flat chance made every
  // extra attempt by a skilled finisher a gift of position to the opponent.
  const lossScale = 2 * sigmoid((effective(st, defender, 'submission-offense') - effective(st, attacker, 'submission-offense')) / C.submissionSpread);
  const positionLoss = C.submission.positionLossOnFail * lossScale;

  // Stage 1: entry (respects position, control time, and technical prerequisite threshold)
  const req = SUBMISSION_REQUIREMENTS[name];
  const zoneOk = pos.zone !== 'standing' && req.zones.includes(pos.zone);
  const posOk = pos.zone !== 'ground' || req.ground.includes(pos.ground);
  const isController = pos.controller === attacker.idx;
  // Triangle choke requires bottom position from guard/open/butterfly/half-guard, or top position from mount.
  const triangleIllegal =
    name === 'triangle-choke' &&
    pos.zone === 'ground' &&
    ((pos.ground === 'mount' && !isController) ||
      ((pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard' || pos.ground === 'half-guard') && isController) ||
      (pos.ground !== 'mount' && pos.ground !== 'guard' && pos.ground !== 'open-guard' && pos.ground !== 'butterfly-guard' && pos.ground !== 'half-guard'));
  if (triangleIllegal) {
    return { timeUsed: 0, finish: NO_FINISH };
  }
  const roleOk =
    pos.zone !== 'ground' ||
    req.role === 'either' ||
    (req.role === 'controller' ? isController : !isController);
  const halfGuardTrianglePenalty =
    name === 'triangle-choke' && pos.zone === 'ground' && pos.ground === 'half-guard'
      ? Math.max(4, (74 - attacker.base.submissions) * 0.45)
      : 0;
  const skillDeficit = Math.max(0, req.minSkill - attacker.base.submissions);
  const controlDeficit = pos.zone === 'ground' ? Math.max(0, req.minControlSeconds - pos.heldSeconds) : 0;
  const reqPenalty =
    (zoneOk && posOk ? 0 : 8) +
    (roleOk ? 0 : 6) +
    halfGuardTrianglePenalty +
    skillDeficit * 0.14 +
    controlDeficit * 0.45;

  const setupBonus = buildSubmissionSetupBonus(attacker.fighter.build, name, {
    zone: pos.zone,
    ground: pos.ground,
    isController,
  });
  const flexDefBonus = buildSubmissionDefenseBonus(defender.fighter.build, name);

  const sigSub =
    zoneOk && posOk && roleOk
      ? signatureBonusForAction(attacker.fighter.signatureTechniques, name, publicPosition(pos, attacker.idx))
      : null;
  const sigTags = sigSub ? ['signature'] : [];

  spendStamina(attacker, C.stamina.costs.submissionAttempt);
  timeUsed += C.timeCost.submissionStage * 0.6;
  const entryAtk = effective(st, attacker, 'submission-offense', { bonus: -difficulty - reqPenalty + setupBonus });
  const entryDef = effective(st, defender, 'submission-defense');
  const entryP = clamp(
    (C.submission.entryBase + sigmoid((entryAtk - entryDef) / C.submissionSpread) * C.submission.entryScale) *
      (sigSub ? sigSub.multiplier : 1),
    0.03,
    0.85
  );
  if (!ctx.rng.chance(entryP)) {
    if (attacker.lastFailedSub === name) attacker.failedSubCount = (attacker.failedSubCount ?? 0) + 1;
    else {
      attacker.lastFailedSub = name;
      attacker.failedSubCount = 1;
    }
    emit('entry', 'defended', ['entry-failed', ...sigTags], 0.4);
    if (ctx.rng.chance(positionLoss)) {
      if (pos.zone === 'ground') {
        pos.ground = 'scramble';
        emitPositionLoss(ctx, attacker, defender);
      }
    }
    return { timeUsed, finish: NO_FINISH };
  }
  attacker.lastFailedSub = null;
  attacker.failedSubCount = 0;
  // Only a genuine attempt is recorded in the statistics. A failed grip that never
  // threatened anything is not a submission attempt on a scorecard or a stat sheet.
  bump(attacker, 'submissionAttempts');
  emit('entry', 'completed', ['entry-secured', ...sigTags], 1.4);

  // Stage 2: secured against active defense
  timeUsed += C.timeCost.submissionStage * 0.7;
  spendStamina(defender, C.stamina.costs.submissionAttempt * 1.15);
  const securedAtk = effective(st, attacker, 'submission-offense', { bonus: -difficulty * 0.5 - reqPenalty * 0.5 + setupBonus * 0.5 });
  const securedDef = effective(st, defender, 'submission-defense', { bonus: (defender.stamina < 40 ? -6 : 0) + flexDefBonus });
  const securedP = clamp(
    (C.submission.securedBase + sigmoid((securedAtk - securedDef) / C.submissionSpread) * C.submission.securedScale) *
      (sigSub ? sigSub.multiplier : 1),
    0.03,
    0.8
  );
  if (!ctx.rng.chance(securedP)) {
    emit('defense', 'escaped', ['escaped'], 0.8);
    // Skilled grapplers can chain straight into a legal follow-up submission (hard-capped to depth 1).
    const chainCandidates = (SUBMISSION_CHAINS[name] ?? []).filter((cand) => {
      const creq = SUBMISSION_REQUIREMENTS[cand];
      if (!creq) return false;
      const cz = pos.zone !== 'standing' && creq.zones.includes(pos.zone);
      const cp = pos.zone !== 'ground' || creq.ground.includes(pos.ground);
      const cr = pos.zone !== 'ground' || creq.role === 'either' || (creq.role === 'controller' ? isController : !isController);
      return cz && cp && cr && attacker.base.submissions >= Math.max(48, creq.minSkill - 6);
    });
    if ((attacker.chainDepth ?? 0) < 1 && chainCandidates.length > 0 && attacker.stamina > 32) {
      const chainChance = clamp(0.09 + (attacker.base.submissions - 60) * 0.0045, 0.05, 0.24);
      if (ctx.rng.chance(chainChance)) {
        const favChains = (attacker.fighter.favoriteSubmissions ?? []).filter((s) => chainCandidates.includes(s));
        const nextSub = favChains.length > 0 && ctx.rng.chance(0.65) ? ctx.rng.pick(favChains) : ctx.rng.pick(chainCandidates);
        spendStamina(attacker, C.stamina.costs.submissionAttempt * 0.6);
        attacker.chainDepth = (attacker.chainDepth ?? 0) + 1;
        const chained = resolveSubmission(ctx, attacker, { action: { kind: 'submission', name: nextSub, stage: 'entry' }, power: 0.72 });
        attacker.chainDepth = Math.max(0, (attacker.chainDepth ?? 1) - 1);
        return { timeUsed: timeUsed + chained.timeUsed, finish: chained.finish };
      }
    }
    if (ctx.rng.chance(positionLoss * 1.4)) {
      if (pos.zone === 'ground') {
        pos.controller = defender.idx;
        pos.ground = req.counterPosition;
        emitPositionLoss(ctx, attacker, defender);
      }
    }
    return { timeUsed, finish: NO_FINISH };
  }
  emit('secured', 'completed', ['submission-secured'], 2.2);

  // Stage 3: final adjustment. Fatigue and damage on the defender matter most here.
  timeUsed += C.timeCost.submissionStage * 0.8;
  const fatigueTerm = clamp((60 - defender.stamina) / 60, 0, 1) * C.submission.fatigueScale * 12;
  // Difficulty applies at the finish as well. Ignoring it here let a secured twister tap a
  // fighter about as often as a secured rear naked choke.
  const finishAtk = effective(st, attacker, 'submission-offense', { bonus: fatigueTerm - difficulty * C.submission.finishDifficultyWeight });
  const finishDef = effective(st, defender, 'submission-defense', { bonus: flexDefBonus });
  const finishP = clamp(C.submission.finishBase + sigmoid((finishAtk - finishDef) / C.submissionSpread) * C.submission.finishScale, 0.015, 0.78);

  if (ctx.rng.chance(finishP)) {
    const technical = ctx.rng.chance(C.submission.technicalChance);
    const dmg = emptyDelta();
    if (JOINT_LOCKS.includes(name)) dmg.joint = 12 + ctx.rng.next() * 20;
    addDamage(defender.damage, dmg);
    emit('resolution', technical ? 'technical-submission' : 'tapped', ['finish'], 6, dmg);
    return {
      timeUsed,
      finish: {
        method: technical ? 'technical-submission' : 'submission',
        winnerIdx: attacker.idx,
        submissionName: name,
      },
    };
  }

  // Survived. Joint locks still leave a mark.
  const dmg = emptyDelta();
  if (JOINT_LOCKS.includes(name) && ctx.rng.chance(0.45)) dmg.joint = 4 + ctx.rng.next() * 9;
  addDamage(defender.damage, dmg);
  emit('adjustment', 'escaped', ['survived'], 1.2, dmg);
  if (ctx.rng.chance(positionLoss)) {
    if (pos.zone === 'ground') {
      pos.controller = defender.idx;
      pos.ground = req.counterPosition;
      emitPositionLoss(ctx, attacker, defender);
    }
  }
  return { timeUsed, finish: NO_FINISH };
}

function emitPositionLoss(ctx: ResolveCtx, attacker: SideState, defender: SideState): void {
  ctx.push({
    round: ctx.st.round,
    clockSecondsRemaining: Math.max(0, Math.round(ctx.st.clock)),
    actorId: defender.id,
    defenderId: attacker.id,
    stateBefore: publicPosition(ctx.st.position, defender.idx),
    action: { kind: 'grapple', name: 'reversal' },
    result: 'reversed',
    stateAfter: publicPosition(ctx.st.position, defender.idx),
    damage: emptyDelta(),
    staminaCost: 0,
    scoreImpact: 1.1,
    importance: 'major',
    tags: ['grappling', 'position-change'],
  });
}

// ---------------------------------------------------------------------------
// Movement, clinch entry and defensive actions
// ---------------------------------------------------------------------------

export function resolveMovement(ctx: ResolveCtx, actor: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const pos = st.position;
  const defender = opponentOf(st, actor);
  const action = dec.action as Extract<FightAction, { kind: 'movement' }>;
  const stateBefore = publicPosition(pos, actor.idx);
  const RANGES: ('long' | 'kick' | 'boxing' | 'pocket')[] = ['long', 'kick', 'boxing', 'pocket'];
  let timeUsed = C.timeCost.movement * (0.7 + ctx.rng.next() * 0.6);
  let result: FightActionResult = 'completed';
  const tags: string[] = ['movement'];

  const legs = totalLegDamage(actor.damage);
  const bodyMobilityDrag = clamp((actor.damage.body - 12) / 110, 0, 0.34);
  const mobility = clamp(1 - legs / 70 - bodyMobilityDrag, 0.28, 1);
  const oppIsStockton = isStocktonSide(defender);
  const oppIsVikingMove = isVikingBerserkerMovement(defender);

  switch (action.name) {
    case 'press-forward': {
      const isStocktonMove = actor.movementStyle === 'stockton-pressure-movement' || isStocktonSide(actor);
      const isVikingMove = isVikingBerserkerMovement(actor);
      const moveCostMult = actor.movementStyle === 'stockton-pressure-movement' ? 0.86 : 1;
      spendStamina(actor, C.stamina.costs.pressureMovement * 1.4 * moveCostMult);
      const cur = RANGES.indexOf(pos.range);
      const opposition = effective(st, defender, 'strike-defense') - effective(st, actor, 'strike-offense');
      const pressureBonus =
        actor.movementStyle === 'stockton-pressure-movement'
          ? 0.1
          : isVikingMove
            ? 0.08
            : actor.movementStyle === 'forward-pressure'
              ? 0.05
              : 0;
      const p = clamp(0.62 * mobility + pressureBonus - opposition * 0.008, 0.15, 0.92);
      if (pos.zone === 'standing' && ctx.rng.chance(p) && cur < RANGES.length - 1) {
        const prevRange = pos.range;
        pos.range = RANGES[cur + 1];
        pos.inactivitySeconds = 0;
        if (isStocktonMove) {
          tags.push('stockton-march');
          if (prevRange === 'boxing' && pos.range === 'pocket') {
            pos.nearFence = true;
            defender.cagePinnedSeconds = (defender.cagePinnedSeconds ?? 0) + 2.5;
            tags.push('cage-walkdown', 'fence-pin');
            if ((defender.cagePinnedSeconds ?? 0) >= 4.5) {
              maybeEscalateFrustration(ctx, actor, defender, 4.5, tags);
            }
          }
        } else if (isVikingMove) {
          tags.push('heavy-pressure');
          if ((prevRange === 'long' || prevRange === 'kick') && actor.stamina >= 35) {
            tags.push('viking-explosive-entry');
          }
          if (prevRange === 'boxing' && pos.range === 'pocket') {
            pos.nearFence = true;
            defender.cagePinnedSeconds = (defender.cagePinnedSeconds ?? 0) + 2.2;
            tags.push('cage-cutoff', 'fence-pin');
          }
        } else if (prevRange === 'boxing' && pos.range === 'pocket' && ctx.rng.chance(0.45)) {
          pos.nearFence = true;
          defender.cagePinnedSeconds = (defender.cagePinnedSeconds ?? 0) + 1.5;
        }
      } else {
        result = 'no-effect';
      }
      break;
    }
    case 'retreat': {
      spendStamina(actor, C.stamina.costs.pressureMovement);
      const cur = RANGES.indexOf(pos.range);
      if (pos.zone === 'clinch') {
        const wasFence = pos.clinchKind === 'fence';
        const atk = effective(st, actor, 'clinch');
        const def = effective(st, defender, 'clinch');
        const fenceHold = wasFence && (oppIsStockton || oppIsVikingMove) ? 0.08 : 0;
        if (ctx.rng.chance(clamp(sigmoid((atk - def) / C.grappleSpread) * 0.8 - fenceHold, 0.1, 0.85))) {
          resetToStanding(pos, 'boxing');
          actor.cagePinnedSeconds = 0;
          tags.push('clinch-break');
          if (wasFence) tags.push('fence-escape');
        } else {
          result = 'defended';
          if (wasFence) tags.push('fence-cutoff');
        }
      } else if (cur > 0) {
        // Near the fence, a pressuring opponent can cut off straight-line retreats (never automatic).
        const cutoffPenalty =
          pos.nearFence && oppIsStockton
            ? clamp(0.14 + ((defender.sub?.footwork ?? 55) - 55) * 0.003, 0.08, 0.28)
            : pos.nearFence && oppIsVikingMove
              ? clamp(0.12 + ((defender.sub?.footwork ?? 55) - 55) * 0.003, 0.07, 0.24)
              : pos.nearFence
                ? 0.08
                : 0;
        if (ctx.rng.chance(clamp(0.7 * mobility - cutoffPenalty, 0.2, 0.92))) {
          const prevNearFence = Boolean(pos.nearFence);
          pos.range = RANGES[cur - 1];
          if (prevNearFence && (pos.range === 'long' || pos.range === 'kick' || pos.range === 'boxing')) {
            pos.nearFence = false;
            actor.cagePinnedSeconds = 0;
            tags.push('fence-escape');
          }
          if (actor.movementStyle === 'jkd-intercepting') tags.push('jkd-angle-control');
        } else {
          result = 'no-effect';
          if (pos.nearFence) tags.push('fence-cutoff');
        }
      } else {
        result = 'no-effect';
      }
      break;
    }
    case 'circle': {
      spendStamina(actor, C.stamina.costs.pressureMovement * 0.7);
      pos.inactivitySeconds += timeUsed * 0.4;
      if (actor.movementStyle === 'jkd-intercepting') tags.push('jkd-angle-control');
      if (isVikingBerserkerMovement(actor)) {
        tags.push('viking-lateral', 'viking-angle');
        if (pos.nearFence) tags.push('cage-cutoff');
      }
      // Lateral circling is the realistic escape route off the fence.
      if (pos.nearFence) {
        const escapeEdge = ((actor.sub?.footwork ?? 55) - (defender.sub?.footwork ?? 55)) * 0.006;
        const escapeChance = clamp(((oppIsStockton || oppIsVikingMove) ? 0.42 : 0.56) * mobility + escapeEdge, 0.18, 0.85);
        if (ctx.rng.chance(escapeChance)) {
          pos.nearFence = false;
          actor.cagePinnedSeconds = 0;
          tags.push('fence-escape');
        } else if (oppIsStockton || oppIsVikingMove) {
          tags.push('fence-cutoff');
        }
      }
      break;
    }
    case 'feint': {
      spendStamina(actor, C.stamina.costs.pressureMovement * 0.5);
      timeUsed = C.timeCost.feint;
      tags.push('feint');
      if (actor.movementStyle === 'jkd-intercepting') tags.push('jkd-angle-control');
      if (isVikingBerserkerMovement(actor)) tags.push('viking-angle');
      break;
    }
    case 'reset': {
      if (pos.zone === 'clinch') {
        const wasFence = pos.clinchKind === 'fence';
        const atk = effective(st, actor, 'clinch');
        const def = effective(st, defender, 'clinch');
        const fenceHold = wasFence && (oppIsStockton || oppIsVikingMove) ? 0.08 : 0;
        if (ctx.rng.chance(clamp(sigmoid((atk - def) / C.grappleSpread) * 0.75 - fenceHold, 0.1, 0.85))) {
          resetToStanding(pos, 'boxing');
          actor.cagePinnedSeconds = 0;
          tags.push('clinch-break');
          if (wasFence) tags.push('fence-escape');
        } else {
          result = 'defended';
          if (wasFence) tags.push('fence-cutoff');
        }
      } else if (pos.downedIdx !== null) {
        pos.downedIdx = null;
        resetToStanding(pos, 'boxing');
        tags.push('let-up');
      } else {
        resetToStanding(pos, 'long');
      }
      break;
    }
    case 'recover': {
      timeUsed = C.timeCost.movement * 1.4;
      actor.stamina = clamp(actor.stamina + 1.4, 0, C.stamina.max);
      pos.inactivitySeconds += timeUsed;
      tags.push('recover');
      if (isVikingBerserkerMovement(actor)) {
        actor.damage.balance = Math.max(0, actor.damage.balance - 1.5);
        actor.composureShake = Math.max(0, (actor.composureShake ?? 0) - 0.12);
        tags.push('controlled-recovery');
      }
      break;
    }
  }

  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: actor.id,
    defenderId: defender.id,
    stateBefore,
    action,
    result,
    stateAfter: publicPosition(pos, actor.idx),
    damage: emptyDelta(),
    staminaCost: 0,
    scoreImpact: 0,
    importance: 'trivial',
    tags,
  });

  return { timeUsed, finish: NO_FINISH };
}

export function resolveDefensiveAction(ctx: ResolveCtx, actor: SideState, dec: Decision): ResolveOutcome {
  const st = ctx.st;
  const pos = st.position;
  const defender = opponentOf(st, actor);
  const action = dec.action as Extract<FightAction, { kind: 'defense' }>;
  const timeUsed = C.timeCost.feint * (0.8 + ctx.rng.next() * 0.5);
  const tags = ['defense'];
  if (action.name === 'angle-exit' && pos.zone === 'standing') {
    const RANGES: ('long' | 'kick' | 'boxing' | 'pocket')[] = ['long', 'kick', 'boxing', 'pocket'];
    const cur = RANGES.indexOf(pos.range);
    if (cur > 0 && ctx.rng.chance(0.6)) {
      pos.range = RANGES[cur - 1];
      if (pos.nearFence) {
        pos.nearFence = false;
        actor.cagePinnedSeconds = 0;
        tags.push('fence-escape');
      }
    }
  }
  if (action.name === 'shell') {
    actor.stamina = clamp(actor.stamina + 0.6, 0, C.stamina.max);
    pos.inactivitySeconds += timeUsed;
  }
  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: actor.id,
    defenderId: defender.id,
    stateBefore: publicPosition(pos, actor.idx),
    action,
    result: 'completed',
    stateAfter: publicPosition(pos, actor.idx),
    damage: emptyDelta(),
    staminaCost: 0,
    scoreImpact: 0,
    importance: 'trivial',
    tags,
  });
  return { timeUsed, finish: NO_FINISH };
}

export function resolveClinchEntry(ctx: ResolveCtx, actor: SideState): ResolveOutcome {
  const st = ctx.st;
  const pos = st.position;
  const defender = opponentOf(st, actor);
  const stateBefore = publicPosition(pos, actor.idx);
  const spent = spendStamina(actor, C.stamina.costs.clinchWork);
  const atk = effective(st, actor, 'clinch');
  const def = effective(st, defender, 'clinch');
  const nearFenceBonus = pos.nearFence && isStocktonSide(actor) && pos.range === 'pocket' ? 3.5 : 0;
  const p = clamp(sigmoid((atk + nearFenceBonus - def) / C.grappleSpread) * 0.85, 0.08, 0.88);
  const timeUsed = C.timeCost.clinchWork * (0.7 + ctx.rng.next() * 0.5);
  let result: FightActionResult = 'stuffed';
  const tags = ['clinch-entry'];
  if (ctx.rng.chance(p)) {
    pos.zone = 'clinch';
    pos.controller = actor.idx;
    const fenceChance = pos.nearFence ? 0.78 : pos.range === 'pocket' && isStocktonSide(actor) ? 0.62 : 0.45;
    pos.clinchKind = ctx.rng.chance(fenceChance) ? 'fence' : 'open';
    if (pos.clinchKind === 'fence') {
      pos.nearFence = true;
      defender.cagePinnedSeconds = (defender.cagePinnedSeconds ?? 0) + 1.5;
      tags.push('fence-pin');
    }
    pos.heldSeconds = 0;
    pos.inactivitySeconds = 0;
    result = 'completed';
  }
  ctx.push({
    round: st.round,
    clockSecondsRemaining: Math.max(0, Math.round(st.clock - timeUsed)),
    actorId: actor.id,
    defenderId: defender.id,
    stateBefore,
    action: { kind: 'wrestle', name: 'body-lock' },
    result,
    stateAfter: publicPosition(pos, actor.idx),
    damage: emptyDelta(),
    staminaCost: spent,
    scoreImpact: result === 'completed' ? 0.4 : 0,
    importance: 'minor',
    tags,
  });
  return { timeUsed, finish: NO_FINISH };
}

export { isKick, isSpinning };
