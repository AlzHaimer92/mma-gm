import { clamp, hashString } from '../rng';
import type { BuildType, FighterId } from '../types/common';
import type { FightingBackgroundId } from './backgrounds';
import type { FightingStyleProfileKey } from '../world/profiles';

/**
 * The 14 detailed attributes complementing the 6 core ratings (20 total).
 * Stored on the 0 to 90 scale and derived deterministically when absent on legacy saves.
 */
export const SUB_ATTRIBUTE_KEYS = [
  'speed',
  'accuracy',
  'power',
  'timing',
  'footwork',
  'fightIq',
  'reaction',
  'composure',
  'balance',
  'takedownDefense',
  'clinchControl',
  'topControl',
  'bottomGame',
  'submissionDefense',
] as const;

export type SubAttributeKey = (typeof SUB_ATTRIBUTE_KEYS)[number];
export type SubAttributes = Record<SubAttributeKey, number>;

export const SUB_ATTRIBUTE_LABEL: Record<SubAttributeKey, string> = {
  speed: 'Speed',
  accuracy: 'Accuracy',
  power: 'Power',
  timing: 'Timing',
  footwork: 'Footwork',
  fightIq: 'Fight IQ',
  reaction: 'Reaction',
  composure: 'Composure',
  balance: 'Balance',
  takedownDefense: 'Takedown Defense',
  clinchControl: 'Clinch Control',
  topControl: 'Top Control',
  bottomGame: 'Bottom Game',
  submissionDefense: 'Submission Defense',
};

export const SUB_ATTRIBUTE_DESC: Record<SubAttributeKey, string> = {
  speed: 'Hand and foot velocity during entries, combinations, and defensive exits.',
  accuracy: 'Precision targeting clean openings on the head, body, and legs.',
  power: 'Impact force transferred through clean strikes and ground punches.',
  timing: 'Ability to intercept entries, level changes, and missed shots.',
  footwork: 'Ringcraft, pivoting, angle creation, and distance maintenance.',
  fightIq: 'Pattern recognition, pacing discipline, and mid-fight tactical reads.',
  reaction: 'Speed of defensive reads against feints, strikes, and shots.',
  composure: 'Calm decision-making under heavy pressure, damage, or late rounds.',
  balance: 'Base stability when checking kicks, pivoting, or fighting off hips.',
  takedownDefense: 'Sprawl timing, whizzer leverage, and hip positioning against shots.',
  clinchControl: 'Underhooks, collar ties, and fence control in close exchanges.',
  topControl: 'Weight distribution, passing pressure, and riding ability from top.',
  bottomGame: 'Guard retention, sweeps, hip escapes, and attacks off the back.',
  submissionDefense: 'Hand fighting, posture discipline, and escape mechanics inside danger.',
};

export interface SubAttributeGroup {
  key: 'striking' | 'mental' | 'grappling';
  label: string;
  keys: readonly SubAttributeKey[];
}

export const SUB_ATTRIBUTE_GROUPS: readonly SubAttributeGroup[] = [
  {
    key: 'striking',
    label: 'Striking & Athletic',
    keys: ['speed', 'accuracy', 'power', 'timing', 'footwork'],
  },
  {
    key: 'mental',
    label: 'Mental & Tactical',
    keys: ['fightIq', 'reaction', 'composure', 'balance'],
  },
  {
    key: 'grappling',
    label: 'Wrestling & Grappling',
    keys: ['takedownDefense', 'clinchControl', 'topControl', 'bottomGame', 'submissionDefense'],
  },
];

export const MOVEMENT_STYLES = [
  'lateral-mover',
  'forward-pressure',
  'counter-striker',
  'angle-fighter',
  'stance-switcher',
  'stationary-pressure',
  'mobile-outfighter',
  'jkd-intercepting',
  'stockton-pressure-movement',
  'viking-berserker-movement',
] as const;

export type MovementStyle = (typeof MOVEMENT_STYLES)[number];

export interface MovementStyleMeta {
  key: MovementStyle;
  label: string;
  description: string;
  /** Behavioral nudges read by the fight AI alongside fighter tendencies. */
  aiBias: {
    pressure: number;
    counter: number;
    distance: number;
    lateral: number;
    pocket: number;
    kicking: number;
    clinch: number;
  };
}

