import { signatureBonusForAction } from '../config/backgrounds';
import { buildAiBias, buildSubmissionPickWeight } from '../config/builds';
import { CALIBRATION as C } from '../config/calibration';
import { COMBO_BY_ID } from '../config/combos';
import { clamp, Rng } from '../rng';
import type { FightAction, StrikeAction, SubmissionName, WrestlingAction } from '../types/fight';
import { effective } from './effective';
import { GROUND_VALUE, isStocktonSide, isVikingBerserkerMovement, isVikingBerserkerSide, opponentOf, publicPosition, totalLegDamage, type FightState, type SideState } from './state';
import { deriveFighterProfile, tacticalReadQuality } from '../world/profiles';
import { MOVEMENT_STYLE_META } from '../config/attributes';

export interface Decision {
  action: FightAction;
  target?: 'head' | 'body' | 'leg';
  /** Commitment level, 0 to 1. Higher means more damage, more stamina and more exposure. */
  power: number;
  /** Set when the fighter is deliberately closing or opening distance with the action. */
  rangeIntent?: -1 | 0 | 1;
}

interface Weighted<T> {
  item: T;
  weight: number;
}

function pickWeighted<T>(rng: Rng, options: Weighted<T>[]): T {
  return rng.weighted(options, (o) => o.weight).item;
}

// ---------------------------------------------------------------------------
// Situational assessment
// ---------------------------------------------------------------------------

/**
 * The AI's own read of the scorecard. It uses the same statistics a judge would see,
 * never the hidden true score and never any knowledge of future random outcomes.
 */
export function estimateRoundLead(st: FightState, side: SideState): number {
  const opp = opponentOf(st, side);
  const mine = side.roundStats;
  const theirs = opp.roundStats;
  let score = 0;
  score += (mine.sigStrikesLanded - theirs.sigStrikesLanded) * 1.0;
  score += (mine.knockdowns - theirs.knockdowns) * 9;
  score += (mine.takedownsLanded - theirs.takedownsLanded) * 3;
  score += (mine.controlSeconds - theirs.controlSeconds) * 0.03;
  score += (mine.submissionAttempts - theirs.submissionAttempts) * 2.2;
  score += (opp.damage.head - side.damage.head) * 0.12;
  return score;
}

export function estimateFightLead(st: FightState, side: SideState): number {
  const opp = opponentOf(st, side);
  let score = 0;
  score += (side.fightStats.sigStrikesLanded - opp.fightStats.sigStrikesLanded) * 0.7;
  score += (side.fightStats.knockdowns - opp.fightStats.knockdowns) * 8;
  score += (side.fightStats.takedownsLanded - opp.fightStats.takedownsLanded) * 2.6;
  score += (side.fightStats.controlSeconds - opp.fightStats.controlSeconds) * 0.025;
  return score;
}

/**
 * Refreshes the live tactical stance. Called at round start and occasionally mid round.
 * A fighter behind late takes more risk, a fighter ahead late protects, a tired wrestler
 * stops shooting, a hurt fighter looks for a place to survive.
 */
export function updateTactics(st: FightState, side: SideState, rng: Rng): void {
  const opp = opponentOf(st, side);
  const roundsLeft = st.scheduledRounds - st.round;
  const fightLead = estimateFightLead(st, side);
  const roundLead = estimateRoundLead(st, side);
  const lateInRound = st.clock < 90;
  const lateInFight = roundsLeft === 0 || (roundsLeft === 1 && st.clock < 150);

  side.desperate = false;
  side.protectingLead = false;
  const stocktonComposed =
    isStocktonSide(side) &&
    (side.sub?.composure ?? 50) >= 64 &&
    (side.sub?.fightIq ?? 55) >= 58 &&
    (side.composureShake ?? 0) < 0.75;

  if (lateInFight && fightLead < (stocktonComposed ? -9.5 : -6)) {
    side.desperate = true;
  } else if (lateInFight && fightLead > 8) {
    side.protectingLead = true;
  } else if (lateInRound && roundLead < -4 && roundsLeft <= 1 && !stocktonComposed) {
    side.desperate = true;
  }

  const staminaFactor = clamp(side.stamina / 70, 0.35, 1.15);
  const hurt = side.stunSecondsRemaining > 0 || side.damage.head > 45;
  const singleShotShrug =
    !hurt &&
    isStocktonSide(side) &&
    (side.recentHardShots ?? 0) <= 1.6 &&
    (side.sub?.composure ?? 50) >= 62 &&
    side.base.durability >= 60;
  const bodyOutputDrag = clamp(1 - Math.max(0, side.damage.body - 16) / 115, 0.68, 1);
  const frustrationPush = (side.frustration ?? 0) >= 25 ? 1 + clamp(((side.frustration ?? 0) - 20) * 0.004, 0, 0.16) : 1;

  let aggression = side.plan.pressure * 0.55 + side.plan.pace * 0.45;
  if (side.desperate) aggression *= C.ai.desperationScale;
  if (side.protectingLead) aggression /= C.ai.leadProtectionScale;
  if (hurt) aggression *= 0.55;
  else if (singleShotShrug && side.damage.head > 18) aggression *= 1.04;
  aggression *= staminaFactor * bodyOutputDrag * frustrationPush;
  side.aggression = clamp(aggression, 0.08, 1.6);

  const bBias = buildAiBias(side.fighter.build);
  // Pace target. Five round fights force a lower early ceiling for anyone sensible.
  const paceCeiling = st.scheduledRounds === 5 && st.round <= 2 ? C.ai.fiveRoundPacing : 1;
  const endurancePaceBoost = side.fighter.build === 'endurance' && side.stamina > 30 ? 1.07 : 1;
  const stocktonLateRoundBoost =
    isStocktonSide(side) &&
    (st.round === 3 || st.round === 5) &&
    side.base.cardio >= 70 &&
    side.stamina >= 34 &&
    side.damage.body < 35
      ? 1.12
      : 1;
  side.paceTarget = clamp(
    (side.plan.pace + (bBias.pace ?? 0)) *
      paceCeiling *
      staminaFactor *
      bodyOutputDrag *
      endurancePaceBoost *
      stocktonLateRoundBoost,
    0.15,
    1.38
  );

  // Where does this fighter want the fight.
  // The submission matchup is part of what the mat offers. Leaving it out meant a far better
  // submission artist had no more reason to want the ground than anyone else, so the rating only
  // mattered in the fights that happened to go there.
  const myGroundEdge =
    effective(st, side, 'ground-offense') -
    effective(st, opp, 'ground-defense') +
    (effective(st, side, 'takedown-offense') - effective(st, opp, 'takedown-defense')) +
    (effective(st, side, 'submission-offense') - effective(st, opp, 'submission-defense')) * C.ai.submissionStyleWeight;
  const myStandingEdge = effective(st, side, 'strike-offense') - effective(st, opp, 'strike-defense');

  // A fighter takes the fight where they are better relative to this opponent. Judging the
  // ground edge alone, against a fixed bar, left a much better grappler standing and trading
  // with an equal striker, so the grappling ratings hardly decided anything.
  side.styleEdge = myGroundEdge - myStandingEdge;
  const isStockton = isStocktonSide(side);
  const isViking = isVikingBerserkerSide(side);
  const explicitGrapplingPlan =
    side.gamePlan.includes('takedown-pressure') ||
    side.gamePlan.includes('fence-wrestling') ||
    side.gamePlan.includes('top-control') ||
    side.gamePlan.includes('submission-hunting');
  const primaryStyle = deriveFighterProfile(side.fighter).primary.key;
  // Stockton Pressure Fighting is boxing-first with dangerous secondary BJJ: never auto-classify
  // high submissions into a takedown-chasing BJJ specialist archetype.
  // Viking Berserker hunts aggressive BJJ finishes once on the mat, but keeps takedowns situational.
  const isBjjSpecialist =
    !isStockton &&
    !isViking &&
    (primaryStyle === 'bjj-finisher' ||
      (side.base.submissions >= 72 && side.base.submissions >= side.base.striking - 6));
  const isWrestlingSpecialist =
    !isStockton &&
    !isViking &&
    (primaryStyle === 'elite-wrestler' ||
      (side.base.wrestling >= 72 && side.base.wrestling >= side.base.striking - 6));
  const isGrapplerArchetype =
    !isStockton &&
    !isViking &&
    (isBjjSpecialist ||
      isWrestlingSpecialist ||
      side.base.grappling >= 74);
  const iqRead = side.sub ? clamp(side.sub.fightIq / 100, 0.45, 1.05) : 0.7;
  // A high-TDD striker deters sloppy shots from a weaker wrestler; strong BJJ specialists still look for entries.
  const tddDeterrent =
    opp.base.wrestling >= 78 && side.base.wrestling < opp.base.wrestling - 6
      ? (isBjjSpecialist ? 0.05 : isStockton ? 0.2 : isViking ? 0.16 : 0.11) * iqRead
      : 0;
  let groundDesire = side.plan.takedown * 0.5 + side.plan.ground * 0.5;
  groundDesire += clamp(side.styleEdge / C.ai.styleEdgeScale, -0.35, 0.52);
  if (isWrestlingSpecialist) groundDesire += 0.18;
  else if (isBjjSpecialist) groundDesire += 0.17;
  else if (isGrapplerArchetype) groundDesire += 0.11;
  if (!isStockton && !isViking && side.base.grappling >= 76 && side.base.submissions >= 72) groundDesire += 0.05;
  groundDesire += ((bBias.takedown ?? 0) + (bBias.ground ?? 0)) * 0.45;
  groundDesire -= tddDeterrent;
  if (side.plan.avoidStrength && myStandingEdge < myGroundEdge) groundDesire += isStockton ? 0.12 : 0.2;
  if (side.stamina < 40) groundDesire -= 0.25;
  if (hurt) groundDesire += isStockton ? 0.06 : 0.28;
  if (isStockton) {
    // Only want the mat deliberately with an explicit grappling plan, hurt opponent, or major edge while losing standing.
    const bigMatAdvantage = side.styleEdge >= 14 && (myStandingEdge < -4 || explicitGrapplingPlan);
    const hurtOpening = opp.stunSecondsRemaining > 0 && side.base.submissions >= 68;
    side.wantsGround =
      hurtOpening ||
      (explicitGrapplingPlan && groundDesire > 0.58 + (rng.next() - 0.5) * 0.1) ||
      bigMatAdvantage;
  } else if (isViking) {
    // Situational takedowns (~10% standing weight): pursue the mat when hurt/opening/clear edge exists, not blindly.
    const bigMatEdge = side.styleEdge >= 9 && myStandingEdge < 4;
    const opening = opp.stunSecondsRemaining > 0 || opp.damage.balance >= 12 || opp.stamina < 42;
    side.wantsGround =
      opening ||
      bigMatEdge ||
      (explicitGrapplingPlan && groundDesire > 0.52 + (rng.next() - 0.5) * 0.1) ||
      groundDesire > 0.62 + (rng.next() - 0.5) * 0.12;
  } else {
    side.wantsGround = groundDesire > 0.46 + (rng.next() - 0.5) * 0.12;
  }

  let distanceDesire = side.plan.distance + (bBias.distance ?? 0) + clamp(side.reachAdvantage / 8, -0.25, 0.3);
  if (side.protectingLead) distanceDesire += 0.18;
  if (hurt) distanceDesire += 0.3;
  if (side.desperate) distanceDesire -= 0.24;
  // A fighter looking for the takedown has to close the distance to shoot. Staying at long
  // range, where no takedown is available, kept most grapplers striking all night.
  if (side.wantsGround) distanceDesire -= C.ai.grapplerCloseDistance;
  if (totalLegDamage(side.damage) > C.striking.legDamageMobilityThreshold) distanceDesire -= 0.2;
  // Apply build pressure nudge softly alongside movement style preference.
  if (bBias.pressure) side.aggression = clamp(side.aggression + bBias.pressure * 0.45, 0.1, 1.5);
  // Apply movement style preference scaled by footwork, speed, and fight IQ.
  const moveMeta = side.movementStyle ? MOVEMENT_STYLE_META[side.movementStyle] : null;
  if (moveMeta && side.sub) {
    const moveSkill = clamp((side.sub.footwork + side.sub.speed + side.sub.fightIq) / 210, 0.5, 1.3);
    distanceDesire += moveMeta.aiBias.distance * moveSkill * 0.45;
    side.aggression = clamp(side.aggression + moveMeta.aiBias.pressure * moveSkill * 0.35, 0.1, 1);
  }

  // Mid-fight adaptation: driven by real observed events, fight IQ, experience, reaction,
  // composure, own style, and corner cue (no artificial stat bonuses).
  const baseRead = tacticalReadQuality(side.fighter, side.tacticalFamiliarity);
  const subIqFactor = side.sub
    ? clamp((side.sub.fightIq * 0.5 + side.sub.reaction * 0.25 + side.sub.composure * 0.25) / 100, 0.4, 1.15)
    : 0.7;
  const read = clamp(baseRead * 0.65 + subIqFactor * 0.35, 0.25, 1.0);
  const adapted = side.adaptedTags ?? (side.adaptedTags = []);
  const recordAdapt = (tag: string) => {
    if (!adapted.includes(tag)) adapted.push(tag);
  };

  if (st.round >= 2 && read > 0.56) {
    // Fading opponent: press distance safely when fresher.
    if (opp.stamina < 45 && side.stamina > opp.stamina + 8) {
      distanceDesire -= 0.08 * read;
      side.aggression = clamp(side.aggression + 0.07 * read, 0.1, 1);
      recordAdapt('press-fading-opponent');
    }
    // Opponent defending takedowns well: stop forcing low-percentage shots.
    if ((opp.oppTdDefended ?? 0) >= 3 && (side.oppTdLanded ?? 0) === 0 && side.failedTdCount && side.failedTdCount >= 2) {
      side.wantsGround = false;
      recordAdapt('respect-td-defense');
    }
    // Opponent struggling to stop takedowns: hunt more level changes.
    if ((side.oppTdLanded ?? 0) >= 2 && myGroundEdge >= (isStockton ? myStandingEdge + 8 : myStandingEdge - 6)) {
      side.wantsGround = true;
      distanceDesire -= 0.12 * read;
      recordAdapt('exploit-weak-tdd');
    }
    // Opponent landing heavy leg/body/head kicks repeatedly: crowd the kicking range.
    if ((side.oppKicksLanded ?? 0) >= 4) {
      distanceDesire -= 0.1 * read;
      recordAdapt('crowd-kicking-range');
    }
    // Opponent repeating the same action: sharpen defensive counter readiness.
    if ((side.oppActionRepeatCount ?? 0) >= 3) {
      side.aggression = clamp(side.aggression - 0.06 * read, 0.1, 1);
      recordAdapt('read-repeated-pattern');
    }
    // Behind on strikes with grappling upside.
    if (side.roundStats.sigStrikesLanded + (isStockton ? 10 : 4) < opp.roundStats.sigStrikesLanded && myGroundEdge > myStandingEdge + (isStockton ? 6 : -4)) {
      side.wantsGround = side.wantsGround || read > 0.68;
    }
  }
  side.wantsDistance = distanceDesire > side.plan.pressure;
}

