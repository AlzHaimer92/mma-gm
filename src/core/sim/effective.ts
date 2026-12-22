import { CALIBRATION as C } from '../config/calibration';
import { clamp } from '../rng';
import { GROUND_VALUE, opponentOf, totalLegDamage, type FightState, type SideState } from './state';
import { styleMatchupEdge } from '../config/attributes';

/**
 * Contested domains. Each blends the six ratings differently. This blend is the only
 * place where concepts such as takedown defense, chin or fight IQ exist: they are
 * derived here from the six, never stored as a seventh rating.
 */
export type Domain =
  | 'strike-offense'
  | 'strike-defense'
  | 'power'
  | 'takedown-offense'
  | 'takedown-defense'
  | 'ground-offense'
  | 'ground-defense'
  | 'submission-offense'
  | 'submission-defense'
  | 'scramble'
  | 'clinch'
  | 'recovery';

const BLEND: Record<Domain, Partial<Record<keyof SideState['base'], number>>> = {
  'strike-offense': { striking: 0.5, cardio: 0.2, wrestling: 0.16, durability: 0.14 },
  // Striking used to carry about three quarters of offense, defense and power at once, so one
  // rating decided landing, avoiding and knockdowns while the three grappling ratings, half of
  // Ovr, barely moved a fight. Striking is used in every exchange of every fight and the mat only
  // in some, so even at two thirds a point of Striking was still worth twice a point of Grappling.
  // Offense, defense and power now lean on the frame, the gas tank and the threat of the takedown
  // too, and tying up a striker is part of not getting hit.
  'strike-defense': { striking: 0.3, durability: 0.2, cardio: 0.15, wrestling: 0.15, grappling: 0.2 },
  power: { striking: 0.4, durability: 0.3, wrestling: 0.3 },
  'takedown-offense': { wrestling: 0.7, grappling: 0.22, cardio: 0.08 },
  'takedown-defense': { wrestling: 0.44, grappling: 0.42, durability: 0.08, cardio: 0.06 },
  // Positional grappling on the mat is jiu jitsu as much as it is wrestling: guard retention,
  // sweeps and passing are the submission game's foundation. With Submissions a small share here
  // the rating only counted on the rare attempt and was worth far less than its place in Ovr.
  'ground-offense': { submissions: 0.5, grappling: 0.38, wrestling: 0.12 },
  'ground-defense': { grappling: 0.46, submissions: 0.38, wrestling: 0.1, durability: 0.06 },
  'submission-offense': { submissions: 0.74, grappling: 0.2, cardio: 0.06 },
  'submission-defense': { submissions: 0.5, grappling: 0.34, durability: 0.1, cardio: 0.06 },
  scramble: { wrestling: 0.3, grappling: 0.36, submissions: 0.2, cardio: 0.14 },
  clinch: { wrestling: 0.4, grappling: 0.34, striking: 0.16, cardio: 0.1 },
  recovery: { cardio: 0.6, durability: 0.4 },
};

function blended(side: SideState, domain: Domain): number {
  const w = BLEND[domain];
  let sum = 0;
  let weight = 0;
  for (const key of Object.keys(w) as (keyof SideState['base'])[]) {
    const k = w[key] as number;
    sum += side.base[key] * k;
    weight += k;
  }
  return weight > 0 ? sum / weight : 50;
}

/** Fatigue penalty grows once stamina drops below the threshold. */
export function fatiguePenalty(side: SideState): number {
  const deficit = C.stamina.fatigueThreshold - side.stamina;
  if (deficit <= 0) return 0;
  // Quadratic so the last twenty points of gas hurt far more than the first twenty.
  const linear = deficit * C.stamina.fatiguePenaltyPerPoint;
  const extra = Math.pow(Math.max(0, deficit - 25) / 10, 2) * 0.9;
  return linear + extra;
}

