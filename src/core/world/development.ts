import { BUILDS } from '../config/builds';
import { clamp, percentile, Rng } from '../rng';
import { addDays, ageOn, type IsoDate } from '../types/common';
import { ovrDisplayed, ovrRaw, RATING_KEYS, type Fighter, type RatingKey, type Ratings } from '../types/fighter';
import {
  ensureSubAttributes,
  SUB_ATTRIBUTE_KEYS,
  SUB_ATTRIBUTE_TRAINING_MAP,
  type SubAttributeKey,
  type SubAttributes,
} from '../config/attributes';

/**
 * Aging and development.
 *
 * Development is weekly and driven by training input, individual profile, age, wear and
 * competition. Pot is never a force that pulls ratings upward: it is a projection
 * produced by running this same model forward many times.
 */

interface AgeCurve {
  /** Age at which this rating stops improving from age alone. */
  peak: number;
  /** How steeply this rating falls after the peak. */
  decline: number;
  /** How much of this rating is technique that survives athletic decline. */
  technical: number;
}

/**
 * Rating specific curves. Technique heavy ratings keep improving later and fall slower.
 * Explosive ratings peak earlier and fall faster.
 */
const AGE_CURVES: Record<RatingKey, AgeCurve> = {
  striking: { peak: 31, decline: 0.55, technical: 0.7 },
  grappling: { peak: 32, decline: 0.45, technical: 0.8 },
  wrestling: { peak: 28, decline: 0.95, technical: 0.45 },
  submissions: { peak: 33, decline: 0.35, technical: 0.9 },
  cardio: { peak: 28, decline: 0.9, technical: 0.25 },
  durability: { peak: 26, decline: 1.15, technical: 0.15 },
};

/** Base weekly rating movement at full training input and unlimited room. */
const BASE_WEEKLY_GAIN = 0.0425;

/** Base weekly decline at one year past the curve peak. */
const BASE_WEEKLY_DECLINE = 0.016;

export interface DevelopmentInput {
  /** Training quality for this week, 0 to 1. Zero means no training at all. */
  trainingQuality: number;
  /** How the week's work was split across the six areas. Values sum to one. */
  focus: Record<RatingKey, number>;
  /** Coaching quality available, 0 to 100. */
  coaching: number;
  /** Training partner quality by area, 0 to 100. */
  partners: Record<RatingKey, number>;
  /** Competitive activity in the last year, 0 to 1. Inactivity costs sharpness. */
  activity: number;
  /** Current Longevity, 0 to 100. */
  longevity: number;
  /** Difficulty multiplier on all gains. */
  difficultyScale: number;
  /** Injury restriction, 0 to 1, where 1 is unrestricted. */
  trainingCapacity: number;
}

export function evenFocus(): Record<RatingKey, number> {
  const f = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) f[k] = 1 / 6;
  return f;
}

function ageMultiplier(key: RatingKey, age: number, profile: Fighter['development']): number {
  const curve = AGE_CURVES[key];
  const peak = curve.peak + (profile.peakAge - 29.5);
  if (age <= peak) {
    // Growth capacity tapers as the peak approaches rather than stopping abruptly.
    const base = clamp(1 - Math.pow(clamp((age - 18) / Math.max(1, peak - 18), 0, 1), 1.85) * 0.68, 0.2, 1.05);
    // A teenager improves faster than anybody, while still taking multiple years to reach elite levels.
    const youth = age < 21 ? 1 + (21 - age) * 0.12 : 1;
    return base * youth;
  }
  // No hard age stop: older fighters can still sharpen technical areas slowly while physical traits fade.
  const yearsPast = age - peak;
  return clamp(curve.technical * 0.32 * Math.exp(-yearsPast * 0.11), 0.01, 0.28);
}