export const MOVEMENT_STYLE_META: Record<MovementStyle, MovementStyleMeta> = {
  'lateral-mover': {
    key: 'lateral-mover',
    label: 'Lateral Mover',
    description: 'Circles off the center line, refuses straight-line exchanges, and resets spacing constantly.',
    aiBias: { pressure: -0.06, counter: 0.08, distance: 0.1, lateral: 0.24, pocket: -0.08, kicking: 0.05, clinch: -0.06 },
  },
  'forward-pressure': {
    key: 'forward-pressure',
    label: 'Forward Pressure',
    description: 'Marches forward steadily to take away backfoot space and crowd opponents against the fence.',
    aiBias: { pressure: 0.18, counter: -0.06, distance: -0.1, lateral: -0.06, pocket: 0.1, kicking: -0.02, clinch: 0.08 },
  },
  'counter-striker': {
    key: 'counter-striker',
    label: 'Counter Striker',
    description: 'Draws commitments with feints and small pulls, then fires sharp intercepts on entries.',
    aiBias: { pressure: -0.12, counter: 0.2, distance: 0.08, lateral: 0.08, pocket: -0.02, kicking: 0.02, clinch: -0.04 },
  },
  'angle-fighter': {
    key: 'angle-fighter',
    label: 'Angle Fighter',
    description: 'Steps off dominant lines mid-exchange to create blind-side striking and grappling lanes.',
    aiBias: { pressure: 0.04, counter: 0.08, distance: 0.04, lateral: 0.2, pocket: 0.06, kicking: 0.02, clinch: 0.02 },
  },
  'stance-switcher': {
    key: 'stance-switcher',
    label: 'Stance Switcher',
    description: 'Shifts seamlessly between orthodox and southpaw to disrupt reads, kicks, and takedown lanes.',
    aiBias: { pressure: 0.02, counter: 0.06, distance: 0.06, lateral: 0.12, pocket: 0.04, kicking: 0.08, clinch: -0.02 },
  },
  'stationary-pressure': {
    key: 'stationary-pressure',
    label: 'Stationary Pressure',
    description: 'Holds the center with a heavy planted base, walking down targets with disciplined guard pressure.',
    aiBias: { pressure: 0.14, counter: -0.02, distance: -0.08, lateral: -0.16, pocket: 0.12, kicking: 0.02, clinch: 0.06 },
  },
  'mobile-outfighter': {
    key: 'mobile-outfighter',
    label: 'Mobile Outfighter',
    description: 'Uses high-tempo darts, bouncing footwork, and long strikes to fight at the edge of range.',
    aiBias: { pressure: -0.1, counter: 0.1, distance: 0.16, lateral: 0.22, pocket: -0.12, kicking: 0.1, clinch: -0.1 },
  },
  'jkd-intercepting': {
    key: 'jkd-intercepting',
    label: 'Jeet Kune Do – Intercepting Movement',
    description: 'Nopea ja taloudellinen liikkumistyyli, jossa ottelija hallitsee etäisyyttä, hakee sopivia kulmia ja pyrkii katkaisemaan vastustajan hyökkäykset ennen niiden toteutumista.',
    aiBias: { pressure: 0.02, counter: 0.22, distance: 0.14, lateral: 0.18, pocket: -0.04, kicking: 0.06, clinch: -0.04 },
  },
  'stockton-pressure-movement': {
    key: 'stockton-pressure-movement',
    label: 'Stockton Pressure Movement',
    description: 'Jatkuvaan eteenpäin liikkumiseen ja vastustajan painostamiseen perustuva liiketyyli. Ottelija kaventaa etäisyyttä rauhallisesti, säilyttää tasapainonsa ja pakottaa vastustajan puolustuskannalle.',
    aiBias: { pressure: 0.24, counter: -0.02, distance: -0.14, lateral: 0.08, pocket: 0.14, kicking: -0.1, clinch: 0.08 },
  },
  'viking-berserker-movement': {
    key: 'viking-berserker-movement',
    label: 'Viking Berserker Movement Style',
    description: 'Räjähtäviin sisääntuloihin, raskaaseen eteenpäin paineeseen, sivuttaisliikkeeseen, häkin katkaisuun, aggressiivisiin kulmiin ja hallittuun palautumiseen perustuva liiketyyli. Ei anna ilmaisia taitobonuksia.',
    aiBias: { pressure: 0.22, counter: 0.08, distance: -0.1, lateral: 0.16, pocket: 0.12, kicking: -0.04, clinch: 0.1 },
  },
};

