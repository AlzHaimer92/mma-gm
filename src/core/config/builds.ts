import type { BuildType } from '../types/common';
import type { SubmissionName } from '../types/fight';
import type { RatingKey } from '../types/fighter';
import type { GroundPosition } from '../sim/state';

/**
 * Builds are not cosmetic labels and none of them is strictly better than another.
 * Every entry that grants an advantage pays for it somewhere else. The engine reads
 * these values for reach generation, healthy walking weight, cut difficulty, leverage,
 * damage, durability tendencies, takedown mechanics and development curves.
 */
export interface BuildProfile {
  id: BuildType;
  label: string;
  description: string;
  /** Height offset in inches against the division mean. */
  heightOffset: number;
  /** Reach offset in inches against the fighter's own height. */
  reachOverHeight: number;
  /** Walking weight above the division limit, offset against the division typical. */
  walkAroundOffset: number;
  /** Multiplier on weight cut difficulty. Above one is a harder cut. */
  cutDifficulty: number;
  /** Multiplier on strike damage output. Leverage and mass. */
  leverage: number;
  /** Multiplier on stamina costs. Above one tires faster. */
  fatigue: number;
  /** Generation bias applied to each rating at creation, in rating points. */
  ratingBias: Partial<Record<RatingKey, number>>;
  /** Multiplier on takedown entry effectiveness. Lower centre of gravity helps. */
  takedownLeverage: number;
  /** Multiplier on the rate of age related decline. */
  agingRate: number;
}

export const BUILDS: Record<BuildType, BuildProfile> = {
  compact: {
    id: 'compact',
    label: 'Compact',
    description: 'Short levers and a low centre of gravity. Easy cut and strong engine, but gives up range in every striking exchange.',
    heightOffset: -1.6,
    reachOverHeight: 0.4,
    walkAroundOffset: -3,
    cutDifficulty: 0.82,
    leverage: 0.93,
    fatigue: 0.93,
    ratingBias: { cardio: 3, wrestling: 2, striking: -2, grappling: 1 },
    takedownLeverage: 1.09,
    agingRate: 0.97,
  },
  stocky: {
    id: 'stocky',
    label: 'Stocky',
    description: 'Thick through the trunk. Hard to move and hits heavy up close, but the cut is rough and the gas tank suffers.',
    heightOffset: -1.2,
    reachOverHeight: 0.2,
    walkAroundOffset: 3,
    cutDifficulty: 1.16,
    leverage: 1.06,
    fatigue: 1.07,
    ratingBias: { durability: 3, wrestling: 2, cardio: -3, striking: -1 },
    takedownLeverage: 1.06,
    agingRate: 1.02,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    description: 'No pronounced strength and no pronounced weakness. The most forgiving frame to develop.',
    heightOffset: 0,
    reachOverHeight: 1.8,
    walkAroundOffset: 0,
    cutDifficulty: 1.0,
    leverage: 1.0,
    fatigue: 1.0,
    ratingBias: {},
    takedownLeverage: 1.0,
    agingRate: 1.0,
  },
  athletic: {
    id: 'athletic',
    label: 'Athletic',
    description: 'Explosive and quick to recover. Trades some absorbed punishment tolerance for speed of movement.',
    heightOffset: 0.3,
    reachOverHeight: 2.0,
    walkAroundOffset: -1,
    cutDifficulty: 0.94,
    leverage: 1.0,
    fatigue: 0.95,
    ratingBias: { cardio: 3, wrestling: 2, durability: -3 },
    takedownLeverage: 1.04,
    agingRate: 1.05,
  },
  long: {
    id: 'long',
    label: 'Long',
    description: 'Tall with proportional reach. Owns the outside, but is easier to take down and to hurt to the body.',
    heightOffset: 1.7,
    reachOverHeight: 2.4,
    walkAroundOffset: 1,
    cutDifficulty: 1.08,
    leverage: 1.02,
    fatigue: 1.02,
    ratingBias: { striking: 3, wrestling: -3, durability: -1 },
    takedownLeverage: 0.92,
    agingRate: 1.0,
  },
  rangy: {
    id: 'rangy',
    label: 'Rangy',
    description: 'Extreme reach for the division. Dominates at distance and struggles badly once the range is closed.',
    heightOffset: 2.2,
    reachOverHeight: 4.2,
    walkAroundOffset: 0,
    cutDifficulty: 1.05,
    leverage: 1.04,
    fatigue: 1.03,
    ratingBias: { striking: 5, grappling: -3, wrestling: -3, durability: -2 },
    takedownLeverage: 0.87,
    agingRate: 1.0,
  },
  supple: {
    id: 'supple',
    label: 'Supple',
    description:
      'Unusually flexible hips, spine and shoulders. Creates dangerous submission angles, improves triangle setups and guard retention, and makes escapes from compromised positions easier. Flexibility alone does not guarantee submission success.',
    heightOffset: 1.5,
    reachOverHeight: 2.3,
    walkAroundOffset: -2,
    cutDifficulty: 0.94,
    leverage: 0.96,
    fatigue: 0.98,
    ratingBias: { submissions: 3, grappling: 2, wrestling: -2, durability: -2 },
    takedownLeverage: 0.93,
    agingRate: 1.03,
  },
  powerful: {
    id: 'powerful',
    label: 'Powerful',
    description: 'Heavy musculature. Ends fights with one shot and pays for it in the later rounds.',
    heightOffset: -0.3,
    reachOverHeight: 1.6,
    walkAroundOffset: 4,
    cutDifficulty: 1.2,
    leverage: 1.13,
    fatigue: 1.12,
    ratingBias: { striking: 2, durability: 2, cardio: -5 },
    takedownLeverage: 1.02,
    agingRate: 1.06,
  },
  'heavy-frame': {
    id: 'heavy-frame',
    label: 'Heavy frame',
    description: 'Oversized for the division. Absorbs punishment and generates force, but the cut is brutal and the tank is small.',
    heightOffset: 1.0,
    reachOverHeight: 2.2,
    walkAroundOffset: 8,
    cutDifficulty: 1.35,
    leverage: 1.16,
    fatigue: 1.18,
    ratingBias: { durability: 5, striking: 1, cardio: -6, grappling: -1 },
    takedownLeverage: 0.96,
    agingRate: 1.08,
  },
};