// ---------------------------------------------------------------------------
// Action menus
// ---------------------------------------------------------------------------

const PUNCHES_LONG: StrikeAction[] = ['jab', 'cross', 'jab-cross', 'body-jab-head-cross'];
const PUNCHES_BOXING: StrikeAction[] = [
  'jab',
  'cross',
  'hook',
  'overhand',
  'body-punch',
  'combination',
  'jab-cross',
  'double-jab-cross',
  'jab-cross-hook',
  'jab-low-kick',
  'jab-cross-low-kick',
  'jab-cross-high-kick',
  'cross-lead-hook-rear-kick',
  'jab-body-shot-head-hook',
  'hook-cross',
  'body-hook-head-hook',
  'jab-cross-uppercut',
  'lead-hook-rear-straight',
  'feint-overhand',
  'body-jab-head-cross',
  'leg-kick-cross',
];
const PUNCHES_POCKET: StrikeAction[] = [
  'hook',
  'uppercut',
  'overhand',
  'combination',
  'body-punch',
  'jab-cross-hook',
  'jab-body-shot-head-hook',
  'hook-cross',
  'body-hook-head-hook',
  'jab-cross-uppercut',
  'lead-hook-rear-straight',
  'uppercut-hook',
];

function kickOptions(side: SideState, st: FightState): Weighted<StrikeAction>[] {
  const legDamage = totalLegDamage(side.damage);
  const mobility = clamp(1 - legDamage / 60, 0.25, 1);
  const kickSkill = side.tendencies.kicking;
  const risky = side.tendencies.riskTolerance;
  const injuredKicks = side.injuryEffects.some((i) => i.blocksKicks);
  const kickMult = (injuredKicks ? 0.25 : 1) * mobility;
  const range = st.position.range;
  const rangeOk = range === 'long' || range === 'kick';
  const list: Weighted<StrikeAction>[] = [
    { item: 'low-kick', weight: kickSkill * (0.8 + side.plan.legKick * 1.6) * kickMult * (rangeOk ? 1.2 : 0.5) },
    { item: 'calf-kick', weight: kickSkill * (0.55 + side.plan.legKick * 1.4) * kickMult * (rangeOk ? 1.1 : 0.4) },
    { item: 'body-kick', weight: kickSkill * (0.5 + side.plan.bodyAttack * 0.9) * kickMult * (rangeOk ? 1 : 0.3) },
    { item: 'head-kick', weight: kickSkill * 0.28 * kickMult * (0.5 + risky) * (rangeOk ? 1 : 0.2) },
    { item: 'front-kick', weight: kickSkill * 0.3 * kickMult * (side.plan.distance + 0.3) },
    { item: 'side-kick', weight: kickSkill * 0.14 * kickMult * side.plan.distance },
    { item: 'spinning-kick', weight: kickSkill * 0.1 * kickMult * risky * (side.desperate ? 2.2 : 1) },
  ];
  const opp = opponentOf(st, side);
  const isJkd = side.fighter.fightingBackground === 'jkd';
  const oppPressuring =
    opp.aggression > 0.68 ||
    opp.movementStyle === 'forward-pressure' ||
    opp.movementStyle === 'stationary-pressure' ||
    opp.movementStyle === 'stockton-pressure-movement' ||
    opp.plan.pressure > 0.6;
  const highSpeedTiming = side.sub ? (side.sub.speed + side.sub.timing) >= 136 : false;
  if (isJkd || highSpeedTiming) {
    const jkdBoost = isJkd ? 1.85 : 0.55;
    list.push({
      item: 'leading-side-kick',
      weight:
        kickSkill *
        0.22 *
        jkdBoost *
        kickMult *
        (rangeOk ? 1.25 : 0.55) *
        (side.plan.distance + 0.4) *
        (side.lastStrikeThrown === 'leading-side-kick' ? 0.5 : 1),
    });
    list.push({
      item: 'jeet-tek',
      weight:
        kickSkill *
        0.2 *
        jkdBoost *
        kickMult *
        (oppPressuring ? 1.7 : 0.75) *
        (rangeOk ? 1.2 : 0.5) *
        (side.lastStrikeThrown === 'jeet-tek' ? 0.5 : 1),
    });
  }
  return list.filter((o) => o.weight > 0.001);
}