export function damagePenalty(side: SideState, domain: Domain): number {
  const d = side.damage;
  let p = d.head * C.damage.headPenaltyPerPoint;
  p += d.body * C.damage.bodyPenaltyPerPoint;
  const legs = totalLegDamage(d);
  // Leg damage matters most for movement, kicking and shooting, least for submissions.
  const legWeight =
    domain === 'strike-offense' || domain === 'takedown-offense'
      ? 1
      : domain === 'strike-defense' || domain === 'takedown-defense'
        ? 0.8
        : 0.25;
  p += legs * C.damage.legPenaltyPerPoint * legWeight;
  p += d.balance * 0.09;
  if (side.stunSecondsRemaining > 0) p += C.stun.abilityPenalty;
  return p;
}

export function injuryPenalty(side: SideState, domain: Domain): number {
  let p = 0;
  for (const inj of side.injuryEffects) {
    if (inj.blocksKicks && domain === 'strike-offense') p += inj.penalty * 0.7;
    else if (inj.blocksTakedowns && (domain === 'takedown-offense' || domain === 'scramble')) p += inj.penalty;
    else p += inj.penalty * 0.4;
  }
  return p;
}

/** Physical advantage that applies only where it plausibly should. */
function physicalModifier(st: FightState, side: SideState, domain: Domain): number {
  const pos = st.position;
  if (domain === 'strike-offense' || domain === 'strike-defense') {
    if (pos.zone !== 'standing') return side.heightAdvantage * C.striking.heightAdvantagePerInch * 0.3;
    // Reach aids range strikes (jabs, straights, kicks); shorter fighters thrive closing into the pocket.
    const rangeMult = pos.range === 'long' ? 1.08 : pos.range === 'kick' ? 0.85 : pos.range === 'boxing' ? 0.38 : -0.24;
    return (
      side.reachAdvantage * C.striking.reachAdvantagePerInch * rangeMult +
      side.heightAdvantage * C.striking.heightAdvantagePerInch * (rangeMult > 0 ? 1.05 : 0.16)
    );
  }
  if (domain === 'takedown-offense') {
    // Shorter, more compact fighters change levels more efficiently to close distance and grapple.
    return -side.heightAdvantage * 0.19;
  }
  if (domain === 'takedown-defense' || domain === 'clinch') {
    return side.heightAdvantage * 0.12;
  }
  return 0;
}

/** Position specific competence. Being on the bottom is not the same as being bad. */
function positionModifier(st: FightState, side: SideState, domain: Domain): number {
  const pos = st.position;
  if (pos.zone !== 'ground') return 0;
  const isController = pos.controller === side.idx;
  const value = GROUND_VALUE[pos.ground];
  const signed = isController ? value - 0.5 : 0.5 - value;
  switch (domain) {
    case 'ground-offense':
      return signed * 26;
    case 'ground-defense':
      return signed * 14;
    case 'submission-offense':
      // The back and mount are where submissions actually happen.
      return signed * (pos.ground === 'back' || pos.ground === 'mount' ? C.submission.dominantPositionEdge : C.submission.positionEdge);
    case 'submission-defense':
      return signed * 12;
    // Strikes are different from the rest of the ground game. The top fighter has gravity and
    // posture in every position, including inside the guard, where the bottom fighter is a
    // submission threat but a poor striker. Using the same signed value as the grappling domains
    // made the top fighter in guard the worse striker, so a takedown usually cost the fighter
    // who scored it.
    case 'strike-offense':
      return isController ? C.grappling.topStrikeBase + value * C.grappling.topStrikeScale : -(C.grappling.topStrikeBase + value * C.grappling.topStrikeScale);
    case 'strike-defense':
      return isController ? value * 6 : -value * 8;
    default:
      return 0;
  }
}

/**
 * Composure from age and experience. Peaks in the early thirties, small either way.
 * Deliberately capped so a veteran never outclasses a better fighter on this alone.
 */