function declineMultiplier(
  key: RatingKey,
  age: number,
  profile: Fighter['development'],
  build: string,
  totalFights = 0,
  longevity = 80,
  injuryCount = 0,
  koLosses = 0
): number {
  const curve = AGE_CURVES[key];
  const peak = curve.peak + (profile.peakAge - 29.5);
  if (age <= peak) return 0;
  const yearsPast = age - peak;
  const buildAging = BUILDS[build as keyof typeof BUILDS]?.agingRate ?? 1;
  // Individualized fight wear, injuries, KO history, and longevity shape each fighter's decline curve.
  const mileageFactor = 1 + clamp((totalFights - 14) * 0.014, 0, 0.38);
  const wearFactor = 1 + clamp((76 - longevity) / 125, -0.1, 0.45);
  const injuryFactor = 1 + clamp(injuryCount * 0.045 + koLosses * 0.06, 0, 0.42);
  const lateAccelerator = age >= 37 ? 1 + (age - 36) * 0.14 : 1;
  return yearsPast * curve.decline * profile.declineRate * buildAging * mileageFactor * wearFactor * injuryFactor * lateAccelerator;
}

/**
 * Advances training development. Returns the rating deltas rather than mutating, so
 * callers can log them into the fighter's rating history.
 *
 * The weeks parameter lets a projection walk a career in coarser steps. Deterministic
 * terms scale linearly with the number of weeks; the random term scales with the square
 * root, which is how the variance of a sum of independent weekly draws actually behaves.
 * A quarterly step therefore produces the same expected path and the same spread as
 * thirteen weekly steps, at a fraction of the cost.
 */
export function developWeek(
  fighter: Fighter,
  date: IsoDate,
  input: DevelopmentInput,
  rng: Rng,
  weeks = 1
): Partial<Record<RatingKey, number>> {
  const age = ageOn(fighter.birthDate, date) ?? fighter.ageAtSnapshot ?? 28;
  const profile = fighter.development;
  const deltas: Partial<Record<RatingKey, number>> = {};

  // Wear reduces the body's ability to convert work into improvement.
  const longevityFactor = clamp(0.45 + (input.longevity / 100) * 0.7, 0.3, 1.1);

  for (const key of RATING_KEYS) {
    const current = fighter.ratings[key];
    // Permanent Pot cap (when set) caps growth room but never stops physical aging decline.
    const ceiling =
      typeof fighter.fixedPot === 'number' && Number.isFinite(fighter.fixedPot)
        ? Math.min(profile.hiddenCeiling, fighter.fixedPot + 2)
        : profile.hiddenCeiling;
    const room = clamp((ceiling - current) / 22, -1, 1.25);
    const coachTerm = 0.42 + (input.coaching / 100) * 1.0;
    const partnerTerm = 0.5 + (input.partners[key] / 100) * 0.7;
    const focusTerm = input.focus[key] * 6;

    let delta = 0;

    const totalFights = fighter.record.wins + fighter.record.losses + fighter.record.draws;
    const experienceFactor = clamp(1 + Math.min(totalFights, 24) * 0.008, 1, 1.19);
    const highRatingTaper = current >= 74 ? clamp(1 - (current - 74) * 0.038, 0.25, 1) : 1;

    if (room > 0 && (typeof fighter.fixedPot !== 'number' || ovrRaw(fighter.ratings) < fighter.fixedPot)) {
      delta +=
        weeks *
        BASE_WEEKLY_GAIN *
        input.trainingQuality *
        input.trainingCapacity *
        focusTerm *
        profile.affinity[key] *
        profile.coachability *
        profile.growthRate *
        coachTerm *
        partnerTerm *
        ageMultiplier(key, age, profile) *
        room *
        longevityFactor *
        experienceFactor *
        highRatingTaper *
        input.difficultyScale;
    }

    const decline = declineMultiplier(
      key,
      age,
      profile,
      fighter.build,
      totalFights,
      input.longevity,
      fighter.injuries?.length ?? 0,
      fighter.methods?.koLosses ?? 0
    );
    if (decline > 0) {
      const curve = AGE_CURVES[key];
      // Technique holds up. Athletic qualities do not. Training slows decline, never
      // reverses it once the athletic component is gone.
      const trainingOffset = 1 - input.trainingQuality * input.trainingCapacity * 0.4;
      delta -= weeks * BASE_WEEKLY_DECLINE * decline * (1 - curve.technical * 0.55) * trainingOffset;
    }

    // Inactivity costs sharpness in the areas that need live repetition most.
    if (input.activity < 0.5) {
      delta -= weeks * (0.5 - input.activity) * 0.012 * (1 - AGE_CURVES[key].technical * 0.6);
    }

    // Accumulated damage pulls Durability and Cardio down independently of age.
    if (key === 'durability') delta -= weeks * (1 - input.longevity / 100) * 0.02;
    if (key === 'cardio') delta -= weeks * (1 - input.longevity / 100) * 0.012;

    delta += rng.normal(0, 0.03 * Math.sqrt(weeks));

    if (Math.abs(delta) > 0.0005) deltas[key] = delta;
  }

  return deltas;
}