interface CoreRatingsLike {
  striking: number;
  grappling: number;
  wrestling: number;
  submissions: number;
  cardio: number;
  durability: number;
}

interface TendenciesLike {
  pressure?: number;
  counter?: number;
  range?: number;
  pocket?: number;
  kicking?: number;
  clinch?: number;
  takedownEntry?: number;
  topControl?: number;
  submissionHunt?: number;
  scramble?: number;
  pace?: number;
}

export interface SubAttributeDerivationInput {
  id?: FighterId | string;
  ratings: CoreRatingsLike;
  tendencies?: TendenciesLike;
  fightingBackground?: FightingBackgroundId | null;
  preferredStyle?: FightingStyleProfileKey | null;
  build?: BuildType | null;
  stance?: 'orthodox' | 'southpaw' | 'switch' | null;
  ageAtSnapshot?: number | null;
  record?: { wins: number; losses: number } | null;
  reachIn?: number | null;
  heightIn?: number | null;
}

/** Deterministic signed integer noise in [-1, 1] keyed to fighter id + attribute key. */
function detNoise(seed: number, salt: string): number {
  const h = hashString(`${seed}:${salt}`);
  // Centered triangular-like distribution so extremes stay rare and meaningful.
  const u1 = ((h & 0xffff) / 0xffff) * 2 - 1;
  const u2 = (((h >>> 16) & 0xffff) / 0xffff) * 2 - 1;
  return (u1 + u2) * 0.5;
}

/**
 * Generates background-aware, individualized initial values for the 14 detailed attributes.
 * Centered tightly around the fighter's core ratings so average Ovr does not inflate or deflate.
 */