function chooseStandingStrike(st: FightState, side: SideState, rng: Rng): Decision {
  const range = st.position.range;
  const opts: Weighted<StrikeAction>[] = [];
  const pocketBias = 1 - side.plan.distance;

  const learned = new Set(side.fighter.learnedTechniques ?? []);
  const favStrikeSet = new Set<string>();
  for (const cid of side.fighter.favoriteCombos ?? []) {
    const def = COMBO_BY_ID[cid];
    if (def?.strikeAction) favStrikeSet.add(def.strikeAction);
  }
  const pubPos = publicPosition(st.position, side.idx);
  const learnedMult = (a: string) =>
    (learned.has(a) ? 1.65 : 1) *
    (signatureBonusForAction(side.fighter.signatureTechniques, a, pubPos) ? 1.25 : 1) *
    (favStrikeSet.has(a) ? 1.45 : 1) *
    (side.lastStrikeThrown === a ? 0.52 : 1);
  const styleKey = deriveFighterProfile(side.fighter).primary.key;
  const moveBias = side.movementStyle ? MOVEMENT_STYLE_META[side.movementStyle].aiBias : null;
  const boxerBias = styleKey === 'boxer' ? 1.1 : 1;
  const kickBias = (styleKey === 'kickboxer' ? 1.1 : styleKey === 'muay-thai' ? 1.06 : styleKey === 'boxer' ? 0.86 : 1) * (1 + (moveBias?.kicking ?? 0));
  const muayThaiClinchBias = (styleKey === 'muay-thai' ? 1.15 : 1) * (1 + (moveBias?.clinch ?? 0));
  const isJkd = side.fighter.fightingBackground === 'jkd';
  const isStockton =
    side.fighter.fightingBackground === 'stockton-pressure' ||
    side.movementStyle === 'stockton-pressure-movement';
  const isViking = isVikingBerserkerSide(side);
  const hasStocktonSlap = (side.fighter.signatureTechniques ?? []).includes('sig-stockton-slap');
  const opp = opponentOf(st, side);
  const oppPressuring =
    opp.aggression > 0.68 ||
    opp.movementStyle === 'forward-pressure' ||
    opp.movementStyle === 'stationary-pressure' ||
    opp.movementStyle === 'stockton-pressure-movement' ||
    opp.movementStyle === 'viking-berserker-movement' ||
    opp.plan.pressure > 0.6;
  const jkdComboBias = isJkd ? 2.1 : 0;
  const stocktonComboBias = isStockton ? 2.15 : 0;

  const isOutside =
    side.movementStyle === 'mobile-outfighter' ||
    side.movementStyle === 'lateral-mover' ||
    side.movementStyle === 'angle-fighter' ||
    side.plan.distance > 0.65;
  const isPressure =
    side.movementStyle === 'forward-pressure' ||
    side.movementStyle === 'stationary-pressure' ||
    side.movementStyle === 'stockton-pressure-movement' ||
    side.movementStyle === 'viking-berserker-movement' ||
    side.plan.pressure > 0.65;
  const buildBias = buildAiBias(side.fighter.build);
  const comboBoost = 1 + (buildBias.combo ?? 0);
  const speedIqBonus = (side.sub ? clamp((side.sub.speed + side.sub.accuracy + side.sub.fightIq) / 210, 0.75, 1.35) : 1) * comboBoost;
  const powerBias = side.sub ? clamp(side.sub.power / 72, 0.75, 1.35) : 1;

  if (range === 'long') {
    for (const p of PUNCHES_LONG) {
      const base = p === 'jab' ? 1.45 : p === 'jab-cross' ? 0.42 * speedIqBonus * (isOutside ? 1.2 : 1) : p === 'body-jab-head-cross' ? 0.18 : 0.56;
      opts.push({ item: p, weight: base * learnedMult(p) });
    }
    opts.push({ item: 'double-jab-cross', weight: 0.2 * (isOutside ? 1.35 : 0.9) * speedIqBonus * learnedMult('double-jab-cross') });
    opts.push({ item: 'jab-slip-counter-cross', weight: 0.08 * boxerBias * speedIqBonus * learnedMult('jab-slip-counter-cross') });
    opts.push({ item: 'double-jab-lead-hook-cross', weight: 0.06 * boxerBias * speedIqBonus * learnedMult('double-jab-lead-hook-cross') });
    opts.push({ item: 'jab-body-kick', weight: 0.11 * kickBias * learnedMult('jab-body-kick') });
    opts.push({ item: 'teep-cross-low-kick', weight: 0.09 * kickBias * learnedMult('teep-cross-low-kick') });
    opts.push({ item: 'teep-rear-roundhouse', weight: 0.09 * kickBias * learnedMult('teep-rear-roundhouse') });
    if (isJkd || favStrikeSet.size > 0) {
      const jb = isJkd ? jkdComboBias : 0.25;
      opts.push({ item: 'straight-lead-cross-side-kick', weight: 0.1 * jb * speedIqBonus * learnedMult('straight-lead-cross-side-kick') });
      opts.push({ item: 'stop-kick-intercepting-cross', weight: 0.1 * jb * (oppPressuring ? 1.65 : 0.8) * learnedMult('stop-kick-intercepting-cross') });
      opts.push({ item: 'straight-lead-leading-side-kick', weight: 0.11 * jb * speedIqBonus * learnedMult('straight-lead-leading-side-kick') });
      opts.push({ item: 'jeet-tek-lead-cross', weight: 0.09 * jb * (oppPressuring ? 1.55 : 0.85) * learnedMult('jeet-tek-lead-cross') });
      opts.push({ item: 'leading-side-kick-cross', weight: 0.1 * jb * speedIqBonus * learnedMult('leading-side-kick-cross') });
    }
    opts.push(...kickOptions(side, st).map((k) => ({ item: k.item, weight: k.weight * 1.35 * kickBias })));
  } else if (range === 'kick') {
    for (const p of PUNCHES_LONG) {
      const base = p === 'jab' ? 1.15 : p === 'jab-cross' ? 0.48 * speedIqBonus : p === 'body-jab-head-cross' ? 0.18 : 0.72;
      opts.push({ item: p, weight: base * learnedMult(p) });
    }
    opts.push({ item: 'hook', weight: 0.22 });
    opts.push({ item: 'jab-low-kick', weight: 0.14 * learnedMult('jab-low-kick') });
    opts.push({ item: 'jab-cross-low-kick', weight: 0.12 * kickBias * learnedMult('jab-cross-low-kick') });
    opts.push({ item: 'jab-cross-high-kick', weight: 0.06 * kickBias * speedIqBonus * learnedMult('jab-cross-high-kick') });
    opts.push({ item: 'leg-kick-cross', weight: 0.1 * learnedMult('leg-kick-cross') });
    opts.push({ item: 'cross-lead-hook-rear-kick', weight: 0.08 * learnedMult('cross-lead-hook-rear-kick') });
    opts.push({ item: 'jab-body-kick', weight: 0.11 * kickBias * learnedMult('jab-body-kick') });
    opts.push({ item: 'teep-cross-low-kick', weight: 0.1 * kickBias * learnedMult('teep-cross-low-kick') });
    opts.push({ item: 'body-hook-head-kick', weight: 0.06 * kickBias * (0.6 + side.plan.bodyAttack) * learnedMult('body-hook-head-kick') });
    opts.push({ item: 'cross-lead-hook-body-kick', weight: 0.09 * kickBias * learnedMult('cross-lead-hook-body-kick') });
    opts.push({ item: 'teep-rear-roundhouse', weight: 0.09 * kickBias * learnedMult('teep-rear-roundhouse') });
    if (isJkd || favStrikeSet.size > 0) {
      const jb = isJkd ? jkdComboBias : 0.25;
      opts.push({ item: 'straight-lead-cross-side-kick', weight: 0.1 * jb * speedIqBonus * learnedMult('straight-lead-cross-side-kick') });
      opts.push({ item: 'stop-kick-intercepting-cross', weight: 0.1 * jb * (oppPressuring ? 1.65 : 0.8) * learnedMult('stop-kick-intercepting-cross') });
      opts.push({ item: 'backfist-lead-low-kick', weight: 0.09 * jb * learnedMult('backfist-lead-low-kick') });
      opts.push({ item: 'straight-lead-leading-side-kick', weight: 0.11 * jb * speedIqBonus * learnedMult('straight-lead-leading-side-kick') });
      opts.push({ item: 'jeet-tek-lead-cross', weight: 0.09 * jb * (oppPressuring ? 1.55 : 0.85) * learnedMult('jeet-tek-lead-cross') });
      opts.push({ item: 'leading-side-kick-cross', weight: 0.1 * jb * speedIqBonus * learnedMult('leading-side-kick-cross') });
      opts.push({ item: 'stop-kick-side-step-hook', weight: 0.09 * jb * (oppPressuring ? 1.6 : 0.8) * learnedMult('stop-kick-side-step-hook') });
      opts.push({ item: 'straight-lead-hook-leading-side-kick', weight: 0.09 * jb * speedIqBonus * learnedMult('straight-lead-hook-leading-side-kick') });
    }
    opts.push(...kickOptions(side, st).map((k) => ({ item: k.item, weight: k.weight * 1.15 * kickBias })));
  } else if (range === 'boxing') {
    const comboBudget = 0.75 + side.plan.pace * 0.6;
    for (const p of PUNCHES_BOXING) {
      let base = 0.8;
      if (p === 'jab') base = 1.2;
      else if (p === 'overhand') base = 0.68 * powerBias;
      else if (p === 'feint-overhand') base = 0.16 * powerBias;
      else if (p === 'combination') base = comboBudget * 0.34;
      else if (p === 'jab-cross') base = comboBudget * 0.3 * speedIqBonus * (isOutside ? 1.25 : 1);
      else if (p === 'double-jab-cross') base = comboBudget * 0.18 * speedIqBonus * (isOutside ? 1.3 : 1);
      else if (p === 'hook-cross' || p === 'lead-hook-rear-straight') base = comboBudget * 0.16 * powerBias * (isPressure ? 1.25 : 1);
      else if (p === 'body-hook-head-hook') base = comboBudget * 0.14 * (isPressure ? 1.3 : 0.9) * (0.7 + side.plan.bodyAttack);
      else if (p === 'jab-cross-uppercut') base = comboBudget * 0.14 * (isPressure ? 1.2 : 1);
      else if (p === 'jab-cross-low-kick') base = comboBudget * 0.14 * kickBias;
      else if (p === 'jab-cross-high-kick') base = comboBudget * 0.07 * kickBias * speedIqBonus;
      else if (
        p === 'jab-cross-hook' ||
        p === 'jab-low-kick' ||
        p === 'cross-lead-hook-rear-kick' ||
        p === 'jab-body-shot-head-hook' ||
        p === 'body-jab-head-cross' ||
        p === 'leg-kick-cross'
      ) {
        base = comboBudget * 0.14;
      }
      opts.push({
        item: p,
        weight:
          base *
          (p === 'body-punch' ? 0.6 + side.plan.bodyAttack : 1) *
          (p === 'jab' || p === 'cross' || p === 'hook' || p === 'body-punch' || p === 'jab-cross' || p === 'jab-cross-hook' || p === 'double-jab-cross'
            ? boxerBias
            : 1) *
          learnedMult(p),
      });
    }
    opts.push({ item: 'jab-cross-body-hook', weight: comboBudget * 0.13 * boxerBias * (0.75 + side.plan.bodyAttack) * learnedMult('jab-cross-body-hook') });
    opts.push({ item: 'double-jab-rear-uppercut', weight: comboBudget * 0.12 * boxerBias * speedIqBonus * learnedMult('double-jab-rear-uppercut') });
    opts.push({ item: 'lead-hook-cross-lead-hook', weight: comboBudget * 0.12 * boxerBias * powerBias * learnedMult('lead-hook-cross-lead-hook') });
    opts.push({ item: 'jab-slip-counter-cross', weight: comboBudget * 0.12 * boxerBias * (0.6 + side.tendencies.counter) * learnedMult('jab-slip-counter-cross') });
    opts.push({ item: 'lead-uppercut-rear-hook-cross', weight: comboBudget * 0.09 * boxerBias * (isPressure ? 1.25 : 0.9) * learnedMult('lead-uppercut-rear-hook-cross') });
    opts.push({ item: 'double-jab-lead-hook-cross', weight: comboBudget * 0.11 * boxerBias * speedIqBonus * learnedMult('double-jab-lead-hook-cross') });
    opts.push({ item: 'body-hook-head-kick', weight: comboBudget * 0.07 * kickBias * (0.6 + side.plan.bodyAttack) * learnedMult('body-hook-head-kick') });
    opts.push({ item: 'jab-rear-knee', weight: comboBudget * 0.09 * muayThaiClinchBias * kickBias * learnedMult('jab-rear-knee') });
    opts.push({ item: 'cross-lead-hook-body-kick', weight: comboBudget * 0.09 * kickBias * learnedMult('cross-lead-hook-body-kick') });
    opts.push({ item: 'lead-hook-uppercut-low-kick', weight: comboBudget * 0.09 * kickBias * learnedMult('lead-hook-uppercut-low-kick') });
    if (isJkd || favStrikeSet.size > 0) {
      const jb = isJkd ? jkdComboBias : 0.25;
      opts.push({ item: 'hand-trap-lead-hook', weight: comboBudget * 0.11 * jb * speedIqBonus * learnedMult('hand-trap-lead-hook') });
      opts.push({ item: 'backfist-lead-low-kick', weight: comboBudget * 0.09 * jb * learnedMult('backfist-lead-low-kick') });
      opts.push({ item: 'side-step-counter-hook-cross', weight: comboBudget * 0.1 * jb * (0.65 + side.tendencies.counter) * learnedMult('side-step-counter-hook-cross') });
      opts.push({ item: 'straight-lead-hook-leading-side-kick', weight: comboBudget * 0.09 * jb * speedIqBonus * learnedMult('straight-lead-hook-leading-side-kick') });
      opts.push({ item: 'stop-kick-side-step-hook', weight: comboBudget * 0.08 * jb * (oppPressuring ? 1.55 : 0.8) * learnedMult('stop-kick-side-step-hook') });
    }
    if (isStockton || favStrikeSet.size > 0 || hasStocktonSlap) {
      const roundEsc =
        isStockton && (st.round === 3 || st.round === 5) && side.base.cardio >= 70 && side.stamina >= 32
          ? 1.28
          : isStockton && st.round >= 4 && side.base.cardio >= 68 && side.stamina >= 30
            ? 1.18
            : isStockton && side.stamina < 28
              ? 0.72
              : isStockton
                ? 1 + Math.min(2, st.round - 1) * 0.06
                : 1;
      const flurryReady = opp.stunSecondsRemaining > 0 || opp.stamina < 48 || opp.damage.body >= 26 || Boolean(st.position.nearFence);
      const longStamGate = side.stamina >= 44 ? 1.0 : side.stamina >= 30 ? 0.68 : 0.25;
      const antiRepeat = (id: StrikeAction) => (side.lastStrikeThrown === id ? 0.22 : 1);
      const bodyCue = (opp.headGuardHits ?? 0) >= 2 ? 1.38 : 1;
      const sb = (isStockton ? stocktonComboBias : 0.25) * roundEsc;
      opts.push({ item: 'jab-cross-jab-cross', weight: comboBudget * 0.14 * sb * speedIqBonus * antiRepeat('jab-cross-jab-cross') * learnedMult('jab-cross-jab-cross') });
      opts.push({ item: 'double-jab-cross-hook', weight: comboBudget * 0.12 * sb * speedIqBonus * antiRepeat('double-jab-cross-hook') * learnedMult('double-jab-cross-hook') });
      opts.push({ item: 'jab-body-cross-head-hook', weight: comboBudget * 0.13 * sb * (0.8 + side.plan.bodyAttack) * bodyCue * antiRepeat('jab-body-cross-head-hook') * learnedMult('jab-body-cross-head-hook') });
      opts.push({ item: 'body-hook-head-hook-cross', weight: comboBudget * 0.11 * sb * (0.85 + side.plan.bodyAttack) * bodyCue * antiRepeat('body-hook-head-hook-cross') * learnedMult('body-hook-head-hook-cross') });
      opts.push({ item: 'jab-cross-body-hook-head-hook', weight: comboBudget * 0.12 * sb * (0.85 + side.plan.bodyAttack) * bodyCue * antiRepeat('jab-cross-body-hook-head-hook') * learnedMult('jab-cross-body-hook-head-hook') });
      opts.push({ item: 'jab-cross-body-hook-cross-hook', weight: comboBudget * 0.11 * sb * longStamGate * bodyCue * (flurryReady ? 1.55 : 0.95) * antiRepeat('jab-cross-body-hook-cross-hook') * learnedMult('jab-cross-body-hook-cross-hook') });
      opts.push({ item: 'double-jab-cross-lead-hook-body-head', weight: comboBudget * 0.095 * sb * longStamGate * bodyCue * (flurryReady ? 1.7 : 0.9) * antiRepeat('double-jab-cross-lead-hook-body-head') * learnedMult('double-jab-cross-lead-hook-body-head') });
      opts.push({ item: 'stockton-seven-punch-flurry', weight: comboBudget * 0.08 * sb * longStamGate * (flurryReady ? 2.05 : 0.72) * antiRepeat('stockton-seven-punch-flurry') * learnedMult('stockton-seven-punch-flurry') });
      opts.push({ item: 'stockton-eight-punch-mix', weight: comboBudget * 0.075 * sb * longStamGate * bodyCue * (flurryReady ? 1.95 : 0.65) * antiRepeat('stockton-eight-punch-mix') * learnedMult('stockton-eight-punch-mix') });
      // Situational Stockton Slap: flavorful and real, strongly penalized if just thrown so it is never spammed.
      const slapWeight = (hasStocktonSlap ? 0.13 : 0.07) * (isStockton ? 1.5 : 0.7) * (side.lastStrikeThrown === 'stockton-slap' ? 0.14 : 1);
      opts.push({ item: 'stockton-slap', weight: slapWeight });
    }
    opts.push(...kickOptions(side, st).map((k) => ({ item: k.item, weight: k.weight * 0.55 * kickBias })));
    opts.push({ item: 'knee', weight: 0.18 * side.tendencies.clinch * muayThaiClinchBias });
  } else {
    const pocketComboBudget = 0.9 + side.plan.pace * 0.7;
    for (const p of PUNCHES_POCKET) {
      let base = 0.95;
      if (p === 'combination') base = pocketComboBudget * 0.32;
      else if (p === 'body-hook-head-hook' || p === 'hook-cross') base = pocketComboBudget * 0.24 * (isPressure ? 1.3 : 1);
      else if (
        p === 'jab-cross-hook' ||
        p === 'jab-body-shot-head-hook' ||
        p === 'jab-cross-uppercut' ||
        p === 'lead-hook-rear-straight' ||
        p === 'uppercut-hook'
      ) {
        base = pocketComboBudget * 0.22;
      }
      opts.push({
        item: p,
        weight:
          base *
          (p === 'body-punch' ? 0.7 + side.plan.bodyAttack : 1) *
          pocketBias *
          learnedMult(p),
      });
    }
    opts.push({ item: 'jab-cross-body-hook', weight: pocketComboBudget * 0.18 * boxerBias * pocketBias * learnedMult('jab-cross-body-hook') });
    opts.push({ item: 'lead-hook-cross-lead-hook', weight: pocketComboBudget * 0.18 * boxerBias * pocketBias * learnedMult('lead-hook-cross-lead-hook') });
    opts.push({ item: 'lead-uppercut-rear-hook-cross', weight: pocketComboBudget * 0.2 * boxerBias * pocketBias * learnedMult('lead-uppercut-rear-hook-cross') });
    opts.push({ item: 'jab-rear-knee', weight: pocketComboBudget * 0.16 * muayThaiClinchBias * learnedMult('jab-rear-knee') });
    opts.push({ item: 'lead-hook-uppercut-low-kick', weight: pocketComboBudget * 0.13 * kickBias * learnedMult('lead-hook-uppercut-low-kick') });
    if (isJkd || favStrikeSet.size > 0) {
      const jb = isJkd ? jkdComboBias : 0.22;
      opts.push({ item: 'hand-trap-lead-hook', weight: pocketComboBudget * 0.16 * jb * learnedMult('hand-trap-lead-hook') });
      opts.push({ item: 'side-step-counter-hook-cross', weight: pocketComboBudget * 0.14 * jb * learnedMult('side-step-counter-hook-cross') });
    }
    if (isStockton || favStrikeSet.size > 0 || hasStocktonSlap) {
      const roundEsc =
        isStockton && (st.round === 3 || st.round === 5) && side.base.cardio >= 70 && side.stamina >= 32
          ? 1.32
          : isStockton && st.round >= 4 && side.base.cardio >= 68 && side.stamina >= 30
            ? 1.2
            : isStockton && side.stamina < 28
              ? 0.72
              : isStockton
                ? 1 + Math.min(2, st.round - 1) * 0.06
                : 1;
      const flurryReady = opp.stunSecondsRemaining > 0 || opp.stamina < 48 || opp.damage.body >= 26 || Boolean(st.position.nearFence);
      const longStamGate = side.stamina >= 44 ? 1.0 : side.stamina >= 30 ? 0.68 : 0.25;
      const fenceShortBoost = st.position.nearFence ? 1.3 : 1;
      const antiRepeat = (id: StrikeAction) => (side.lastStrikeThrown === id ? 0.22 : 1);
      const bodyCue = (opp.headGuardHits ?? 0) >= 2 ? 1.42 : 1;
      const sb = (isStockton ? stocktonComboBias : 0.25) * roundEsc;
      opts.push({ item: 'jab-cross-jab-cross', weight: pocketComboBudget * 0.16 * sb * antiRepeat('jab-cross-jab-cross') * learnedMult('jab-cross-jab-cross') });
      opts.push({ item: 'double-jab-cross-hook', weight: pocketComboBudget * 0.13 * sb * antiRepeat('double-jab-cross-hook') * learnedMult('double-jab-cross-hook') });
      opts.push({ item: 'jab-body-cross-head-hook', weight: pocketComboBudget * 0.15 * sb * fenceShortBoost * bodyCue * antiRepeat('jab-body-cross-head-hook') * learnedMult('jab-body-cross-head-hook') });
      opts.push({ item: 'body-hook-head-hook-cross', weight: pocketComboBudget * 0.15 * sb * fenceShortBoost * bodyCue * antiRepeat('body-hook-head-hook-cross') * learnedMult('body-hook-head-hook-cross') });
      opts.push({ item: 'jab-cross-body-hook-head-hook', weight: pocketComboBudget * 0.14 * sb * fenceShortBoost * bodyCue * antiRepeat('jab-cross-body-hook-head-hook') * learnedMult('jab-cross-body-hook-head-hook') });
      opts.push({ item: 'jab-cross-body-hook-cross-hook', weight: pocketComboBudget * 0.13 * sb * longStamGate * bodyCue * (flurryReady ? 1.6 : 0.95) * antiRepeat('jab-cross-body-hook-cross-hook') * learnedMult('jab-cross-body-hook-cross-hook') });
      opts.push({ item: 'double-jab-cross-lead-hook-body-head', weight: pocketComboBudget * 0.115 * sb * longStamGate * bodyCue * (flurryReady ? 1.75 : 0.9) * antiRepeat('double-jab-cross-lead-hook-body-head') * learnedMult('double-jab-cross-lead-hook-body-head') });
      opts.push({ item: 'stockton-seven-punch-flurry', weight: pocketComboBudget * 0.09 * sb * longStamGate * (flurryReady ? 2.1 : 0.72) * antiRepeat('stockton-seven-punch-flurry') * learnedMult('stockton-seven-punch-flurry') });
      opts.push({ item: 'stockton-eight-punch-mix', weight: pocketComboBudget * 0.08 * sb * longStamGate * bodyCue * (flurryReady ? 2.0 : 0.65) * antiRepeat('stockton-eight-punch-mix') * learnedMult('stockton-eight-punch-mix') });
      const slapWeight = (hasStocktonSlap ? 0.15 : 0.08) * (isStockton ? 1.4 : 0.65) * (side.lastStrikeThrown === 'stockton-slap' ? 0.14 : 1);
      opts.push({ item: 'stockton-slap', weight: slapWeight });
    }
    opts.push({ item: 'elbow', weight: 0.34 * side.tendencies.clinch * muayThaiClinchBias });
    opts.push({ item: 'knee', weight: 0.26 * side.tendencies.clinch * muayThaiClinchBias });
    opts.push({ item: 'uppercut', weight: 0.7 * boxerBias });
    opts.push({ item: 'spinning-elbow', weight: 0.05 * side.tendencies.riskTolerance * (side.desperate ? 2 : 1) * muayThaiClinchBias });
  }

  // Viking Berserker striking flavor: emphasizes dangerous left-hand straights/hooks/intercepts
  // while keeping right-hand and other strikes active in rotation.
  if (isViking) {
    const southpaw = side.fighter.stance === 'southpaw';
    const leftHandBoost = (a: StrikeAction): number => {
      if (southpaw) {
        if (a === 'cross' || a === 'overhand' || a === 'hook-cross' || a === 'jab-cross' || a === 'jab-cross-hook' || a === 'body-jab-head-cross' || a === 'jab-slip-counter-cross') {
          return oppPressuring ? 1.55 : 1.38;
        }
        if (a === 'hook' || a === 'body-hook-head-hook') return 1.2;
      } else {
        if (a === 'hook' || a === 'lead-hook-rear-straight' || a === 'body-hook-head-hook' || a === 'jab-cross-hook' || a === 'hook-cross' || a === 'body-punch') {
          return oppPressuring ? 1.52 : 1.34;
        }
        if (a === 'jab' || a === 'cross' || a === 'overhand') return 1.16;
      }
      return 1;
    };
    for (const o of opts) {
      o.weight *= leftHandBoost(o.item);
    }
  }

  // A fighter who wants a finish loads up. A cautious one picks safer shots.
  // Frustrated opponents occasionally swing harder with less caution, creating counter openings.
  const frustrationCommit = (side.frustration ?? 0) >= 25 ? clamp(((side.frustration ?? 0) - 20) * 0.004, 0, 0.22) : 0;
  const commit = clamp(
    side.plan.finishSeeking * 0.6 + side.aggression * 0.4 + frustrationCommit + (side.desperate ? 0.3 : 0) - side.plan.caution * 0.25,
    0.05,
    1
  );
  const name = pickWeighted(rng, opts);

  let target: 'head' | 'body' | 'leg' = 'head';
  if (name === 'low-kick' || name === 'calf-kick' || name === 'jeet-tek') target = 'leg';
  else if (
    name === 'jab-low-kick' ||
    name === 'jab-cross-low-kick' ||
    name === 'leg-kick-cross' ||
    name === 'teep-cross-low-kick' ||
    name === 'backfist-lead-low-kick' ||
    name === 'lead-hook-uppercut-low-kick'
  ) target = rng.chance(0.55) ? 'leg' : 'head';
  else if (
    name === 'body-kick' ||
    name === 'body-punch' ||
    name === 'leading-side-kick' ||
    name === 'jab-body-kick' ||
    name === 'cross-lead-hook-body-kick' ||
    name === 'jab-rear-knee' ||
    name === 'straight-lead-leading-side-kick' ||
    name === 'straight-lead-hook-leading-side-kick'
  ) target = 'body';
  else if (
    name === 'jab-body-shot-head-hook' ||
    name === 'body-jab-head-cross' ||
    name === 'body-hook-head-hook' ||
    name === 'jab-cross-body-hook' ||
    name === 'jab-body-cross-head-hook' ||
    name === 'body-hook-head-hook-cross' ||
    name === 'jab-cross-body-hook-head-hook' ||
    name === 'jab-cross-body-hook-cross-hook' ||
    name === 'double-jab-cross-lead-hook-body-head' ||
    name === 'stockton-seven-punch-flurry' ||
    name === 'stockton-eight-punch-mix' ||
    name === 'body-hook-head-kick' ||
    name === 'straight-lead-cross-side-kick' ||
    name === 'leading-side-kick-cross'
  ) target = rng.chance((opp.headGuardHits ?? 0) >= 2 ? 0.68 : 0.55) ? 'body' : 'head';
  else if (name === 'front-kick' || name === 'teep-rear-roundhouse') target = rng.chance(0.55) ? 'body' : 'head';
  else if (rng.chance(clamp(side.plan.bodyAttack * 0.3 + ((opp.headGuardHits ?? 0) >= 2 && isStocktonSide(side) ? 0.16 : 0), 0.03, 0.45))) target = 'body';

  const power =
    name === 'jab' || name === 'jeet-tek' || name === 'stockton-slap'
      ? clamp(commit * 0.55, 0.1, 0.65)
      : name === 'leading-side-kick' ||
          name === 'body-hook-head-kick' ||
          name === 'spinning-kick' ||
          name === 'spinning-elbow' ||
          name === 'head-kick' ||
          name === 'jab-cross-high-kick' ||
          name === 'overhand' ||
          name === 'feint-overhand'
        ? clamp(0.58 + commit * 0.4, 0.4, 1)
        : name === 'combination' ||
            name === 'jab-cross' ||
            name === 'double-jab-cross' ||
            name === 'jab-cross-hook' ||
            name === 'jab-low-kick' ||
            name === 'jab-cross-low-kick' ||
            name === 'cross-lead-hook-rear-kick' ||
            name === 'jab-body-shot-head-hook' ||
            name === 'hook-cross' ||
            name === 'body-hook-head-hook' ||
            name === 'jab-cross-uppercut' ||
            name === 'lead-hook-rear-straight' ||
            name === 'uppercut-hook' ||
            name === 'body-jab-head-cross' ||
            name === 'leg-kick-cross' ||
            name === 'jab-cross-body-hook' ||
            name === 'double-jab-rear-uppercut' ||
            name === 'lead-hook-cross-lead-hook' ||
            name === 'jab-slip-counter-cross' ||
            name === 'lead-uppercut-rear-hook-cross' ||
            name === 'double-jab-lead-hook-cross' ||
            name === 'jab-body-kick' ||
            name === 'teep-cross-low-kick' ||
            name === 'jab-rear-knee' ||
            name === 'cross-lead-hook-body-kick' ||
            name === 'teep-rear-roundhouse' ||
            name === 'lead-hook-uppercut-low-kick' ||
            name === 'straight-lead-cross-side-kick' ||
            name === 'stop-kick-intercepting-cross' ||
            name === 'hand-trap-lead-hook' ||
            name === 'backfist-lead-low-kick' ||
            name === 'side-step-counter-hook-cross' ||
            name === 'straight-lead-leading-side-kick' ||
            name === 'jeet-tek-lead-cross' ||
            name === 'leading-side-kick-cross' ||
            name === 'stop-kick-side-step-hook' ||
            name === 'straight-lead-hook-leading-side-kick' ||
            name === 'jab-cross-jab-cross' ||
            name === 'double-jab-cross-hook' ||
            name === 'jab-body-cross-head-hook' ||
            name === 'body-hook-head-hook-cross' ||
            name === 'jab-cross-body-hook-head-hook' ||
            name === 'jab-cross-body-hook-cross-hook' ||
            name === 'double-jab-cross-lead-hook-body-head' ||
            name === 'stockton-seven-punch-flurry' ||
            name === 'stockton-eight-punch-mix'
          ? clamp(commit * 0.78, 0.15, 0.88)
          : clamp(commit, 0.08, 1);

  return { action: { kind: 'strike', name }, target, power };
}

