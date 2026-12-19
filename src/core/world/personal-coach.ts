import { clamp, hashString, Rng } from '../rng';
import type { GymId, IsoDate } from '../types/common';
import type { Fighter, RatingKey } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { record } from './finance';

export type PersonalCoachSpecialty =
  | 'striking'
  | 'wrestling'
  | 'grappling'
  | 'submissions'
  | 'cardio'
  | 'all-around';

export interface PersonalCoach {
  id: string;
  name: string;
  specialty: PersonalCoachSpecialty;
  /** Coaching quality rating, 40 to 95. */
  level: number;
  experienceYears: number;
  /** Monthly retainer fee in dollars. */
  monthlyFee: number;
  /** Optional home gym affiliation. Switching away affects relationship/synergy. */
  affiliatedGymId: GymId | null;
  hiredOn: IsoDate | null;
  monthsTogether: number;
  /** Long-term partnership chemistry, 0 to 100. */
  synergy: number;
  summary: string;
}

export const COACH_SPECIALTY_LABEL: Record<PersonalCoachSpecialty, string> = {
  striking: 'Striking',
  wrestling: 'Wrestling',
  grappling: 'Grappling',
  submissions: 'Submissions',
  cardio: 'Conditioning',
  'all-around': 'All-around MMA',
};

const COACH_FIRST = [
  'Mikko',
  'Petri',
  'Henrik',
  'Anders',
  'Carlos',
  'Rafael',
  'Tomasz',
  'Marek',
  'David',
  'Trevor',
  'Javier',
  'Eric',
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

/** Deterministic pool of hireable personal head coaches for Create a Fighter mode. */
export function availablePersonalCoaches(save: SaveGame): PersonalCoach[] {
  const rng = new Rng(hashString(`personal-coaches-${save.seed}`));
  const gyms = Object.values(save.gyms);
  const specialties: PersonalCoachSpecialty[] = [
    'all-around',
    'striking',
    'wrestling',
    'grappling',
    'submissions',
    'cardio',
    'striking',
    'wrestling',
    'all-around',
    'submissions',
  ];
  const out: PersonalCoach[] = [];
  for (let i = 0; i < specialties.length; i++) {
    const specialty = specialties[i];
    const tier = i < 3 ? 0 : i < 7 ? 1 : 2;
    const level =
      tier === 0 ? rng.int(48, 60) : tier === 1 ? rng.int(64, 78) : rng.int(80, 92);
    const experienceYears =
      tier === 0 ? rng.int(3, 8) : tier === 1 ? rng.int(8, 16) : rng.int(14, 24);
    const monthlyFee =
      tier === 0 ? rng.int(600, 1200) : tier === 1 ? rng.int(2200, 4800) : rng.int(7500, 14000);
    const affiliated =
      gyms.length > 0 && rng.chance(0.45) ? rng.pick(gyms).id : null;
    const name = `${COACH_FIRST[(i * 3 + Math.floor(rng.next() * COACH_FIRST.length)) % COACH_FIRST.length]} ${COACH_LAST[(i * 5 + Math.floor(rng.next() * COACH_LAST.length)) % COACH_LAST.length]}`;
    out.push({
      id: `pcoach-${i + 1}`,
      name,
      specialty,
      level,
      experienceYears,
      monthlyFee,
      affiliatedGymId: affiliated,
      hiredOn: null,
      monthsTogether: 0,
      synergy: 20,
      summary: `${COACH_SPECIALTY_LABEL[specialty]} specialist with ${experienceYears} years coaching experience.`,
    });
  }
  return out.sort((a, b) => a.level - b.level);
}

/** Hires or replaces the player's personal head coach. */
export function hirePersonalCoach(
  save: SaveGame,
  fighter: Fighter,
  coach: PersonalCoach
): { ok: boolean; message: string } {
  const isPlayer = save.player.fighterId === fighter.id;
  if (isPlayer && save.finance && save.finance.cash < coach.monthlyFee) {
    return {
      ok: false,
      message: `Not enough cash to hire ${coach.name} ($${coach.monthlyFee.toLocaleString()} retainer).`,
    };
  }
  if (isPlayer) {
    record(
      save,
      fighter.id,
      'out',
      'coaching',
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
    coach.specialty === 'all-around' || (focusRating !== undefined && coach.specialty === focusRating);
  const coachingBonus = Math.round(((coach.level - 45) * 0.28 + expBonus * 10) * synergyFactor * (specialtyMatch ? 1.2 : 1));
  const developmentMult = clamp(
    1 + ((coach.level - 50) / 100) * 0.22 * synergyFactor * (specialtyMatch ? 1.25 : 0.9),
    0.92,
    1.28
  );
  const planFamiliarityBonus = clamp(0.04 + (coach.synergy / 100) * 0.1 + expBonus * 0.08, 0, 0.2);
  return { coachingBonus, developmentMult, planFamiliarityBonus };
}