export function deriveSubAttributes(input: SubAttributeDerivationInput, seedOverride?: number): SubAttributes {
  const r = input.ratings;
  const t = input.tendencies ?? {};
  const bg = input.fightingBackground ?? null;
  const seed = seedOverride ?? hashString(String(input.id ?? 'default-fighter'));
  const fights = Math.max(0, (input.record?.wins ?? 0) + (input.record?.losses ?? 0));
  const age = input.ageAtSnapshot ?? 26;
  const expBonus = clamp((fights - 6) * 0.25, -2.5, 4.5);
  const youthSpeed = clamp((27 - age) * 0.35, -3.5, 3.0);
  const powerBuild = input.build === 'powerful' || input.build === 'stocky' || input.build === 'heavy-frame' ? 2.5 : input.build === 'long' || input.build === 'rangy' ? -1.5 : 0;
  const reachFactor = input.reachIn && input.heightIn ? clamp((input.reachIn - input.heightIn) * 0.35, -2, 2.5) : 0;

  // Individualized stylistic leanings so two fighters with the exact same background differ cleanly.
  const bjjBottomVsTop = detNoise(seed, 'bjj-split');
  const strikeSpeedVsPower = detNoise(seed, 'strike-split');

  const bias: Partial<Record<SubAttributeKey, number>> = {};
  const addBias = (k: SubAttributeKey, v: number) => {
    bias[k] = (bias[k] ?? 0) + v;
  };

  if (bg === 'boxing') {
    addBias('accuracy', 3);
    addBias('speed', 2);
    addBias('footwork', 2);
    addBias('timing', 2);
    addBias('reaction', 1.5);
    addBias('bottomGame', -2.5);
    addBias('topControl', -1.5);
  } else if (bg === 'kickboxing' || bg === 'dutch-kickboxing') {
    addBias('speed', 2);
    addBias('footwork', 2.5);
    addBias('timing', 2);
    addBias('balance', 1.5);
    addBias('takedownDefense', -1);
    addBias('topControl', -1.5);
  } else if (bg === 'muay-thai') {
    addBias('power', 2.5);
    addBias('clinchControl', 3.5);
    addBias('balance', 2.5);
    addBias('composure', 1.5);
    addBias('bottomGame', -2);
  } else if (bg === 'wrestling' || bg === 'freestyle-wrestling' || bg === 'greco-roman-wrestling' || bg === 'catch-wrestling') {
    addBias('takedownDefense', 3.5);
    addBias('topControl', 3);
    addBias('clinchControl', 2.5);
    addBias('balance', 2.5);
    addBias('submissionDefense', 1);
    addBias('footwork', -1.5);
    addBias('accuracy', -1.5);
  } else if (bg === 'bjj') {
    // Two BJJ fighters diverge naturally between guard players and top-pressure passers.
    addBias('bottomGame', 3.5 + bjjBottomVsTop * 3.5);
    addBias('topControl', 1.5 - bjjBottomVsTop * 3.5);
    addBias('submissionDefense', 3);
    addBias('composure', 1.5);
    addBias('power', -2);
    addBias('footwork', -1.5);
  } else if (bg === 'sambo' || bg === 'combat-sambo') {
    addBias('topControl', 2.5);
    addBias('clinchControl', 2);
    addBias('balance', 2);
    addBias('submissionDefense', 2);
    addBias('timing', 1);
  } else if (bg === 'judo') {
    addBias('clinchControl', 3.5);
    addBias('balance', 3.5);
    addBias('topControl', 2);
    addBias('takedownDefense', 1.5);
    addBias('footwork', -1.5);
  } else if (bg === 'karate' || bg === 'taekwondo') {
    addBias('speed', 3);
    addBias('footwork', 3);
    addBias('timing', 2.5);
    addBias('reaction', 2);
    addBias('clinchControl', -2);
    addBias('topControl', -2);
  } else if (bg === 'mma') {
    addBias('fightIq', 2);
    addBias('takedownDefense', 1);
    addBias('clinchControl', 1);
    addBias('timing', 1);
  } else if (bg === 'jkd') {
    // Modest, balanced JKD leanings (never overpowering): timing, speed, accuracy, footwork, reaction, fight IQ.
    addBias('timing', 2.5);
    addBias('speed', 2);
    addBias('accuracy', 2);
    addBias('footwork', 2);
    addBias('reaction', 2);
    addBias('fightIq', 1.5);
    addBias('topControl', -2);
    addBias('bottomGame', -1.5);
  } else if (bg === 'stockton-pressure') {
    // High composure, balance, guard/bottom game and accuracy balanced by modest power and TDD.
    addBias('composure', 3.5);
    addBias('balance', 2.5);
    addBias('bottomGame', 2.5);
    addBias('clinchControl', 1.5);
    addBias('submissionDefense', 2);
    addBias('accuracy', 1.5);
    addBias('power', -2.5);
    addBias('takedownDefense', -2);
    addBias('speed', -1);
  }

  // Tendency nudges keep sub-attributes faithful to how the fighter actually fights.
  const tCounter = ((t.counter ?? 0.5) - 0.5) * 6;
  const tPressure = ((t.pressure ?? 0.5) - 0.5) * 6;
  const tRange = ((t.range ?? 0.5) - 0.5) * 6;
  const tClinch = ((t.clinch ?? 0.5) - 0.5) * 6;
  const tTop = ((t.topControl ?? 0.5) - 0.5) * 6;
  const tSub = ((t.submissionHunt ?? 0.5) - 0.5) * 5;
  const tScramble = ((t.scramble ?? 0.5) - 0.5) * 5;

  const baseValues: Record<SubAttributeKey, number> = {
    speed: r.striking * 0.62 + r.cardio * 0.38 + youthSpeed + strikeSpeedVsPower * 3.5 + tRange * 0.4,
    accuracy: r.striking * 0.8 + r.cardio * 0.2 + expBonus * 0.6 + tCounter * 0.6,
    power: r.striking * 0.72 + r.durability * 0.28 + powerBuild - strikeSpeedVsPower * 3.5 + tPressure * 0.4,
    timing: r.striking * 0.56 + r.wrestling * 0.24 + r.cardio * 0.2 + expBonus * 0.8 + tCounter * 0.8,
    footwork: r.striking * 0.55 + r.cardio * 0.45 + youthSpeed * 0.6 + tRange * 0.8 - tPressure * 0.3 + reachFactor * 0.4,
    fightIq: (r.striking + r.grappling + r.wrestling + r.submissions) * 0.21 + r.cardio * 0.16 + expBonus * 1.1,
    reaction: r.striking * 0.5 + r.durability * 0.22 + r.cardio * 0.28 + youthSpeed * 0.7 + tCounter * 0.7,
    composure: r.durability * 0.44 + r.cardio * 0.36 + r.striking * 0.2 + expBonus * 1.0,
    balance: r.wrestling * 0.5 + r.grappling * 0.28 + r.durability * 0.22 + tScramble * 0.5,
    takedownDefense: r.wrestling * 0.68 + r.grappling * 0.2 + r.durability * 0.12 + tScramble * 0.4,
    clinchControl: r.wrestling * 0.44 + r.grappling * 0.32 + r.durability * 0.24 + tClinch * 0.8,
    topControl: r.grappling * 0.54 + r.wrestling * 0.38 + r.cardio * 0.08 + tTop * 0.8,
    bottomGame: r.submissions * 0.52 + r.grappling * 0.42 + r.cardio * 0.06 + tSub * 0.6,
    submissionDefense: r.submissions * 0.42 + r.grappling * 0.42 + r.wrestling * 0.16,
  };

  const out = {} as SubAttributes;
  for (const k of SUB_ATTRIBUTE_KEYS) {
    const raw = baseValues[k] + (bias[k] ?? 0) + detNoise(seed, k) * 6.5;
    out[k] = Math.round(clamp(raw, 15, 90));
  }
  return out;
}