function takedownOptions(st: FightState, side: SideState): Weighted<WrestlingAction>[] {
  const fromClinch = st.position.zone === 'clinch';
  const fence = st.position.clinchKind === 'fence';
  const opp = opponentOf(st, side);
  const wrestlingSkill = Math.max(0.25, side.base.wrestling / 100);
  const grapplingSkill = Math.max(0.25, side.base.grappling / 100);
  const subSkill = side.base.submissions / 100;
  const primaryStyle = side.styleKey ?? deriveFighterProfile(side.fighter).primary.key;
  const isBjj = primaryStyle === 'bjj-finisher' || (side.base.submissions >= 72 && side.base.submissions >= side.base.wrestling - 4);
  const isWrestler = primaryStyle === 'elite-wrestler' || (side.base.wrestling >= 74 && side.base.wrestling >= side.base.submissions - 2);
  const legDamage = totalLegDamage(side.damage);
  const shotPenalty = clamp(1 - legDamage / 50, 0.3, 1);
  const blocked = side.injuryEffects.some((i) => i.blocksTakedowns) ? 0.3 : 1;
  const pubPos = publicPosition(st.position, side.idx);
  const iqFactor = side.sub ? clamp(side.sub.fightIq / 75, 0.7, 1.25) : 1;
  const favCombos = new Set(side.fighter.favoriteCombos ?? []);
  const tdMult = (td: WrestlingAction) => {
    let m = 1;
    if (signatureBonusForAction(side.fighter.signatureTechniques, td, pubPos)) m *= 1.28;
    if (td === 'double-leg' && (favCombos.has('mma-jab-cross-double-leg') || favCombos.has('mma-leg-kick-jab-double-leg') || favCombos.has('bjj-double-leg-half-side') || favCombos.has('stockton-body-punches-takedown'))) m *= 1.22;
    if (td === 'single-leg' && (favCombos.has('mma-jab-level-change-single') || favCombos.has('bjj-single-leg-top-pass') || favCombos.has('stockton-body-punches-takedown'))) m *= 1.22;
    if (td === 'body-lock' && (favCombos.has('mma-cross-lead-hook-body-lock') || favCombos.has('stockton-long-boxing-clinch'))) m *= 1.22;
    if (td === 'guard-pull' && favCombos.has('bjj-guard-pull-triangle-armbar')) m *= 1.3;
    if (side.lastFailedTd === td && (side.failedTdCount ?? 0) >= 2) m *= 0.35;
    else if (side.lastFailedTd === td && (side.failedTdCount ?? 0) === 1) m *= 0.65;
    return m;
  };
  // Guard pulls are only considered by genuine BJJ specialists who want the mat and have a submission edge
  // (especially when out-wrestled or struggling to land shots, never blindly when way ahead).
  // Stockton Pressure fighters keep BJJ as a secondary weapon rather than pulling guard freely.
  const guardPullEligible =
    !isStocktonSide(side) &&
    isBjj &&
    side.wantsGround &&
    !side.protectingLead &&
    side.base.submissions >= 68 &&
    side.stamina > 24;
  const outWrestledBonus = opp.base.wrestling >= side.base.wrestling + 8 ? 1.45 : 1;
  const guardPullWeight = guardPullEligible
    ? 0.28 * subSkill * iqFactor * outWrestledBonus * (side.styleEdge > 4 ? 1.2 : 0.8) * tdMult('guard-pull')
    : 0;

  if (fromClinch) {
    const opts: Weighted<WrestlingAction>[] = [
      { item: 'body-lock', weight: (0.95 + (isWrestler ? 0.2 : 0)) * (wrestlingSkill * 0.65 + grapplingSkill * 0.35) * blocked * tdMult('body-lock') },
      { item: 'outside-trip', weight: (0.78 + (isBjj ? 0.22 : 0)) * (wrestlingSkill * 0.45 + grapplingSkill * 0.55) * blocked * tdMult('outside-trip') },
      { item: 'inside-trip', weight: (0.62 + (isBjj ? 0.16 : 0)) * (wrestlingSkill * 0.5 + grapplingSkill * 0.5) * blocked * tdMult('inside-trip') },
      { item: 'foot-sweep', weight: 0.42 * grapplingSkill * blocked * tdMult('foot-sweep') },
      { item: 'hip-throw', weight: 0.38 * grapplingSkill * Math.max(0.4, side.tendencies.riskTolerance) * blocked * tdMult('hip-throw') },
      { item: 'fence-takedown', weight: (fence ? 1.85 : 0.4) * wrestlingSkill * blocked * tdMult('fence-takedown') },
    ];
    if (guardPullWeight > 0) opts.push({ item: 'guard-pull', weight: guardPullWeight * 1.15 });
    return opts;
  }

  const closeStanding = st.position.range === 'pocket' || st.position.range === 'boxing';
  const opts: Weighted<WrestlingAction>[] = [
    { item: 'double-leg', weight: (1.08 + (isWrestler ? 0.25 : 0)) * wrestlingSkill * shotPenalty * blocked * tdMult('double-leg') },
    { item: 'single-leg', weight: (1.0 + (isBjj ? 0.18 : 0)) * (wrestlingSkill * 0.78 + grapplingSkill * 0.22) * shotPenalty * blocked * tdMult('single-leg') },
    { item: 'reactive-takedown', weight: 0.48 * side.tendencies.counter * wrestlingSkill * blocked * tdMult('reactive-takedown') },
    { item: 'catch-kick-takedown', weight: 0.28 * side.tendencies.counter * wrestlingSkill * blocked * tdMult('catch-kick-takedown') },
    { item: 'body-lock', weight: (closeStanding ? 0.62 : 0.38) * (wrestlingSkill * 0.55 + grapplingSkill * 0.45) * blocked * tdMult('body-lock') },
  ];
  if (closeStanding && (isWrestler || isBjj || side.base.grappling >= 72)) {
    opts.push({ item: 'outside-trip', weight: 0.36 * grapplingSkill * blocked * tdMult('outside-trip') });
    opts.push({ item: 'inside-trip', weight: 0.28 * grapplingSkill * blocked * tdMult('inside-trip') });
    if (side.tendencies.riskTolerance > 0.45) {
      opts.push({ item: 'hip-throw', weight: 0.2 * grapplingSkill * side.tendencies.riskTolerance * blocked * tdMult('hip-throw') });
    }
  }
  if (guardPullWeight > 0 && closeStanding) {
    opts.push({ item: 'guard-pull', weight: guardPullWeight });
  }
  return opts;
}

