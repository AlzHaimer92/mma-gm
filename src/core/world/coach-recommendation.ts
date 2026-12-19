import { clamp, hashString, Rng } from '../rng';
import type { Bout } from '../types/fight';
import { RATING_KEYS, type Fighter, type RatingKey } from '../types/fighter';
import type { SaveGame } from '../types/save';
import type { CampFocus, GamePlanKey } from '../types/world';
import { campWeeksAvailable, normalizeFocus } from './camp';
import { deriveFighterProfile, deriveStrengthsWeaknesses } from './profiles';
import { buildInsideOctagonPreview } from './inside-octagon';

/**
 * Pre-fight coach camp recommendation.
 *
 * Bridges analyst film previews ("Inside the Octagon") into concrete camp planning.
 * Coach experience and specialization govern accuracy; less experienced coaches may
 * occasionally misread the opponent's primary threat. Accepting the plan prepares
 * tactics and phase work, never handing out artificial rating spikes or guaranteed wins.
 */

export type CampPhase = 'foundation' | 'opponent-prep' | 'taper';

export interface CampPhaseInfo {
  phase: CampPhase;
  label: string;
  summary: string;
  wearScale: number;
  devScale: number;
  sharpnessBonus: number;
}

export function campPhaseFor(week: number, totalWeeks: number): CampPhaseInfo {
  const total = Math.max(1, totalWeeks);
  const progress = week / total;
  if (total <= 2) {
    return {
      phase: 'taper',
      label: 'Fight Prep & Taper',
      summary: 'Keep timing crisp, manage recovery, and finalize the fight-week cut.',
      wearScale: 0.72,
      devScale: 0.9,
      sharpnessBonus: 0.025,
    };
  }
  if (progress <= 0.35) {
    return {
      phase: 'foundation',
      label: 'Foundation & Technique',
      summary: 'Build base rhythm, clean defensive habits, and core positional mechanics.',
      wearScale: 0.92,
      devScale: 1.05,
      sharpnessBonus: 0,
    };
  }
  if (progress <= 0.78) {
    return {
      phase: 'opponent-prep',
      label: 'Opponent-Specific Prep',
      summary: 'Mimic the opponent in live looks and drill counters to their main threats.',
      wearScale: 1.08,
      devScale: 1.0,
      sharpnessBonus: 0.015,
    };
  }
  return {
    phase: 'taper',
    label: 'Peak & Taper',
    summary: 'Dial back volume, stay sharp, and enter fight week fresh and recovered.',
    wearScale: 0.68,
    devScale: 0.85,
    sharpnessBonus: 0.03,
  };
}

export interface CoachCampRecommendation {
  coachName: string;
  coachRole: string;
  coachQuality: number;
  specialty: string;
  boutId: string;
  opponentName: string;
  recommendedWeeks: 6 | 8 | 10;
  focus: CampFocus;
  intensity: number;
  gamePlan: GamePlanKey[];
  threatSummary: string;
  strengthSummary: string;
  analystTieIn: string;
  /** True internally when an inexperienced coach slightly misreads the opponent's best weapon. */
  misread: boolean;
  confidenceLabel: 'Veteran read' | 'Solid read' | 'Rough read';
}

function topRatingOf(f: Fighter): RatingKey {
  let best: RatingKey = 'striking';
  for (const k of RATING_KEYS) if (f.ratings[k] > f.ratings[best]) best = k;
  return best;
}