/** Ensures a fighter always has all 14 sub-attributes on read. */
export function ensureSubAttributes(fighter: SubAttributeDerivationInput & { subAttributes?: SubAttributes }): SubAttributes {
  if (fighter.subAttributes) return fighter.subAttributes;
  return deriveSubAttributes(fighter);
}

/** Assigns a movement style matching the fighter's tendencies, background, and stance. */
export function deriveMovementStyle(input: SubAttributeDerivationInput): MovementStyle {
  const t = input.tendencies ?? {};
  const pressure = t.pressure ?? 0.5;
  const counter = t.counter ?? 0.5;
  const range = t.range ?? 0.5;
  const pocket = t.pocket ?? 0.5;
  const kicking = t.kicking ?? 0.5;
  const scramble = t.scramble ?? 0.5;
  const stance = input.stance ?? 'orthodox';
  const bg = input.fightingBackground ?? null;
  const style = input.preferredStyle ?? null;

  if (stance === 'switch') return 'stance-switcher';
  if (bg === 'jkd') return 'jkd-intercepting';
  if (bg === 'stockton-pressure') return 'stockton-pressure-movement';
  if (bg === 'viking-berserker') return 'viking-berserker-movement';
  if (style === 'technical-counter' || counter >= 0.68) return 'counter-striker';
  if (bg === 'karate' || bg === 'taekwondo' || (range >= 0.66 && kicking >= 0.6)) return 'mobile-outfighter';
  if (style === 'pressure-knockout' || (pressure >= 0.68 && pocket >= 0.62)) return 'forward-pressure';
  if (bg === 'muay-thai' && pressure >= 0.54 && range < 0.55) return 'stationary-pressure';
  if (style === 'boxer' && scramble >= 0.58) return 'angle-fighter';
  if (range >= 0.6 && pressure < 0.55) return 'lateral-mover';

  const seed = hashString(`move:${input.id ?? 'x'}`);
  if (pressure >= 0.6) return seed % 2 === 0 ? 'forward-pressure' : 'stationary-pressure';
  if (counter >= 0.56) return seed % 2 === 0 ? 'counter-striker' : 'angle-fighter';
  return MOVEMENT_STYLES[seed % MOVEMENT_STYLES.length];
}

export interface FullAttributeWeights {
  // 6 core ratings
  striking: number;
  grappling: number;
  wrestling: number;
  submissions: number;
  cardio: number;
  durability: number;
  // 14 detailed attributes
  speed: number;
  accuracy: number;
  power: number;
  timing: number;
  footwork: number;
  fightIq: number;
  reaction: number;
  composure: number;
  balance: number;
  takedownDefense: number;
  clinchControl: number;
  topControl: number;
  bottomGame: number;
  submissionDefense: number;
}