function chooseStandingAction(st: FightState, side: SideState, rng: Rng): Decision {
  const pos = st.position;
  const opp = opponentOf(st, side);
  const hurt = side.stunSecondsRemaining > 0;

  // A stunned fighter is mostly trying to survive.
  if (hurt) {
    const opts: Weighted<Decision>[] = [
      { item: { action: { kind: 'movement', name: 'retreat' }, power: 0, rangeIntent: 1 }, weight: 1.6 },
      { item: { action: { kind: 'defense', name: 'shell' }, power: 0 }, weight: 1.2 },
      { item: { action: { kind: 'movement', name: 'recover' }, power: 0 }, weight: 1.0 },
      { item: { action: { kind: 'wrestle', name: 'body-lock' }, power: 0.5 }, weight: 0.9 * side.base.wrestling / 100 },
      { item: chooseStandingStrike(st, side, rng), weight: 0.5 },
    ];
    return pickWeighted(rng, opts);
  }

  const wantsCloser = !side.wantsDistance && (pos.range === 'long' || pos.range === 'kick');
  const wantsFurther = side.wantsDistance && (pos.range === 'pocket' || pos.range === 'boxing');

  // The size of the grappling edge decides how hard a fighter chases the takedown, not only
  // whether they want it at all. One who does not want the mat still shoots now and then, and
  // less again when the mat favours the opponent: a striker does not shoot on a better grappler.
  const isStockton = isStocktonSide(side);
  const isViking = isVikingBerserkerSide(side);
  const isVikingMove = isVikingBerserkerMovement(side);
  const explicitGrapplingPlan =
    side.gamePlan.includes('takedown-pressure') ||
    side.gamePlan.includes('fence-wrestling') ||
    side.gamePlan.includes('top-control') ||
    side.gamePlan.includes('submission-hunting');
  const styleKey = side.styleKey ?? deriveFighterProfile(side.fighter).primary.key;
  const isBjjSpecialist =
    !isStockton &&
    !isViking &&
    (styleKey === 'bjj-finisher' || (side.base.submissions >= 72 && side.base.submissions >= side.base.striking - 6));
  const isWrestlerSpecialist =
    !isStockton &&
    !isViking &&
    (styleKey === 'elite-wrestler' || (side.base.wrestling >= 72 && side.base.wrestling >= side.base.striking - 6));
  const grapplingSpecialistBoost =
    isWrestlerSpecialist
      ? 1.32
      : isBjjSpecialist
        ? 1.3
        : !isStockton && !isViking && side.base.grappling >= 74
          ? 1.18
          : 1;
  // Strong TDD strikers discourage blind low-percentage shoots, scaled by fight IQ.
  const smartTddCheck =
    opp.base.wrestling >= 78 && side.base.wrestling < opp.base.wrestling - 8 && !isBjjSpecialist
      ? clamp(1 - ((side.sub?.fightIq ?? 60) / 100) * (isStockton ? 0.42 : isViking ? 0.36 : 0.28), isStockton ? 0.52 : isViking ? 0.58 : 0.72, 0.92)
      : 1;
  const bjjFloor = isBjjSpecialist ? 0.14 : 0;
  const bBiasStanding = buildAiBias(side.fighter.build);
  const stocktonTdOpening =
    opp.stunSecondsRemaining > 0 ||
    opp.damage.balance >= 12 ||
    opp.stamina < 38 ||
    (opp.oppMissedStrikes ?? 0) >= 4 ||
    side.styleEdge >= 12;
  let takedownDesire =
    side.wantsGround && pos.range !== 'long'
      ? (Math.max(side.plan.takedown + (bBiasStanding.takedown ?? 0), 0.38 + bjjFloor) + clamp(side.styleEdge / C.ai.styleEdgeScale, 0, 0.6)) *
        (1.24 + (side.desperate ? 0.38 : 0)) *
        grapplingSpecialistBoost *
        smartTddCheck *
        clamp(side.stamina / 55, 0.28, 1.2)
      : (side.plan.takedown + Math.max(0, (bBiasStanding.takedown ?? 0) * 0.5)) *
        0.22 *
        clamp(1 + side.styleEdge / C.ai.styleEdgeScale, C.ai.unwantedTakedownShare, 1);

  if (isStockton) {
    // Target ~10% opportunistic takedowns: stay low during clean boxing exchanges, rise on real openings.
    const tdBase = explicitGrapplingPlan ? 0.78 : stocktonTdOpening ? 0.62 : 0.26;
    const edgeFactor = clamp(1 + side.styleEdge / 42, 0.55, 1.55);
    const openingBoost =
      (opp.stunSecondsRemaining > 0 ? 1.55 : 1) *
      (opp.damage.balance >= 12 ? 1.3 : 1) *
      (opp.stamina < 38 ? 1.25 : 1);
    const oppWrestlerDeter = opp.base.wrestling >= side.base.wrestling + 10 && opp.stunSecondsRemaining <= 0 ? 0.62 : 1;
    takedownDesire = clamp(
      tdBase *
        Math.max(side.plan.takedown, 0.35) *
        edgeFactor *
        openingBoost *
        oppWrestlerDeter *
        smartTddCheck *
        clamp(side.stamina / 55, 0.35, 1.1),
      0.04,
      side.wantsGround ? 0.95 : 0.58
    );
  } else if (isViking) {
    // Target ~10% situational takedowns: evaluate opponent TDD, distance, stamina, and real openings.
    const vikingTdOpening =
      opp.stunSecondsRemaining > 0 ||
      opp.damage.balance >= 12 ||
      opp.stamina < 40 ||
      Boolean(pos.nearFence) ||
      side.styleEdge >= 10;
    const rangeGate = pos.range === 'boxing' || pos.range === 'pocket' ? 1.0 : 0.42;
    const tdBase = explicitGrapplingPlan ? 0.72 : vikingTdOpening ? 0.56 : 0.24;
    const edgeFactor = clamp(1 + side.styleEdge / 40, 0.5, 1.5);
    const openingBoost =
      (opp.stunSecondsRemaining > 0 ? 1.48 : 1) *
      (opp.damage.balance >= 12 ? 1.28 : 1) *
      (pos.nearFence ? 1.18 : 1) *
      (opp.stamina < 40 ? 1.2 : 1);
    const oppWrestlerDeter = opp.base.wrestling >= side.base.wrestling + 10 && opp.stunSecondsRemaining <= 0 ? 0.65 : 1;
    takedownDesire = clamp(
      tdBase *
        rangeGate *
        Math.max(side.plan.takedown, 0.32) *
        edgeFactor *
        openingBoost *
        oppWrestlerDeter *
        smartTddCheck *
        clamp(side.stamina / 55, 0.3, 1.15),
      0.04,
      side.wantsGround ? 0.9 : 0.56
    );
  }

  const stocktonFenceClinch =
    isStockton && pos.range === 'pocket' && (pos.nearFence || (opp.cagePinnedSeconds ?? 0) > 0) ? 1.52 : isStockton && pos.range === 'boxing' ? 0.85 : 1;
  const vikingClinchMult =
    isViking && pos.range === 'pocket' ? 1.38 : isViking && pos.range === 'boxing' ? 1.12 : 1;
  const clinchDesire =
    (side.plan.clinch + (bBiasStanding.clinch ?? 0)) *
    (pos.range === 'pocket' || pos.range === 'boxing' ? 1.25 : 0.4) *
    (side.wantsGround ? 1.26 : 1) *
    stocktonFenceClinch *
    vikingClinchMult;

  // A fighter who wants the fight on the mat walks the opponent down to shooting range, harder
  // the better the ground is for him. Closing only as often as his habits said left a wrestler
  // at the end of a better striker's jab for a third of the fight, where no takedown exists.
  const groundPull = side.wantsGround ? clamp(side.styleEdge / C.ai.styleEdgeScale, 0, 1) : 0;
  const stocktonStrikeBoost = isStockton ? (pos.range === 'boxing' || pos.range === 'pocket' ? 1.18 : 1.04) : 1;
  const vikingStrikeBoost = isViking ? (pos.range === 'boxing' || pos.range === 'pocket' ? 1.14 : 1.02) : 1;

  const opts: Weighted<Decision>[] = [
    {
      item: chooseStandingStrike(st, side, rng),
      weight:
        C.ai.strikeChoiceWeight *
        (0.55 + side.paceTarget) *
        stocktonStrikeBoost *
        vikingStrikeBoost *
        (side.plan.counter + (bBiasStanding.counter ?? 0) > 0.7 ? 0.82 : 1),
    },
    {
      item: { action: { kind: 'movement', name: wantsCloser ? 'press-forward' : 'circle' }, power: 0, rangeIntent: wantsCloser ? -1 : 0 },
      weight: wantsCloser
        ? 1.15 * (side.plan.pressure + Math.max(0, bBiasStanding.pressure ?? 0) + (isStockton ? 0.22 : 0) + (isVikingMove ? 0.34 : 0) + groundPull * C.ai.grapplerClosePressure)
        : 0.42 * (1 + Math.max(0, bBiasStanding.angleExit ?? 0) + (isVikingMove ? 0.42 : 0)),
    },
    {
      item: { action: { kind: 'movement', name: 'retreat' }, power: 0, rangeIntent: 1 },
      weight: wantsFurther ? 0.85 * (side.plan.distance + Math.max(0, bBiasStanding.distance ?? 0)) : 0.14,
    },
    { item: { action: { kind: 'movement', name: 'feint' }, power: 0 }, weight: 0.4 + side.plan.caution * 0.35 + (bBiasStanding.counter ?? 0) * 0.4 },
    {
      item: { action: { kind: 'defense', name: 'level-change-feint' }, power: 0 },
      weight: 0.24 * (side.plan.takedown + Math.max(0, bBiasStanding.takedown ?? 0)),
    },
    {
      item: { action: { kind: 'defense', name: 'angle-exit' }, power: 0, rangeIntent: 1 },
      weight: 0.24 * (side.plan.distance + Math.max(0, bBiasStanding.angleExit ?? 0) * 1.4),
    },
  ];
  if (isVikingMove && side.stamina >= 28 && side.stamina < 62 && !wantsCloser) {
    opts.push({ item: { action: { kind: 'movement', name: 'recover' }, power: 0 }, weight: 0.22 });
  }
  if (isVikingMove && pos.range === 'boxing') {
    opts.push({ item: { action: { kind: 'movement', name: 'press-forward' }, power: 0, rangeIntent: -1 }, weight: 0.56 });
  }

  if (pos.range !== 'long') {
    const td = pickWeighted(rng, takedownOptions(st, side));
    opts.push({ item: { action: { kind: 'wrestle', name: td }, power: isViking ? 0.78 : 0.7 }, weight: 1.25 * takedownDesire });
    opts.push({
      item: { action: { kind: 'wrestle', name: 'body-lock' }, power: 0.5, rangeIntent: -1 },
      weight: clinchDesire,
    });
  }

  // A fighter who has been badly hurt by the opponent's power becomes more careful.
  // High-composure Stockton Pressure fighters recover intent faster, though they still respect real danger.
  if (opp.fightStats.knockdowns > 0 && side.damage.head > 30) {
    const composedStockton =
      (side.fighter.fightingBackground === 'stockton-pressure' || side.movementStyle === 'stockton-pressure-movement') &&
      (side.sub?.composure ?? 50) >= 62;
    for (const o of opts) {
      if (o.item.action.kind === 'strike') o.weight *= composedStockton ? 0.9 : 0.78;
      if (o.item.action.kind === 'movement' && o.item.action.name === 'retreat') o.weight *= composedStockton ? 1.15 : 1.4;
    }
  }

  return pickWeighted(rng, opts);
}