export function applyDeltas(ratings: Ratings, deltas: Partial<Record<RatingKey, number>>): Ratings {
  const out = { ...ratings };
  for (const k of RATING_KEYS) {
    const d = deltas[k];
    if (d) out[k] = clamp(out[k] + d, 8, 99);
  }
  return out;
}

/**
 * Records a new career high in Ovr, if this is one.
 *
 * Called from every path that changes ratings. The peak used to be sampled only on fight nights,
 * so a fighter who improved in camp and then declined never had that improvement recorded, and
 * the figure the fighter page calls a career peak could sit below where the fighter stood at the
 * moment it was read.
 */
export function notePeakOvr(fighter: Fighter, date: IsoDate): void {
  const now = ovrDisplayed(fighter.ratings);
  if (now > fighter.peakOvr) {
    fighter.peakOvr = now;
    fighter.peakOvrDate = date;
  }
}

/**
 * Pot estimation.
 *
 * Runs the development model forward many times with independent random variation and
 * returns an optimistic percentile of the projected peak Ovr. Pot is therefore an
 * estimate produced by the same model that drives actual development, not a separate
 * hidden number that development chases.
 *
 * A fighter can fail to reach Pot, and can exceed it when the projection was pessimistic.
 */
export interface PotProjectionOptions {
  /** Weeks advanced per projection step. Larger is faster and slightly coarser. */
  stepWeeks?: number;
  /** Years of career to project. */
  horizonYears?: number;
  /** The difficulty's development rate as this fighter trains under it. One for the world. */
  difficultyScale?: number;
}

/**
 * The training quality a projected career averages, week in week out.
 *
 * A career is about nine weeks of ordinary gym time at 0.42 for every eight weeks of camp at
 * about 0.7, which blends to about 0.55, and the fights in between teach a little more than the
 * projection models directly. The projection used to train every week at camp level or better,
 * 0.6 to 1.0, so Pot assumed a career nobody lives and almost nobody reached it. The projection's
 * steps are two to thirteen weeks long, too coarse to switch between camp and gym time, so one
 * blended figure is applied to every step with a little spread between paths. Calibrated against
 * full simulated careers in the projection's own average room: about 28 percent of them finish
 * above Pot, which is what the default 72nd percentile setting promises.
 */
export const POT_TRAINING_QUALITY = 0.63;
export const POT_TRAINING_QUALITY_SPREAD = 0.05;