function composureModifier(side: SideState): number {
  const subComp = side.sub ? (side.sub.composure - 60) * 0.035 : 0;
  return side.composure + clamp(subComp, -1.6, 1.6);
}

/**
 * Subtle, centered situational modifiers from the 14 detailed attributes.
 * Centered relative to the fighter's own core rating baseline so net fight balance
 * and finish rates remain stable while specialists show real strengths and holes.
 */
function subAttributeModifier(st: FightState, side: SideState, domain: Domain): number {
  const sub = side.sub;
  if (!sub) return 0;
  const b = side.base;
  const pos = st.position;
  let edge = 0;

  switch (domain) {
    case 'strike-offense':
      edge = (sub.speed - b.striking) * 0.06 + (sub.accuracy - b.striking) * 0.08 + (sub.timing - b.striking) * 0.05 + (sub.footwork - b.striking) * 0.04;
      break;
    case 'strike-defense':
      edge = (sub.reaction - b.striking) * 0.08 + (sub.footwork - b.striking) * 0.06 + (sub.balance - b.durability) * 0.04;
      break;
    case 'power':
      edge = (sub.power - b.striking) * 0.14;
      break;
    case 'takedown-offense':
      edge = (sub.timing - b.wrestling) * 0.08 + (sub.speed - b.wrestling) * 0.05 + (sub.balance - b.wrestling) * 0.05;
      break;
    case 'takedown-defense':
      edge = (sub.takedownDefense - b.wrestling) * 0.14 + (sub.balance - b.wrestling) * 0.06 + (sub.reaction - b.wrestling) * 0.03;
      break;
    case 'clinch':
      edge = (sub.clinchControl - b.wrestling) * 0.14 + (sub.balance - b.wrestling) * 0.05;
      break;
    case 'ground-offense': {
      const onTop = pos.zone === 'ground' && pos.controller === side.idx;
      edge = onTop
        ? (sub.topControl - b.grappling) * 0.14
        : (sub.bottomGame - b.grappling) * 0.14;
      break;
    }
    case 'ground-defense': {
      const onTop = pos.zone === 'ground' && pos.controller === side.idx;
      edge = onTop
        ? (sub.topControl - b.grappling) * 0.10 + (sub.balance - b.grappling) * 0.04
        : (sub.bottomGame - b.grappling) * 0.12 + (sub.composure - b.durability) * 0.03;
      break;
    }
    case 'submission-offense': {
      const onTop = pos.zone === 'ground' && pos.controller === side.idx;
      edge = onTop
        ? (sub.topControl - b.submissions) * 0.06 + (sub.timing - b.submissions) * 0.04
        : (sub.bottomGame - b.submissions) * 0.08 + (sub.timing - b.submissions) * 0.04;
      break;
    }
    case 'submission-defense':
      // Never grants immunity: capped gently so strong technicians still threaten finishes.
      edge = (sub.submissionDefense - b.submissions) * 0.12 + (sub.composure - b.durability) * 0.04;
      break;
    case 'scramble':
      edge = (sub.balance - b.wrestling) * 0.08 + (sub.reaction - b.grappling) * 0.05 + (sub.speed - b.cardio) * 0.04;
      break;
    case 'recovery':
      edge = (sub.composure - b.cardio) * 0.06;
      break;
  }

  return clamp(edge * 0.40, -2.0, 2.0);
}

/** Gentle style matchup interaction modifier derived from real fighting styles and sub-attributes. */
function matchupModifier(st: FightState, side: SideState, domain: Domain): number {
  const opp = opponentOf(st, side);
  if (!side.styleKey || !opp.styleKey || !side.sub || !opp.sub) return 0;
  const edge = styleMatchupEdge(side.styleKey, opp.styleKey, side.sub, opp.sub);
  if (domain === 'strike-offense') return edge.strikingEdge * 12;
  if (domain === 'takedown-offense') return edge.takedownEdge * 12;
  if (domain === 'clinch') return edge.clinchEdge * 12;
  if (domain === 'ground-offense' || domain === 'submission-offense') return edge.groundEdge * 12;
  return 0;
}