function chooseClinchAction(st: FightState, side: SideState, rng: Rng): Decision {
  const controlling = st.position.controller === side.idx;
  const fence = st.position.clinchKind === 'fence';
  const td = pickWeighted(rng, takedownOptions(st, side));

  const clinchBuildBonus = side.fighter.build === 'clinch-fighter' ? 1.28 : 1;
  const isStocktonClinch = isStocktonSide(side);
  const isVikingClinch = isVikingBerserkerSide(side);
  const stocktonDirtyBoxBonus = isStocktonClinch ? (fence ? 1.8 : 1.55) : isVikingClinch ? 1.28 : 1;
  const opts: Weighted<Decision>[] = [
    {
      item: { action: { kind: 'strike', name: 'clinch-strike' }, target: rng.chance(isStocktonClinch ? 0.58 : 0.45) ? 'body' : 'head', power: isStocktonClinch ? 0.58 : isVikingClinch ? 0.62 : 0.5 },
      weight: 1.0 * side.paceTarget * clinchBuildBonus * stocktonDirtyBoxBonus,
    },
    {
      item: { action: { kind: 'strike', name: 'knee' }, target: rng.chance(0.55) ? 'body' : 'head', power: 0.75 },
      weight: 0.7 * side.tendencies.clinch * (controlling ? 1.3 : 0.6) * clinchBuildBonus * (isVikingClinch ? 1.2 : 1),
    },
    {
      item: { action: { kind: 'strike', name: 'elbow' }, target: 'head', power: 0.7 },
      weight: 0.4 * side.tendencies.clinch * (controlling ? 1.2 : 0.5) * clinchBuildBonus * (isVikingClinch ? 1.18 : 1),
    },
    {
      // A fighter who would rather not be on the mat with this opponent does not drag him there
      // from the clinch either. Shooting regardless gave a striker minutes of bottom position
      // under him and handed a better grappler the very fight he wanted.
      // Stockton fighters favor dirty boxing inside the clinch and take down only opportunistically.
      item: { action: { kind: 'wrestle', name: td }, power: 0.75 },
      weight:
        1.58 *
        Math.max(side.plan.takedown, !isStocktonClinch && !isVikingClinch && (side.base.submissions >= 74 || side.base.wrestling >= 74) ? 0.48 : 0) *
        (controlling ? 1.38 : 0.62) *
        (!isStocktonClinch && !isVikingClinch && (side.base.wrestling >= 72 || side.base.submissions >= 72 || side.base.grappling >= 74) ? 1.26 : 1) *
        (side.fighter.build === 'wrestler' || side.fighter.build === 'clinch-fighter' ? 1.15 : 1) *
        clamp(side.stamina / 50, 0.25, 1.2) *
        (isStocktonClinch ? (side.wantsGround ? 0.65 : 0.24) : isVikingClinch ? (side.wantsGround ? 0.78 : 0.34) : side.wantsGround ? 1 : C.ai.unwantedTakedownShare),
    },
    {
      item: { action: { kind: 'wrestle', name: 'underhook-defense' }, power: 0.3 },
      weight: controlling ? 0.2 : 0.9,
    },
    {
      item: { action: { kind: 'movement', name: 'reset' }, power: 0, rangeIntent: 1 },
      weight: (controlling ? 0.2 : 0.8) * (side.wantsDistance ? 1.8 : 0.7) * ((isStocktonClinch || isVikingClinch) && controlling ? 0.6 : 1),
    },
    {
      item: { action: { kind: 'grapple', name: 'hold-position' }, power: 0.2 },
      weight: (controlling && side.protectingLead ? 1.1 : 0.3) * (isStocktonClinch || isVikingClinch ? 0.55 : 1),
    },
  ];

  if ((isStocktonClinch || isVikingClinch) && controlling) {
    const opp = opponentOf(st, side);
    const backOpening = opp.stunSecondsRemaining > 0 || opp.damage.balance >= 12 || opp.stamina < 40;
    // Active clinch pressure mixes short dirty boxing, uppercuts, and opportunistic back-takes.
    opts.push({ item: { action: { kind: 'strike', name: 'uppercut' }, target: 'head', power: 0.62 }, weight: (isVikingClinch ? 0.45 : 0.58) * side.paceTarget });
    opts.push({ item: { action: { kind: 'grapple', name: 'take-back' }, power: 0.7 }, weight: (backOpening ? (isVikingClinch ? 0.56 : 0.42) : (isVikingClinch ? 0.32 : 0.22)) * (side.base.submissions / 100) });
  }
  if (fence && controlling) {
    const opp = opponentOf(st, side);
    const stocktonFenceTdMult =
      !isStocktonClinch
        ? 1
        : opp.stunSecondsRemaining > 0 || opp.damage.balance >= 12 || opp.stamina < 38 || side.wantsGround
          ? 0.72
          : 0.35;
    opts.push({ item: { action: { kind: 'wrestle', name: 'fence-takedown' }, power: 0.8 }, weight: 1.0 * side.plan.takedown * stocktonFenceTdMult });
  }
  if (side.stamina < 32) {
    for (const o of opts) {
      if (o.item.action.kind === 'wrestle') o.weight *= 0.45;
      if (o.item.action.kind === 'grapple') o.weight *= 1.7;
    }
  }
  return pickWeighted(rng, opts);
}