export function estimatePot(
  fighter: Fighter,
  date: IsoDate,
  paths: number,
  pctile: number,
  rng: Rng,
  opts: PotProjectionOptions = {}
): number {
  const age = ageOn(fighter.birthDate, date) ?? fighter.ageAtSnapshot ?? 28;
  const currentOvr = ovrRaw(fighter.ratings);
  const peaks: number[] = [];
  const focus = evenFocus();

  for (let p = 0; p < paths; p++) {
    // Each path draws its own plausible training environment and individual variation.
    const pathProfile: Fighter['development'] = {
      ...fighter.development,
      growthRate: clamp(fighter.development.growthRate * (0.75 + rng.next() * 0.55), 0.3, 2),
      declineRate: clamp(fighter.development.declineRate * (0.8 + rng.next() * 0.45), 0.3, 2),
      hiddenCeiling: clamp(fighter.development.hiddenCeiling + rng.normal(0, 3.5), currentOvr - 4, 99),
    };
    const simFighter: Fighter = { ...fighter, development: pathProfile, ratings: { ...fighter.ratings } };
    const input: DevelopmentInput = {
      trainingQuality: clamp(POT_TRAINING_QUALITY + (rng.next() * 2 - 1) * POT_TRAINING_QUALITY_SPREAD, 0, 1),
      focus,
      coaching: clamp(rng.normal(66, 12), 20, 96),
      partners: {
        striking: 66,
        grappling: 66,
        wrestling: 66,
        submissions: 66,
        cardio: 66,
        durability: 66,
      },
      activity: clamp(0.5 + rng.next() * 0.5, 0, 1),
      longevity: fighter.longevity,
      difficultyScale: opts.difficultyScale ?? 1,
      trainingCapacity: 1,
    };

    let peak = currentOvr;
    let simAge = age;
    // Twelve years forward is enough to cover any realistic career arc.
    const stepWeeks = Math.max(1, opts.stepWeeks ?? 4);
    const horizonYears = opts.horizonYears ?? 12;
    const steps = Math.ceil((52 * horizonYears) / stepWeeks);
    for (let step = 0; step < steps && simAge < 42; step++) {
      // Projected forward from the real date. It used to walk a fabricated calendar starting in
      // the year 2000, and `developWeek` derives age from the birth date whenever there is one,
      // so every real fighter was projected as a child: growth ran at its maximum and the aging
      // decline never applied at all. Every fighter now has a birth date (real ones an estimated
      // one), so the advancing simDate is what ages the copy; the snapshot age is still stepped for
      // a fighter with no birth date, who falls back to it.
      const simDate = addDays(date, step * stepWeeks * 7);
      simFighter.ageAtSnapshot = Math.floor(simAge);
      const deltas = developWeek(simFighter, simDate, input, rng, stepWeeks);
      simFighter.ratings = applyDeltas(simFighter.ratings, deltas);
      const ovr = ovrRaw(simFighter.ratings);
      if (ovr > peak) peak = ovr;
      simAge += stepWeeks / 52;
      // Wear accumulates slowly across a projected career.
      input.longevity = clamp(input.longevity - 0.035 * stepWeeks, 10, 100);
    }
    peaks.push(peak);
  }

  peaks.sort((a, b) => a - b);
  return clamp(Math.round(percentile(peaks, pctile)), Math.round(currentOvr), 99);
}

/** Confidence in a Pot estimate falls with how far the projection has to reach. */
export function potConfidenceFor(fighter: Fighter, date: IsoDate): Fighter['potConfidence'] {
  const age = ageOn(fighter.birthDate, date) ?? fighter.ageAtSnapshot ?? 28;
  const fights = fighter.ufcRecord.wins + fighter.ufcRecord.losses + fighter.ufcRecord.draws;
  if (age >= 33) return 'high';
  if (age >= 30 && fights >= 6) return 'high';
  if (age >= 28) return 'medium';
  if (fights >= 8) return 'medium';
  if (fights >= 3) return 'low';
  return 'very-low';
}

/**
 * Retirement model. Considers age, Longevity, mileage, injury history, KO wear, recent results,
 * ranking and morale. There is no forced retirement age: an elite, healthy veteran can continue
 * past 40, but most athletes retire in their mid-to-late thirties.
 */