/**
 * Style-specific weights across all 20 attributes.
 * Every profile sums strictly to 1.0 so average Ovr stays centered on the exact same scale
 * as the historical 6-rating mean and growth pace never accelerates artificially.
 */
const DEFAULT_WEIGHTS: FullAttributeWeights = {
  // Core 6 (0.48)
  striking: 0.09,
  grappling: 0.09,
  wrestling: 0.08,
  submissions: 0.07,
  cardio: 0.08,
  durability: 0.07,
  // Sub 14 (0.52)
  speed: 0.04,
  accuracy: 0.04,
  power: 0.035,
  timing: 0.04,
  footwork: 0.035,
  fightIq: 0.05,
  reaction: 0.04,
  composure: 0.04,
  balance: 0.035,
  takedownDefense: 0.04,
  clinchControl: 0.03,
  topControl: 0.035,
  bottomGame: 0.03,
  submissionDefense: 0.03,
};

export const STYLE_OVR_WEIGHTS: Record<FightingStyleProfileKey, FullAttributeWeights> = {
  'well-rounded': DEFAULT_WEIGHTS,
  'pressure-knockout': {
    striking: 0.14, grappling: 0.06, wrestling: 0.06, submissions: 0.03, cardio: 0.08, durability: 0.11,
    speed: 0.045, accuracy: 0.045, power: 0.07, timing: 0.045, footwork: 0.035, fightIq: 0.04, reaction: 0.045, composure: 0.045,
    balance: 0.03, takedownDefense: 0.05, clinchControl: 0.025, topControl: 0.015, bottomGame: 0.01, submissionDefense: 0.02,
  },
  'technical-counter': {
    striking: 0.14, grappling: 0.06, wrestling: 0.06, submissions: 0.04, cardio: 0.09, durability: 0.07,
    speed: 0.05, accuracy: 0.06, power: 0.03, timing: 0.065, footwork: 0.06, fightIq: 0.065, reaction: 0.06, composure: 0.045,
    balance: 0.03, takedownDefense: 0.04, clinchControl: 0.01, topControl: 0.01, bottomGame: 0.005, submissionDefense: 0.01,
  },
  'elite-wrestler': {
    striking: 0.06, grappling: 0.12, wrestling: 0.15, submissions: 0.04, cardio: 0.10, durability: 0.07,
    speed: 0.025, accuracy: 0.02, power: 0.025, timing: 0.03, footwork: 0.02, fightIq: 0.045, reaction: 0.03, composure: 0.035,
    balance: 0.05, takedownDefense: 0.05, clinchControl: 0.05, topControl: 0.05, bottomGame: 0.01, submissionDefense: 0.02,
  },
  'bjj-finisher': {
    striking: 0.05, grappling: 0.13, wrestling: 0.07, submissions: 0.15, cardio: 0.08, durability: 0.06,
    speed: 0.02, accuracy: 0.02, power: 0.015, timing: 0.035, footwork: 0.02, fightIq: 0.05, reaction: 0.025, composure: 0.045,
    balance: 0.03, takedownDefense: 0.02, clinchControl: 0.025, topControl: 0.045, bottomGame: 0.065, submissionDefense: 0.045,
  },
  'cardio-pressure': {
    striking: 0.09, grappling: 0.09, wrestling: 0.09, submissions: 0.05, cardio: 0.13, durability: 0.09,
    speed: 0.035, accuracy: 0.03, power: 0.02, timing: 0.03, footwork: 0.04, fightIq: 0.045, reaction: 0.03, composure: 0.05,
    balance: 0.035, takedownDefense: 0.04, clinchControl: 0.04, topControl: 0.03, bottomGame: 0.015, submissionDefense: 0.02,
  },
  'muay-thai': {
    striking: 0.14, grappling: 0.06, wrestling: 0.06, submissions: 0.03, cardio: 0.09, durability: 0.10,
    speed: 0.035, accuracy: 0.045, power: 0.055, timing: 0.045, footwork: 0.03, fightIq: 0.045, reaction: 0.04, composure: 0.045,
    balance: 0.045, takedownDefense: 0.045, clinchControl: 0.055, topControl: 0.015, bottomGame: 0.005, submissionDefense: 0.015,
  },
  kickboxer: {
    striking: 0.15, grappling: 0.05, wrestling: 0.05, submissions: 0.03, cardio: 0.10, durability: 0.08,
    speed: 0.055, accuracy: 0.055, power: 0.045, timing: 0.055, footwork: 0.06, fightIq: 0.05, reaction: 0.05, composure: 0.04,
    balance: 0.04, takedownDefense: 0.045, clinchControl: 0.015, topControl: 0.01, bottomGame: 0.005, submissionDefense: 0.015,
  },
  boxer: {
    striking: 0.15, grappling: 0.05, wrestling: 0.05, submissions: 0.03, cardio: 0.09, durability: 0.09,
    speed: 0.06, accuracy: 0.065, power: 0.05, timing: 0.055, footwork: 0.055, fightIq: 0.05, reaction: 0.055, composure: 0.04,
    balance: 0.03, takedownDefense: 0.045, clinchControl: 0.015, topControl: 0.005, bottomGame: 0.005, submissionDefense: 0.01,
  },
};