const GUARD_SUBMISSIONS: SubmissionName[] = ['triangle-choke', 'armbar', 'omoplata', 'baratoplata', 'gogoplata', 'guillotine', 'kimura', 'reverse-armbar', 'straight-armlock', 'wrist-lock', 'ezekiel-choke'];
const OPEN_GUARD_SUBMISSIONS: SubmissionName[] = ['triangle-choke', 'armbar', 'omoplata', 'baratoplata', 'gogoplata', 'guillotine', 'kimura', 'reverse-armbar'];
const BUTTERFLY_SUBMISSIONS: SubmissionName[] = ['guillotine', 'triangle-choke'];
const TOP_SUBMISSIONS: SubmissionName[] = ['arm-triangle', 'armbar', 'straight-armlock', 'reverse-armbar', 'darce-choke', 'anaconda-choke', 'kimura', 'americana', 'north-south-choke', 'shoulder-choke', 'neck-crank', 'wrist-lock'];
const NORTH_SOUTH_SUBMISSIONS: SubmissionName[] = ['north-south-choke', 'kimura', 'americana'];
const BACK_SUBMISSIONS: SubmissionName[] = ['rear-naked-choke', 'armbar', 'neck-crank', 'wrist-lock', 'twister'];
const MOUNT_SUBMISSIONS: SubmissionName[] = ['armbar', 's-mount-armbar', 'straight-armlock', 'arm-triangle', 'americana', 'triangle-choke', 'shoulder-choke', 'ezekiel-choke', 'wrist-lock'];
const LEG_SUBMISSIONS: SubmissionName[] = ['heel-hook', 'inside-heel-hook', 'outside-heel-hook', 'kneebar', 'ankle-lock', 'calf-slicer', 'toe-hold'];
const TURTLE_SUBMISSIONS: SubmissionName[] = ['rear-naked-choke', 'peruvian-necktie', 'japanese-necktie', 'bulldog-choke', 'darce-choke', 'anaconda-choke'];
const FRONT_HEADLOCK_SUBMISSIONS: SubmissionName[] = ['guillotine', 'darce-choke', 'anaconda-choke', 'japanese-necktie', 'peruvian-necktie', 'bulldog-choke'];

/**
 * How often each submission is actually attempted relative to the others, from real fight
 * records.
 */
const SUBMISSION_COMMONNESS: Record<SubmissionName, number> = {
  'rear-naked-choke': 1.0,
  guillotine: 0.6,
  'arm-triangle': 0.45,
  armbar: 0.4,
  's-mount-armbar': 0.16,
  'triangle-choke': 0.35,
  'darce-choke': 0.3,
  kimura: 0.25,
  'anaconda-choke': 0.15,
  'heel-hook': 0.15,
  'inside-heel-hook': 0.11,
  'outside-heel-hook': 0.08,
  'north-south-choke': 0.1,
  americana: 0.08,
  'straight-armlock': 0.1,
  'reverse-armbar': 0.05,
  'wrist-lock': 0.03,
  kneebar: 0.06,
  'ankle-lock': 0.06,
  'toe-hold': 0.05,
  'ezekiel-choke': 0.04,
  'neck-crank': 0.04,
  omoplata: 0.04,
  baratoplata: 0.025,
  gogoplata: 0.012,
  'peruvian-necktie': 0.04,
  'japanese-necktie': 0.04,
  'bulldog-choke': 0.06,
  'buggy-choke': 0.015,
  'shoulder-choke': 0.04,
  'von-flue-choke': 0.03,
  'calf-slicer': 0.02,
  twister: 0.024,
};

/**
 * From back control the choke dominates far more than the general table implies.
 */
const BACK_SUBMISSION_SHARE: Partial<Record<SubmissionName, number>> = {
  'rear-naked-choke': 0.82,
  armbar: 0.11,
  'neck-crank': 0.04,
  'wrist-lock': 0.01,
  twister: 0.02,
};

/** Picks the submission to attempt, strongly respecting favorite submissions when legally available. */
function pickSubmission(rng: Rng, st: FightState, subs: SubmissionName[], side: SideState): SubmissionName {
  const fromBack = st.position.zone === 'ground' && st.position.ground === 'back';
  const fromBottomGuard =
    st.position.zone === 'ground' &&
    (st.position.ground === 'guard' || st.position.ground === 'open-guard' || st.position.ground === 'butterfly-guard') &&
    st.position.controller !== side.idx;
  const pubPos = publicPosition(st.position, side.idx);
  const favorites = side.fighter.favoriteSubmissions ?? [];
  const favCombos = new Set(side.fighter.favoriteCombos ?? []);
  return rng.weighted(subs, (s) => {
    const base = fromBack ? BACK_SUBMISSION_SHARE[s] ?? SUBMISSION_COMMONNESS[s] : SUBMISSION_COMMONNESS[s];
    const sigBoost = signatureBonusForAction(side.fighter.signatureTechniques, s, pubPos) ? 1.32 : 1;
    const favBoost = favorites.includes(s) ? 2.75 : 1;
    let chainBoost = 1;
    if ((s === 'rear-naked-choke') && (favCombos.has('bjj-takedown-back-rnc') || favCombos.has('bjj-back-seatbelt-rnc') || favCombos.has('viking-takedown-back-rnc'))) chainBoost = 1.28;
    else if ((s === 'triangle-choke' || s === 'armbar') && favCombos.has('bjj-guard-pull-triangle-armbar')) chainBoost = 1.28;
    else if (s === 'armbar' && favCombos.has('bjj-half-sweep-mount-armbar')) chainBoost = 1.28;
    else if (s === 'guillotine' && (favCombos.has('bjj-fhl-guillotine') || favCombos.has('bjj-tdd-fhl-guillotine'))) chainBoost = 1.28;
    else if ((s === 'darce-choke' || s === 'anaconda-choke') && favCombos.has('viking-clinch-trip-darce')) chainBoost = 1.28;
    const vikingChokeBoost =
      isVikingBerserkerSide(side) &&
      (s === 'rear-naked-choke' || s === 'guillotine' || s === 'darce-choke' || s === 'anaconda-choke' || s === 'arm-triangle' || s === 'triangle-choke')
        ? 1.32
        : 1;
    // Anti-spam: strongly penalize repeating the exact same failed submission without resetting.
    let spamPenalty = 1;
    if (side.lastFailedSub === s) {
      spamPenalty = (side.failedSubCount ?? 0) >= 2 ? 0.2 : 0.45;
    }
    return Math.max(0.001, base * buildSubmissionPickWeight(side.fighter.build, s, fromBottomGuard) * sigBoost * favBoost * chainBoost * vikingChokeBoost * spamPenalty);
  });
}

function submissionAppetite(st: FightState, side: SideState): number {
  const opp = opponentOf(st, side);
  const edge = effective(st, side, 'submission-offense') - effective(st, opp, 'submission-defense');
  return clamp(1 + edge * C.ai.submissionEdgeScale, 0.35, 2.4);
}

export function submissionsAvailable(st: FightState, side: SideState): SubmissionName[] {
  const pos = st.position;
  if (pos.zone === 'clinch') return ['guillotine', 'darce-choke'];
  if (pos.zone !== 'ground') return [];
  const controlling = pos.controller === side.idx;
  switch (pos.ground) {
    case 'back':
      return controlling ? BACK_SUBMISSIONS : [];
    case 'mount':
      return controlling ? MOUNT_SUBMISSIONS : [];
    case 'north-south':
      return controlling ? NORTH_SOUTH_SUBMISSIONS : ['buggy-choke'];
    case 'side-control':
      return controlling ? TOP_SUBMISSIONS : ['von-flue-choke', 'buggy-choke'];
    case 'half-guard':
      return controlling
        ? ['kimura', 'darce-choke', 'arm-triangle']
        : side.base.submissions >= 68
          ? ['kimura', 'guillotine', 'triangle-choke']
          : ['kimura', 'guillotine'];
    case 'guard':
      return controlling ? ['darce-choke', 'kimura'] : GUARD_SUBMISSIONS;
    case 'open-guard':
      return controlling ? [] : OPEN_GUARD_SUBMISSIONS;
    case 'butterfly-guard':
      return controlling ? [] : BUTTERFLY_SUBMISSIONS;
    case 'turtle':
      return controlling ? TURTLE_SUBMISSIONS : [];
    case 'front-headlock':
      return controlling ? FRONT_HEADLOCK_SUBMISSIONS : [];
    case 'leg-entanglement':
      return LEG_SUBMISSIONS;
    case 'scramble':
      return ['guillotine', 'bulldog-choke'];
  }
}