export function retirementChance(fighter: Fighter, date: IsoDate): number {
  const age = ageOn(fighter.birthDate, date) ?? fighter.ageAtSnapshot ?? 28;
  if (age < 27) return 0;
  const totalFights = fighter.record.wins + fighter.record.losses + fighter.record.draws;
  const majorInjuries = (fighter.injuries ?? []).filter((i) => i.severity >= 3).length;
  const koLosses = fighter.methods?.koLosses ?? 0;
  let p = 0;
  if (age >= 31) p += Math.pow(clamp((age - 30) / 10, 0, 1.35), 2.1) * 0.36;
  if (age >= 38) p += (age - 37) * 0.14;
  if (age >= 40) p += (age - 39) * 0.18;
  p += clamp((55 - fighter.longevity) / 50, 0, 1) * 0.28;
  p += clamp((totalFights - 24) * 0.008, 0, 0.14);
  p += clamp(majorInjuries * 0.035 + koLosses * 0.03, 0, 0.18);
  p += clamp(fighter.lossStreak - 1, 0, 4) * 0.075;
  if (fighter.isChampion) p *= 0.28;
  else if (fighter.ranking !== null && fighter.ranking <= 5) p *= 0.52;
  else if (fighter.ranking === null) p *= 1.35;
  if (fighter.morale < 30) p *= 1.3;
  return clamp(p, 0, 0.88);
}

/**
 * Evaluates whether the game should present an optional retirement suggestion to a player fighter
 * after prolonged losses, severe mileage, or declining health. Never forces retirement.
 */
export function shouldSuggestPlayerRetirement(fighter: Fighter, date: IsoDate): string | null {
  if (fighter.retired) return null;
  const age = ageOn(fighter.birthDate, date) ?? fighter.ageAtSnapshot ?? 28;
  const majorInjuries = (fighter.injuries ?? []).filter((i) => i.severity >= 4).length;
  const koLosses = fighter.methods?.koLosses ?? 0;
  if (fighter.lossStreak >= 4 && (age >= 34 || fighter.longevity < 52)) {
    return `You have dropped ${fighter.lossStreak} straight fights at age ${age}. Your corner suggests weighing whether to keep pushing or hang up the gloves.`;
  }
  if (fighter.longevity < 32 && fighter.lossStreak >= 2) {
    return `Accumulated damage has taken a serious toll (Longevity ${Math.round(fighter.longevity)}). Your medical team recommends considering retirement.`;
  }
  if (age >= 39 && (fighter.lossStreak >= 2 || majorInjuries >= 3 || koLosses >= 5)) {
    return `At age ${age}, mileage and tough nights are starting to stack up. You may continue fighting, or retire on your own terms.`;
  }
  return null;
}

/** Snapshot of the six ratings for the fighter's rating history. */
export function ratingSnapshotFor(fighter: Fighter, date: IsoDate, reason: string) {
  return {
    date,
    ratings: { ...fighter.ratings },
    ovr: Math.round(ovrRaw(fighter.ratings)),
    pot: fighter.pot,
    longevity: fighter.longevity,
    reason,
  };
}