function inferStyleKeyForWeights(input: SubAttributeDerivationInput): FightingStyleProfileKey {
  if (input.preferredStyle && STYLE_OVR_WEIGHTS[input.preferredStyle]) return input.preferredStyle;
  const bg = input.fightingBackground;
  if (bg === 'boxing') return 'boxer';
  if (bg === 'jkd') return 'technical-counter';
  if (bg === 'stockton-pressure') return 'cardio-pressure';
  if (bg === 'kickboxing' || bg === 'dutch-kickboxing' || bg === 'karate' || bg === 'taekwondo') return 'kickboxer';
  if (bg === 'muay-thai') return 'muay-thai';
  if (bg === 'wrestling' || bg === 'freestyle-wrestling' || bg === 'greco-roman-wrestling' || bg === 'catch-wrestling' || bg === 'sambo' || bg === 'combat-sambo' || bg === 'judo') return 'elite-wrestler';
  if (bg === 'bjj') return 'bjj-finisher';

  const r = input.ratings;
  const t = input.tendencies ?? {};
  const best = Math.max(r.striking, r.wrestling, r.submissions, r.grappling);
  if (r.striking >= best - 2 && (t.counter ?? 0) >= 0.62) return 'technical-counter';
  if (r.striking >= best - 2 && (t.pressure ?? 0) >= 0.62) return 'pressure-knockout';
  if (r.wrestling >= best - 2 && r.wrestling > r.striking + 4) return 'elite-wrestler';
  if (r.submissions >= best - 2 && r.submissions > r.striking + 4) return 'bjj-finisher';
  if (r.cardio >= best - 1 && (t.pace ?? 0) >= 0.62) return 'cardio-pressure';
  return 'well-rounded';
}

/** Style-weighted 20-attribute Ovr calculation (raw float). */
export function weightedOvrRaw(
  ratings: CoreRatingsLike,
  sub: SubAttributes,
  styleKey: FightingStyleProfileKey = 'well-rounded'
): number {
  const w = STYLE_OVR_WEIGHTS[styleKey] ?? DEFAULT_WEIGHTS;
  let total =
    ratings.striking * w.striking +
    ratings.grappling * w.grappling +
    ratings.wrestling * w.wrestling +
    ratings.submissions * w.submissions +
    ratings.cardio * w.cardio +
    ratings.durability * w.durability;
  let weightSum = w.striking + w.grappling + w.wrestling + w.submissions + w.cardio + w.durability;

  for (const k of SUB_ATTRIBUTE_KEYS) {
    total += sub[k] * w[k];
    weightSum += w[k];
  }
  return weightSum > 0 ? total / weightSum : total;
}

/** Full 20-attribute style-weighted Ovr (raw) for a Fighter object. */
export function fighterOvrRaw(fighter: SubAttributeDerivationInput & { subAttributes?: SubAttributes }): number {
  const sub = ensureSubAttributes(fighter);
  const styleKey = inferStyleKeyForWeights(fighter);
  return weightedOvrRaw(fighter.ratings, sub, styleKey);
}

/** Full 20-attribute style-weighted Ovr (rounded display integer) for a Fighter object. */
export function fighterOvrDisplayed(fighter: SubAttributeDerivationInput & { subAttributes?: SubAttributes }): number {
  return Math.round(fighterOvrRaw(fighter));
}