function chooseGroundAction(st: FightState, side: SideState, rng: Rng): Decision {
  const pos = st.position;
  const controlling = pos.controller === side.idx;
  const value = GROUND_VALUE[pos.ground];
  const subs = submissionsAvailable(st, side);
  const opts: Weighted<Decision>[] = [];

  if (pos.ground === 'scramble') {
    opts.push({ item: { action: { kind: 'grapple', name: 'scramble-reset' }, power: 0.6 }, weight: 1.2 });
    opts.push({ item: { action: { kind: 'wrestle', name: 'stand-up' }, power: 0.6 }, weight: side.wantsGround ? 0.4 : 1.2 });
    opts.push({ item: { action: { kind: 'grapple', name: 'take-back' }, power: 0.7 }, weight: 0.7 * side.base.grappling / 100 });
    if (subs.length > 0) {
      opts.push({
        item: { action: { kind: 'submission', name: pickSubmission(rng, st, subs, side), stage: 'entry' }, power: 0.7 },
        weight: 0.04 * side.plan.submission * submissionAppetite(st, side),
      });
    }
    return pickWeighted(rng, opts);
  }

  const favorites = side.fighter.favoriteSubmissions ?? [];
  const hasFavHere = subs.some((s) => favorites.includes(s));
  const favHuntMult = hasFavHere ? 1.55 : 1;
  const antiStallMult = pos.inactivitySeconds > 12 ? 0.38 : 1;
  const isGrapplerBuild = side.fighter.build === 'grappler';
  const isWrestlerBuild = side.fighter.build === 'wrestler';
  const isStocktonHunter =
    side.fighter.fightingBackground === 'stockton-pressure' ||
    side.movementStyle === 'stockton-pressure-movement';
  const isVikingHunter = isVikingBerserkerSide(side);
  const groundSubBuildMult = (isGrapplerBuild ? 1.22 : 1) * (isStocktonHunter ? 1.38 : 1) * (isVikingHunter ? 1.65 : 1);
  const groundTransBuildMult = (isGrapplerBuild ? 1.18 : 1) * (isVikingHunter ? 1.32 : 1);
  const groundHoldBuildMult = (isWrestlerBuild ? 1.18 : isGrapplerBuild ? 0.85 : 1) * (isStocktonHunter ? 0.55 : 1) * (isVikingHunter ? 0.45 : 1);

  if (controlling) {
    const dominant = value >= 0.66;
    opts.push({
      item: { action: { kind: 'strike', name: pos.ground === 'guard' || rng.chance(0.65) ? 'ground-strike' : 'ground-elbow' }, target: 'head', power: clamp(0.4 + side.plan.finishSeeking * 0.5, 0.2, 1) },
      weight: (dominant ? 1.5 : 0.9) * C.ai.groundStrikeWeight * side.paceTarget * (1 + side.plan.finishSeeking * 0.6),
    });
    opts.push({
      item: { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 },
      // Avoid blindly rushing past positions when already holding a strong submission opportunity.
      weight:
        (value < 0.66
          ? 1.15 * (0.6 + side.base.grappling / 140)
          : value < 0.9
            ? 0.85 * (0.6 + side.base.grappling / 140)
            : 0.1) * (hasFavHere ? 0.78 : 1) * (pos.inactivitySeconds > 12 ? 1.35 : 1) * groundTransBuildMult,
    });
    opts.push({
      item: { action: { kind: 'grapple', name: 'hold-position' }, power: 0.2 },
      weight: (side.protectingLead ? 1.4 : 0.48) * (1 + side.plan.ground * 0.65) * (side.stamina < 40 ? 1.65 : 1) * antiStallMult * groundHoldBuildMult,
    });
    // Attack valid submissions directly from guards, half-guard, side-control, north-south, front-headlock, mount, or back.
    if (subs.length > 0) {
      const subPosFactor =
        pos.ground === 'back' || pos.ground === 'mount' || pos.ground === 'leg-entanglement'
          ? 1.24
          : pos.ground === 'side-control' || pos.ground === 'north-south' || pos.ground === 'front-headlock'
            ? 1.08
            : pos.ground === 'half-guard'
              ? 0.86
              : 0.74;
      opts.push({
        item: { action: { kind: 'submission', name: pickSubmission(rng, st, subs, side), stage: 'entry' }, power: 0.75 },
        weight: 0.08 * side.plan.submission * (0.5 + side.base.submissions / 110) * subPosFactor * submissionAppetite(st, side) * favHuntMult * groundSubBuildMult,
      });
    }
    if (isVikingHunter && (pos.ground === 'mount' || pos.ground === 'side-control' || pos.ground === 'turtle')) {
      opts.push({
        item: { action: { kind: 'grapple', name: 'take-back' }, power: 0.72 },
        weight: 0.82 * (0.5 + side.base.grappling / 120),
      });
    }
    opts.push({
      item: { action: { kind: 'grapple', name: 'posture-up' }, power: 0.3 },
      weight: pos.ground === 'guard' || pos.ground === 'open-guard' ? 0.58 : 0.1,
    });
    if (!side.wantsGround || side.stamina < 25) {
      opts.push({
        item: { action: { kind: 'wrestle', name: 'stand-up' }, power: 0.5 },
        weight: 0.5 + clamp(-side.styleEdge / C.ai.styleEdgeScale, 0, 1) * C.ai.disengageFromTopWeight,
      });
    }
  } else {
    const trapped = value >= 0.8;
    const isGuardBottom = pos.ground === 'guard' || pos.ground === 'open-guard' || pos.ground === 'butterfly-guard' || pos.ground === 'half-guard';
    opts.push({
      item: { action: { kind: 'grapple', name: pos.ground === 'back' ? 'escape-back' : 'guard-recovery' }, power: 0.55 },
      weight: (trapped ? 1.6 : 1.0) * (0.6 + side.base.grappling / 130) * groundTransBuildMult,
    });
    opts.push({
      item: { action: { kind: 'grapple', name: 'sweep' }, power: 0.7 },
      weight: (isGuardBottom ? 1.08 : 0.35) * (0.5 + side.base.grappling / 120) * groundTransBuildMult,
    });
    opts.push({
      item: { action: { kind: 'wrestle', name: 'wall-walk' }, power: 0.55 },
      weight: 0.75 * (0.5 + side.base.wrestling / 130) * (isWrestlerBuild ? 1.15 : 1),
    });
    opts.push({
      item: { action: { kind: 'grapple', name: 'reversal' }, power: 0.75 },
      weight: 0.42 * (0.4 + side.base.wrestling / 130) * (side.desperate ? 1.6 : 1) * (isWrestlerBuild ? 1.12 : 1),
    });
    if (subs.length > 0) {
      opts.push({
        item: { action: { kind: 'submission', name: pickSubmission(rng, st, subs, side), stage: 'entry' }, power: 0.7 },
        weight: 0.095 * side.plan.submission * (0.4 + side.base.submissions / 100) * (trapped ? 0.5 : 1.25) * submissionAppetite(st, side) * favHuntMult * groundSubBuildMult,
      });
    }
    opts.push({
      item: { action: { kind: 'strike', name: 'ground-strike' }, target: 'head', power: 0.35 },
      weight: isGuardBottom ? 0.28 : 0.08,
    });
    opts.push({
      item: { action: { kind: 'grapple', name: 'rest-in-position' }, power: 0.05 },
      weight: (side.stamina < 35 ? 0.9 : 0.16) * antiStallMult,
    });
  }
  return pickWeighted(rng, opts);
}

function chooseKnockdownAction(st: FightState, side: SideState, rng: Rng): Decision {
  const pos = st.position;
  const iAmDown = pos.downedIdx === side.idx;
  if (iAmDown) {
    const opts: Weighted<Decision>[] = [
      { item: { action: { kind: 'grapple', name: 'guard-recovery' }, power: 0.6 }, weight: 1.4 },
      { item: { action: { kind: 'wrestle', name: 'stand-up' }, power: 0.7 }, weight: 1.0 },
      { item: { action: { kind: 'defense', name: 'shell' }, power: 0 }, weight: 1.1 },
      { item: { action: { kind: 'submission', name: 'guillotine', stage: 'entry' }, power: 0.6 }, weight: 0.25 * side.plan.submission },
    ];
    return pickWeighted(rng, opts);
  }
  const opts: Weighted<Decision>[] = [
    { item: { action: { kind: 'strike', name: 'ground-strike' }, target: 'head', power: 0.9 }, weight: 1.8 },
    { item: { action: { kind: 'strike', name: 'hook' }, target: 'head', power: 1 }, weight: 1.2 },
    { item: { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 }, weight: 0.5 },
    { item: { action: { kind: 'movement', name: 'reset' }, power: 0, rangeIntent: 1 }, weight: side.plan.caution * 0.5 },
    {
      item: { action: { kind: 'submission', name: 'guillotine', stage: 'entry' }, power: 0.7 },
      weight: 0.25 * side.plan.submission,
    },
  ];
  return pickWeighted(rng, opts);
}

/** Top level action selection. The opponent AI uses this exact function. */
export function chooseAction(st: FightState, side: SideState, rng: Rng): Decision {
  if (rng.chance(C.ai.reevaluateChance * 0.35)) updateTactics(st, side, rng);
  const pos = st.position;
  if (pos.downedIdx !== null) return chooseKnockdownAction(st, side, rng);
  if (pos.zone === 'standing') return chooseStandingAction(st, side, rng);
  if (pos.zone === 'clinch') return chooseClinchAction(st, side, rng);
  return chooseGroundAction(st, side, rng);
}

/**
 * Decides which fighter acts next. Position dictates most of it: the fighter on top or
 * with the back controls the pace, the standing fighter dictates after a knockdown, and
 * at range the more aggressive fighter initiates more often.
 */
export function chooseInitiative(st: FightState, rng: Rng): SideState {
  const pos = st.position;
  if (pos.downedIdx !== null) {
    return pos.downedIdx === 0 ? st.b : st.a;
  }
  let weightA = st.a.aggression + 0.35;
  let weightB = st.b.aggression + 0.35;
  if (pos.zone === 'ground' && pos.ground !== 'scramble') {
    // The top fighter sets the pace on the mat, by as much as he is the better grappler from
    // there. A fixed share gave a far better guard player underneath as few chances to work as a
    // novice, so being the better grappler mattered only from on top.
    const top = pos.controller === 0 ? st.a : st.b;
    const bottom = pos.controller === 0 ? st.b : st.a;
    const edge = effective(st, top, 'ground-offense') - effective(st, bottom, 'ground-defense');
    const topShare = 2.1 * clamp(1 + edge / C.grappling.initiativeEdgeScale, 0.55, 1.6);
    if (pos.controller === 0) {
      weightA *= topShare;
    } else {
      weightB *= topShare;
    }
  } else if (pos.zone === 'clinch') {
    if (pos.controller === 0) weightA *= 1.55;
    else weightB *= 1.55;
  }
  if (st.a.stunSecondsRemaining > 0) weightA *= 0.35;
  if (st.b.stunSecondsRemaining > 0) weightB *= 0.35;
  return rng.next() * (weightA + weightB) < weightA ? st.a : st.b;
}