export function buildCoachCampRecommendation(
  save: SaveGame,
  fighter: Fighter,
  bout: Bout,
  opponent: Fighter
): CoachCampRecommendation {
  const rng = new Rng(hashString(`coach-rec|${bout.id}|${fighter.id}|${opponent.id}`));
  const personal = fighter.personalCoach;
  const gym = fighter.gymId ? save.gyms[fighter.gymId] : null;
  const gymHead = gym ? gym.staffIds.map((id) => save.staff[id]).find((s) => s?.role === 'head-coach') : null;

  const coachName = personal?.name ?? gymHead?.name ?? 'Corner staff';
  const coachRole = personal ? 'Personal head coach' : gymHead ? 'Gym head coach' : 'Coaching team';
  const coachQuality = personal ? personal.level : gymHead ? gymHead.quality : 52;
  const expYears = personal ? personal.experienceYears : Math.round((coachQuality - 35) / 3);
  const specialty = personal ? personal.specialty : gym?.specializations[0] ?? 'all-around';

  const readAccuracy = clamp((coachQuality - 35) / 60 + Math.min(expYears, 20) / 80, 0.25, 0.96);
  const misread = !rng.chance(readAccuracy);

  const oppProfile = deriveFighterProfile(opponent);
  const oppSW = deriveStrengthsWeaknesses(opponent);
  const mySW = deriveStrengthsWeaknesses(fighter);
  const preview = buildInsideOctagonPreview(save, bout, fighter, opponent);

  // If coach misreads, they focus on the second-strongest threat instead of the primary one.
  const trueThreat = topRatingOf(opponent);
  const altThreat = RATING_KEYS.filter((k) => k !== trueThreat).sort((a, b) => opponent.ratings[b] - opponent.ratings[a])[0];
  const addressedThreat = misread ? altThreat : trueThreat;
  const myStrength = topRatingOf(fighter);

  const available = campWeeksAvailable(save.date, bout.date);
  const idealRaw = bout.scheduledRounds === 5 ? 10 : opponent.ratings.cardio >= 80 || fighter.winStreak < 0 ? 8 : 6;
  const recommendedWeeks: 6 | 8 | 10 =
    available >= 10 && idealRaw >= 10 ? 10 : available >= 8 && idealRaw >= 8 ? 8 : 6;

  const rawFocus: Partial<CampFocus> = {
    striking: 0.14,
    grappling: 0.14,
    wrestling: 0.14,
    submissions: 0.12,
    cardio: bout.scheduledRounds === 5 ? 0.2 : 0.15,
    durability: 0.1,
  };
  rawFocus[addressedThreat] = (rawFocus[addressedThreat] ?? 0.14) + 0.14;
  rawFocus[myStrength] = (rawFocus[myStrength] ?? 0.14) + 0.08;
  const focus = normalizeFocus(rawFocus);

  const gamePlan: GamePlanKey[] = [];
  if (addressedThreat === 'wrestling') {
    gamePlan.push('outside-range');
  } else if (addressedThreat === 'striking') {
    gamePlan.push(fighter.ratings.wrestling >= opponent.ratings.wrestling ? 'takedown-pressure' : 'counter');
  } else if (addressedThreat === 'submissions' || addressedThreat === 'grappling') {
    gamePlan.push('avoid-strength');
  } else if (addressedThreat === 'cardio') {
    gamePlan.push('conservative-pace');
  }
  if (myStrength === 'striking' && !gamePlan.includes('pressure')) gamePlan.push('pressure');
  else if (myStrength === 'wrestling' && !gamePlan.includes('takedown-pressure')) gamePlan.push('takedown-pressure');
  else if (myStrength === 'submissions' && !gamePlan.includes('submission-hunting')) gamePlan.push('submission-hunting');

  const intensity = clamp(
    0.66 + (recommendedWeeks === 6 ? 0.07 : recommendedWeeks === 10 ? -0.04 : 0) + (bout.isTitleFight ? 0.04 : 0),
    0.55,
    0.84
  );

  const threatLabel =
    addressedThreat === 'wrestling'
      ? 'takedown entries and fence pressure'
      : addressedThreat === 'striking'
        ? 'clean striking exchanges and counters'
        : addressedThreat === 'submissions'
          ? 'submission traps and back exposure'
          : addressedThreat === 'grappling'
            ? 'top control and positional transitions'
            : addressedThreat === 'cardio'
              ? 'second-half pace and output'
              : 'attrition and pocket exchanges';

  const confidenceLabel: CoachCampRecommendation['confidenceLabel'] =
    coachQuality >= 78 ? 'Veteran read' : coachQuality >= 62 ? 'Solid read' : 'Rough read';

  return {
    coachName,
    coachRole,
    coachQuality,
    specialty,
    boutId: bout.id,
    opponentName: opponent.name,
    recommendedWeeks,
    focus,
    intensity,
    gamePlan: gamePlan.slice(0, 3),
    threatSummary: `Prepare for ${opponent.name}'s ${oppProfile.primary.label.toLowerCase()} game, prioritizing ${threatLabel}. (${oppSW.strengths[0]?.label ?? 'Balanced threat'})`,
    strengthSummary: `Build around your edge: ${mySW.strengths[0]?.label ?? myStrength}. Keep ${fighter.name} sharp in ${myStrength}.`,
    analystTieIn: `Inside the Octagon tie-in: ${preview.summary}`,
    misread,
    confidenceLabel,
  };
}
