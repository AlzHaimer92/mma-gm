import { clamp, hashString, Rng } from '../rng';
import { formatMoney, type GymId, type IsoDate } from '../types/common';
import type { Fighter, RatingKey } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { REAL_HIREABLE_COACHES } from '../data/real-gyms-coaches';
import { financeStateFor, record } from './finance';
import { isPlayerFighter } from './player-roster';

export type PersonalCoachSpecialty =
  | 'striking'
  | 'wrestling'
  | 'grappling'
  | 'submissions'
  | 'cardio'
  | 'jkd'
  | 'stockton-pressure'
  | 'all-around';

export interface PersonalCoach {
  id: string;
  name: string;
  specialty: PersonalCoachSpecialty;
  /** Coaching quality rating, 40 to 95. */
  level: number;
  experienceYears: number;
  /** Monthly retainer fee in EUR. */
  monthlyFee: number;
  /** Optional home gym affiliation. Switching away affects relationship/synergy. */
  affiliatedGymId: GymId | null;
  hiredOn: IsoDate | null;
  monthsTogether: number;
  /** Long-term partnership chemistry, 0 to 100. */
  synergy: number;
  summary: string;
  homeCity?: string;
  homeCountry?: string;
  isReal?: boolean;
}

export const COACH_SPECIALTY_LABEL: Record<PersonalCoachSpecialty, string> = {
  striking: 'Striking',
  wrestling: 'Wrestling',
  grappling: 'Grappling',
  submissions: 'Submissions',
  cardio: 'Conditioning',
  jkd: 'Jeet Kune Do',
  'stockton-pressure': 'Stockton Pressure Fighting Specialist',
  'all-around': 'All-around MMA',
};

const COACH_FIRST = [
  'Mikko',
  'Petri',
  'Henrik',
  'Anders',
  'Carlos',
  'Tomasz',
  'Marek',
  'David',
  'Kamil',
  'Jean',
];

const COACH_LAST = [
  'Korhonen',
  'Miettinen',
  'Lindqvist',
  'Berg',
  'Mendes',
  'Silveira',
  'Nowak',
  'Kowalski',
  'Miller',
  'Hayes',
  'Navarro',
  'Grant',
  'Dubois',
  'Valtonen',
];

/**
 * Deterministic pool of hireable personal head coaches for Create a Fighter mode.
 * Includes researched real-world coaches (including Nate Diaz, while Nick Diaz remains
 * exclusively at Nick Diaz Academy) plus affordable local/regional options.
 */
export function availablePersonalCoaches(save: SaveGame): PersonalCoach[] {
  const rng = new Rng(hashString(`personal-coaches-${save.seed}`));
  const gyms = Object.values(save.gyms);
  const realOut: PersonalCoach[] = REAL_HIREABLE_COACHES.map((seed) => {
    const matchedGym = seed.affiliatedGymMatch
      ? gyms.find((g) => seed.affiliatedGymMatch!.test(g.name)) ?? null
      : null;
    return {
      id: seed.id,
      name: seed.name,
      specialty: seed.specialty,
      level: seed.level,
      experienceYears: seed.experienceYears,
      monthlyFee: seed.monthlyFee,
      affiliatedGymId: matchedGym?.id ?? null,
      hiredOn: null,
      monthsTogether: 0,
      synergy: 24,
      summary: seed.summary,
      homeCity: seed.homeCity,
      homeCountry: seed.homeCountry,
      isReal: true,
    };
  });

  const specialties: PersonalCoachSpecialty[] = ['all-around', 'striking', 'wrestling', 'grappling', 'submissions', 'cardio'];
  const localOut: PersonalCoach[] = [];
  for (let i = 0; i < specialties.length; i++) {
    const specialty = specialties[i];
    const level = rng.int(48, 63);
    const experienceYears = rng.int(4, 10);
    const monthlyFee = rng.int(650, 1800);
    const affiliated = gyms.length > 0 && rng.chance(0.45) ? rng.pick(gyms).id : null;
    const name = `${COACH_FIRST[(i * 3 + Math.floor(rng.next() * COACH_FIRST.length)) % COACH_FIRST.length]} ${COACH_LAST[(i * 5 + Math.floor(rng.next() * COACH_LAST.length)) % COACH_LAST.length]}`;
    localOut.push({
      id: `pcoach-local-${i + 1}`,
      name,
      specialty,
      level,
      experienceYears,
      monthlyFee,
      affiliatedGymId: affiliated,
      hiredOn: null,
      monthsTogether: 0,
      synergy: 20,
      summary: `${COACH_SPECIALTY_LABEL[specialty]} coach with ${experienceYears} years on the regional circuit.`,
      isReal: false,
    });
  }
  return [...localOut, ...realOut].sort((a, b) => a.level - b.level);
}