/**
 * Maps each existing training focus to the specific detailed sub-attributes it trains.
 * Weights control relative share of the training session delta.
 */
export const SUB_ATTRIBUTE_TRAINING_MAP: Record<string, Partial<Record<SubAttributeKey, number>>> = {
  striking: { speed: 0.25, accuracy: 0.3, power: 0.2, timing: 0.25, footwork: 0.2 },
  grappling: { topControl: 0.35, bottomGame: 0.3, clinchControl: 0.2, submissionDefense: 0.15 },
  wrestling: { takedownDefense: 0.35, balance: 0.3, clinchControl: 0.35, topControl: 0.15 },
  submissions: { bottomGame: 0.4, submissionDefense: 0.35, topControl: 0.25, timing: 0.1 },
  cardio: { speed: 0.2, footwork: 0.25, composure: 0.25, balance: 0.15 },
  durability: { composure: 0.35, balance: 0.3, power: 0.2, reaction: 0.15 },
  sparring: { fightIq: 0.35, reaction: 0.35, composure: 0.3, timing: 0.25 },
  balanced: {
    fightIq: 0.18,
    reaction: 0.14,
    timing: 0.14,
    takedownDefense: 0.14,
    footwork: 0.12,
    balance: 0.12,
    composure: 0.12,
  },
  'game-plan': { fightIq: 0.45, timing: 0.25, reaction: 0.2, composure: 0.2 },
  conditioning: { footwork: 0.25, speed: 0.2, balance: 0.2, composure: 0.2 },
  recovery: {},
};

/**
 * Realistic style matchup interaction deltas between two fighters (subtle, never guaranteed).
 */
export interface MatchupEdge {
  strikingEdge: number;
  takedownEdge: number;
  clinchEdge: number;
  groundEdge: number;
  note: string | null;
}

export function styleMatchupEdge(
  attackerStyle: FightingStyleProfileKey,
  defenderStyle: FightingStyleProfileKey,
  attackerSub: SubAttributes,
  defenderSub: SubAttributes
): MatchupEdge {
  let strikingEdge = 0;
  let takedownEdge = 0;
  let clinchEdge = 0;
  let groundEdge = 0;
  let note: string | null = null;

  const isLongRange = (s: FightingStyleProfileKey) => s === 'kickboxer' || s === 'technical-counter';
  const isPressure = (s: FightingStyleProfileKey) => s === 'pressure-knockout' || s === 'cardio-pressure';

  // Wrestler vs long-range kickboxer: level changes threaten long kickers, but range disrupts entries.
  if (attackerStyle === 'elite-wrestler' && isLongRange(defenderStyle)) {
    takedownEdge += 0.04;
    strikingEdge -= 0.03;
    note = 'Wrestler aims to collapse distance against a long-range striker.';
  } else if (isLongRange(attackerStyle) && defenderStyle === 'elite-wrestler') {
    strikingEdge += 0.03;
    note = 'Long-range kicker tries to punish takedown entries with distance strikes.';
  }

  // Counter-striker vs aggressive pressure fighter.
  if (attackerStyle === 'technical-counter' && isPressure(defenderStyle)) {
    strikingEdge += 0.045 * clamp((attackerSub.timing + attackerSub.reaction - 100) / 80 + 0.5, 0.3, 1.3);
    note = 'Counter striker looks to intercept aggressive entries.';
  } else if (isPressure(attackerStyle) && defenderStyle === 'technical-counter') {
    clinchEdge += 0.025;
  }

  // Clinch fighter (Muay Thai) vs outfighter (kickboxer/boxer).
  if (attackerStyle === 'muay-thai' && (defenderStyle === 'boxer' || defenderStyle === 'kickboxer')) {
    clinchEdge += 0.045;
    note = 'Muay Thai fighter hunts the clinch to smother boxing/kicking rhythm.';
  }

  // Dangerous guard player vs wrestler with modest top control.
  if (attackerStyle === 'bjj-finisher' && defenderStyle === 'elite-wrestler' && defenderSub.topControl < attackerSub.bottomGame) {
    groundEdge += 0.045;
    note = 'Guard specialist threatens sweeps and submissions against looser top control.';
  }

  return { strikingEdge, takedownEdge, clinchEdge, groundEdge, note };
}