export const BUILD_LIST: BuildProfile[] = Object.values(BUILDS);

/** Infers the most plausible build from sourced height, reach and weight. */
export function inferBuild(
  heightIn: number | null,
  reachIn: number | null,
  divisionMeanHeight: number
): BuildType {
  if (heightIn === null) return 'balanced';
  const heightDelta = heightIn - divisionMeanHeight;
  const reachDelta = reachIn === null ? 1.8 : reachIn - heightIn;

  if (reachDelta >= 3.6 && heightDelta >= 1) return 'rangy';
  if (heightDelta >= 1.5) return 'long';
  if (heightDelta <= -1.8 && reachDelta <= 1) return 'compact';
  if (heightDelta <= -1) return 'stocky';
  if (reachDelta >= 2.6) return 'long';
  if (heightDelta >= 0.8) return 'athletic';
  return 'balanced';
}

// ---------------------------------------------------------------------------
// Biomechanical ground flexibility modifiers (active for 'supple' only)
// ---------------------------------------------------------------------------

/**
 * Guard retention bonus in rating points when defending a pass attempt on the ground.
 * Returns 0 for every build other than 'supple'.
 */
export function buildGuardRetentionBonus(build: BuildType, ground: GroundPosition): number {
  if (build !== 'supple') return 0;
  if (ground === 'guard') return 3.5;
  if (ground === 'half-guard') return 2.0;
  return 0;
}

/**
 * Bonus in rating points when attempting to escape a compromised ground position.
 * Returns 0 for every build other than 'supple'.
 */
export function buildEscapeBonus(build: BuildType, ground: GroundPosition): number {
  if (build !== 'supple') return 0;
  if (ground === 'mount' || ground === 'side-control' || ground === 'back' || ground === 'turtle' || ground === 'half-guard') {
    return 3.5;
  }
  if (ground === 'guard') return 2.0;
  return 0;
}

/**
 * Situational offensive setup bonus for submissions where hip, leg, or spine mobility
 * genuinely improves angles. Never a flat bonus to all submissions; heel hooks and other
 * leg locks receive 0 automatic bonus.
 */
export function buildSubmissionSetupBonus(
  build: BuildType,
  name: SubmissionName,
  ctx: { zone: 'standing' | 'clinch' | 'ground'; ground: GroundPosition; isController: boolean }
): number {
  if (build !== 'supple') return 0;
  const fromBottomGuard = ctx.zone === 'ground' && ctx.ground === 'guard' && !ctx.isController;
  switch (name) {
    case 'triangle-choke':
      if (fromBottomGuard) return 4.0;
      if (ctx.zone === 'ground' && ctx.ground === 'mount' && ctx.isController) return 2.0;
      return 0;
    case 'omoplata':
      return fromBottomGuard ? 4.5 : 0;
    case 'armbar':
      if (ctx.zone === 'ground' && (fromBottomGuard || ((ctx.ground === 'mount' || ctx.ground === 'back') && ctx.isController))) {
        return 2.5;
      }
      return 0;
    case 'guillotine':
      if (ctx.zone === 'clinch' || (ctx.zone === 'ground' && (ctx.ground === 'guard' || ctx.ground === 'scramble'))) {
        return 1.0;
      }
      return 0;
    case 'twister':
      return ctx.zone === 'ground' && ctx.ground === 'back' && ctx.isController ? 1.0 : 0;
    // Heel hooks, other leg locks, and upper-body/pressure submissions gain no automatic flexibility bonus.
    default:
      return 0;
  }
}

/**
 * Situational defensive bonus against submissions where joint or spine range of motion
 * genuinely buys escape room. Blood chokes and leg locks (incl. heel hook) receive 0.
 */
export function buildSubmissionDefenseBonus(build: BuildType, name: SubmissionName): number {
  if (build !== 'supple') return 0;
  switch (name) {
    case 'kimura':
    case 'americana':
    case 'omoplata':
      return 3.5;
    case 'twister':
      return 3.0;
    case 'armbar':
      return 2.0;
    case 'neck-crank':
      return 1.5;
    // Blood chokes and leg locks (heel hook, kneebar, ankle lock, toe hold, calf slicer) receive 0.
    default:
      return 0;
  }
}

/**
 * Selection weight multiplier when choosing which submission to attempt from bottom guard.
 * Returns 1 for every build other than 'supple'.
 */
export function buildSubmissionPickWeight(
  build: BuildType,
  name: SubmissionName,
  fromBottomGuard: boolean
): number {
  if (build !== 'supple' || !fromBottomGuard) return 1;
  switch (name) {
    case 'omoplata':
      return 2.2;
    case 'triangle-choke':
      return 1.65;
    case 'armbar':
      return 1.3;
    default:
      return 1;
  }
}