/** Hires or replaces the player's personal head coach. */
export function hirePersonalCoach(
  save: SaveGame,
  fighter: Fighter,
  coach: PersonalCoach
): { ok: boolean; message: string } {
  const isPlayer = isPlayerFighter(save, fighter.id);
  const myFinance = isPlayer ? financeStateFor(save, fighter.id) : null;
  if (isPlayer && myFinance && myFinance.cash < coach.monthlyFee) {
    return {
      ok: false,
      message: `Not enough cash to hire ${coach.name} (${formatMoney(coach.monthlyFee)} retainer).`,
    };
  }
  if (isPlayer) {
    record(
      save,
      fighter.id,
      'out',
      'coaching-fees',
      coach.monthlyFee,
      `Personal head coach retainer: ${coach.name}`
    );
  }
  const previous = fighter.personalCoach;
  fighter.personalCoach = {
    ...coach,
    hiredOn: save.date,
    monthsTogether: 0,
    synergy: previous?.id === coach.id ? previous.synergy : 20,
  };
  fighter.relationships.coach = clamp(52 + Math.round((coach.level - 50) * 0.25), 40, 85);
  return {
    ok: true,
    message: `${coach.name} is now ${fighter.name}'s personal head coach (${COACH_SPECIALTY_LABEL[coach.specialty]}). Chemistry will build over time.`,
  };
}

/** Parts ways with the current personal head coach. */
export function firePersonalCoach(fighter: Fighter): { ok: boolean; message: string } {
  if (!fighter.personalCoach) {
    return { ok: false, message: 'No personal head coach is currently hired.' };
  }
  const old = fighter.personalCoach.name;
  fighter.personalCoach = null;
  return { ok: true, message: `${fighter.name} parted ways with ${old}.` };
}

/** Advances synergy and relationship when a coach stays with the fighter over time. */
export function advancePersonalCoachMonth(fighter: Fighter, gymSwitchedAway = false): void {
  const coach = fighter.personalCoach;
  if (!coach) return;
  if (gymSwitchedAway && coach.affiliatedGymId && fighter.gymId !== coach.affiliatedGymId) {
    coach.synergy = clamp(coach.synergy - 18, 0, 100);
    fighter.relationships.coach = clamp(fighter.relationships.coach - 16, 0, 100);
    return;
  }
  coach.monthsTogether += 1;
  const gain = coach.monthsTogether <= 12 ? 4 : coach.monthsTogether <= 24 ? 2.5 : 1;
  coach.synergy = clamp(coach.synergy + gain, 0, 100);
}

/** Calculates coaching quality bonus, development multiplier, and game plan familiarity boost. */
export function personalCoachModifiers(
  fighter: Fighter,
  focusRating?: RatingKey
): { coachingBonus: number; developmentMult: number; planFamiliarityBonus: number } {
  const coach = fighter.personalCoach;
  if (!coach) {
    return { coachingBonus: 0, developmentMult: 1, planFamiliarityBonus: 0 };
  }
  const synergyFactor = 0.55 + (coach.synergy / 100) * 0.65;
  const expBonus = clamp(coach.experienceYears / 25, 0, 0.25);
  const specialtyMatch =
    coach.specialty === 'all-around' ||
    (focusRating !== undefined && coach.specialty === focusRating) ||
    (coach.specialty === 'jkd' && (focusRating === 'striking' || focusRating === 'cardio')) ||
    (coach.specialty === 'stockton-pressure' &&
      (focusRating === 'striking' ||
        focusRating === 'cardio' ||
        focusRating === 'durability' ||
        focusRating === 'submissions' ||
        focusRating === 'grappling'));
  const coachingBonus = Math.round(((coach.level - 45) * 0.28 + expBonus * 10) * synergyFactor * (specialtyMatch ? 1.2 : 1));
  const developmentMult = clamp(
    1 + ((coach.level - 50) / 100) * 0.22 * synergyFactor * (specialtyMatch ? 1.25 : 0.9),
    0.92,
    1.28
  );
  const planFamiliarityBonus = clamp(0.04 + (coach.synergy / 100) * 0.1 + expBonus * 0.08, 0, 0.2);
  return { coachingBonus, developmentMult, planFamiliarityBonus };
}