export interface EffectiveOptions {
  /** Extra situational modifier from the calling site, for example a game plan bonus. */
  bonus?: number;
  /** Ignore fatigue, used by the AI when reasoning about a fresh opponent. */
  ignoreFatigue?: boolean;
}

/**
 * The single entry point for every opposed check in the engine.
 *
 * effective = blended rating
 *           + camp sharpness + tactical familiarity + experience + composure
 *           + physical + position + caller bonus
 *           - fatigue - damage - injury - cut penalty - camp penalty
 */
export function effective(st: FightState, side: SideState, domain: Domain, opts: EffectiveOptions = {}): number {
  const base = blended(side, domain);
  const camp = side.sharpness * C.fight.sharpnessMax;
  const tactical = domain === 'strike-defense' || domain === 'takedown-defense' || domain === 'submission-defense'
    ? side.tacticalFamiliarity * C.fight.familiarityMax
    : side.tacticalFamiliarity * C.fight.familiarityMax * 0.55;
  const exp = side.experienceBonus;
  const phys = physicalModifier(st, side, domain);
  const posMod = positionModifier(st, side, domain);
  const baseFatigue = opts.ignoreFatigue ? 0 : fatiguePenalty(side);
  // Fatigue noticeably dulls power, defensive reactions, and takedown execution as stamina drops.
  const fatigueDomainScale =
    domain === 'power'
      ? 1.18
      : domain === 'strike-defense' || domain === 'takedown-defense'
        ? 1.12
        : domain === 'takedown-offense' || domain === 'scramble'
          ? 1.08
          : 1;
  const fatigue = baseFatigue * fatigueDomainScale;
  const dmg = damagePenalty(side, domain);
  const inj = injuryPenalty(side, domain);

  const value =
    base +
    camp +
    tactical +
    exp +
    side.nightForm +
    composureModifier(side) +
    subAttributeModifier(st, side, domain) +
    matchupModifier(st, side, domain) +
    phys +
    posMod +
    (opts.bonus ?? 0) -
    fatigue -
    dmg -
    inj -
    side.cutPenalty -
    side.campPenalty;

  return clamp(value, 1, 140);
}

/** Convenience for a head to head check between the two sides. */
export function contest(
  st: FightState,
  attacker: SideState,
  attackerDomain: Domain,
  defenderDomain: Domain,
  spread: number,
  bonus = 0
): { atk: number; def: number; delta: number; spread: number } {
  const defender = opponentOf(st, attacker);
  const atk = effective(st, attacker, attackerDomain, { bonus });
  const def = effective(st, defender, defenderDomain);
  return { atk, def, delta: atk - def, spread };
}

/** Stamina cost scaled by the fighter's cardio rating and division. */
export function staminaCost(side: SideState, base: number): number {
  const cardioScale = 1 + ((60 - side.base.cardio) / 100) * C.stamina.cardioCostScale;
  return base * Math.max(0.45, cardioScale) * side.fatigueFactor;
}

export function spendStamina(side: SideState, base: number): number {
  const cost = staminaCost(side, base);
  side.stamina = clamp(side.stamina - cost, 0, C.stamina.max);
  return cost;
}

export function recoverStamina(side: SideState, seconds: number, intensity: number): void {
  const bodyPenalty = 1 - clamp(side.damage.body * C.stamina.bodyDamageRecoveryPenalty, 0, 0.72);
  const cardioScale = 0.48 + (side.base.cardio / 100) * 1.08;
  const gained = C.stamina.passiveRecoveryPerSecond * seconds * (1 - clamp(intensity, 0, 1)) * cardioScale * bodyPenalty;
  side.stamina = clamp(side.stamina + gained, 0, C.stamina.max);
}