export const LEARNABLE_TECHNIQUES: { id: string; label: string; rating: RatingKey; minRating: number; discipline: string }[] = [
  { id: 'jab-cross-hook', label: 'Jab-Cross-Hook', rating: 'striking', minRating: 52, discipline: 'boxing' },
  { id: 'jab-low-kick', label: 'Jab to Low Kick', rating: 'striking', minRating: 50, discipline: 'kickboxing' },
  { id: 'cross-lead-hook-rear-kick', label: 'Cross-Lead Hook-Rear Kick', rating: 'striking', minRating: 60, discipline: 'kickboxing' },
  { id: 'jab-body-shot-head-hook', label: 'Jab-Body Shot-Head Hook', rating: 'striking', minRating: 58, discipline: 'boxing' },
  { id: 'feint-overhand', label: 'Feint-Overhand', rating: 'striking', minRating: 56, discipline: 'boxing' },
  { id: 'uppercut-hook', label: 'Uppercut-Hook', rating: 'striking', minRating: 55, discipline: 'boxing' },
  { id: 'body-jab-head-cross', label: 'Body Jab-Head Cross', rating: 'striking', minRating: 53, discipline: 'boxing' },
  { id: 'leg-kick-cross', label: 'Leg Kick-Cross', rating: 'striking', minRating: 54, discipline: 'muay-thai' },
  { id: 'check-hook', label: 'Check Hook Counter', rating: 'striking', minRating: 57, discipline: 'boxing' },
  { id: 'calf-kick-counter', label: 'Calf Kick Intercept', rating: 'striking', minRating: 56, discipline: 'kickboxing' },
  { id: 'thai-clinch-knee', label: 'Plum Clinch Knee', rating: 'striking', minRating: 55, discipline: 'muay-thai' },
  { id: 'single-leg-finish', label: 'Running-the-Pipe Single Leg', rating: 'wrestling', minRating: 52, discipline: 'wrestling' },
  { id: 'double-leg-corner-run', label: 'Fence-Drive Double Leg', rating: 'wrestling', minRating: 56, discipline: 'wrestling' },
  { id: 'collar-tie-snapdown', label: 'Collar Tie Snapdown', rating: 'wrestling', minRating: 54, discipline: 'wrestling' },
  { id: 'sprawl-front-headlock', label: 'Sprawl to Front Headlock', rating: 'wrestling', minRating: 53, discipline: 'wrestling' },
  { id: 'body-lock-trip', label: 'Body Lock Inside Trip', rating: 'grappling', minRating: 55, discipline: 'judo' },
  { id: 'butterfly-sweep', label: 'Butterfly Hook Sweep', rating: 'grappling', minRating: 54, discipline: 'bjj' },
  { id: 'hip-escape-recovery', label: 'Frame & Hip-Escape Guard Recovery', rating: 'grappling', minRating: 51, discipline: 'bjj' },
  { id: 'heel-hook', label: 'Heel Hook', rating: 'submissions', minRating: 62, discipline: 'bjj' },
  { id: 'kneebar', label: 'Kneebar', rating: 'submissions', minRating: 60, discipline: 'bjj' },
  { id: 'toe-hold', label: 'Toe Hold', rating: 'submissions', minRating: 60, discipline: 'bjj' },
  { id: 'calf-slicer', label: 'Calf Slicer', rating: 'submissions', minRating: 66, discipline: 'bjj' },
  { id: 'anaconda-choke', label: 'Anaconda Choke', rating: 'submissions', minRating: 58, discipline: 'bjj' },
  { id: 'darce-choke', label: "D'Arce Choke", rating: 'submissions', minRating: 56, discipline: 'bjj' },
  { id: 'north-south-choke', label: 'North-South Choke', rating: 'submissions', minRating: 58, discipline: 'bjj' },
  { id: 'ezekiel-choke', label: 'Ezekiel Choke', rating: 'submissions', minRating: 62, discipline: 'bjj' },
  { id: 'von-flue-choke', label: 'Von Flue Choke', rating: 'submissions', minRating: 64, discipline: 'bjj' },
  { id: 'twister', label: 'Twister', rating: 'submissions', minRating: 72, discipline: 'bjj' },
];

/**
 * Develops the 14 detailed sub-attributes strictly in proportion to the existing training focus
 * and the core rating deltas computed by `developWeek`, guaranteeing average Ovr growth pace never
 * accelerates.
 */
export function developSubAttributesWeek(
  fighter: Fighter,
  focus: Partial<Record<RatingKey, number>>,
  coreDeltas: Partial<Record<RatingKey, number>>,
  extraFocusTag?: 'sparring' | 'balanced' | 'game-plan' | 'conditioning' | 'recovery'
): SubAttributes {
  const subs = { ...ensureSubAttributes(fighter) };
  // Compute mean core delta across the 6 ratings so sub-attribute drift tracks the exact same curve.
  const meanCoreDelta = RATING_KEYS.reduce((s, k) => s + (coreDeltas[k] ?? 0), 0) / RATING_KEYS.length;

  const subAccum: Partial<Record<SubAttributeKey, number>> = {};
  const subWeightSum: Partial<Record<SubAttributeKey, number>> = {};

  for (const rKey of RATING_KEYS) {
    const share = Math.max(0, focus[rKey] ?? 0);
    if (share <= 0) continue;
    const map = SUB_ATTRIBUTE_TRAINING_MAP[rKey];
    if (!map) continue;
    const delta = coreDeltas[rKey] ?? meanCoreDelta;
    for (const [subKey, w] of Object.entries(map) as [SubAttributeKey, number][]) {
      subAccum[subKey] = (subAccum[subKey] ?? 0) + delta * share * w;
      subWeightSum[subKey] = (subWeightSum[subKey] ?? 0) + share * w;
    }
  }

  if (extraFocusTag && SUB_ATTRIBUTE_TRAINING_MAP[extraFocusTag]) {
    const map = SUB_ATTRIBUTE_TRAINING_MAP[extraFocusTag];
    for (const [subKey, w] of Object.entries(map) as [SubAttributeKey, number][]) {
      subAccum[subKey] = (subAccum[subKey] ?? 0) + meanCoreDelta * 0.45 * w;
      subWeightSum[subKey] = (subWeightSum[subKey] ?? 0) + 0.45 * w;
    }
  }

  const age = fighter.ageAtSnapshot ?? 28;
  const yearsPastPhysicalPeak = Math.max(0, age - (fighter.development.peakAge + 1));
  const physicalDecayKeys = new Set<SubAttributeKey>(['speed', 'power', 'reaction', 'footwork']);
  const veteranKnowledgeKeys = new Set<SubAttributeKey>(['fightIq', 'composure', 'timing', 'submissionDefense']);

  for (const k of SUB_ATTRIBUTE_KEYS) {
    const wSum = subWeightSum[k] ?? 0;
    let rawDelta = wSum > 0 ? (subAccum[k] ?? 0) / wSum : meanCoreDelta * 0.25;
    if (yearsPastPhysicalPeak > 0) {
      if (physicalDecayKeys.has(k)) {
        rawDelta -= Math.min(0.08, yearsPastPhysicalPeak * 0.008 * fighter.development.declineRate);
      } else if (veteranKnowledgeKeys.has(k)) {
        // Experienced veterans can hold or subtly refine tactical IQ and composure while athletic traits fade.
        rawDelta = Math.max(rawDelta, -0.008);
        if (k === 'fightIq') rawDelta += 0.004;
      }
    }
    // Keep strictly aligned with existing growth speed (no jump past 90, gentle floor at 15).
    const clampedDelta = clamp(rawDelta, -0.35, 0.35);
    subs[k] = Math.round(clamp(subs[k] + clampedDelta, 15, 90) * 100) / 100;
  }
  return subs;
}

/** Grants a new technique when skill, coaching, and RNG align. Returns the learned label or null. */
export function tryLearnNewTechnique(
  fighter: Fighter,
  coachingQuality: number,
  rng: Rng,
  preferCrossBackground = false
): string | null {
  const known = new Set(fighter.learnedTechniques ?? []);
  const bg = fighter.fightingBackground ?? null;
  let eligible = LEARNABLE_TECHNIQUES.filter(
    (t) => !known.has(t.id) && fighter.ratings[t.rating] >= t.minRating
  );
  if (preferCrossBackground && bg) {
    const cross = eligible.filter((t) => t.discipline !== bg);
    if (cross.length > 0) eligible = cross;
  }
  if (eligible.length === 0) return null;
  const chance = clamp(0.012 + (coachingQuality / 100) * 0.025, 0.008, 0.045);
  if (!rng.chance(chance)) return null;
  const picked = rng.pick(eligible);
  fighter.learnedTechniques = [...(fighter.learnedTechniques ?? []), picked.id];
  return picked.label;
}

/**
 * Allows AI fighters (and player fighters out of camp) to gradually learn techniques outside their
 * starting background without letting background act as a hard ceiling.
 */
export function tryLearnCrossBackgroundTechnique(
  fighter: Fighter,
  coachingQuality: number,
  rng: Rng
): string | null {
  return tryLearnNewTechnique(fighter, coachingQuality * 0.85, rng, true);
}
