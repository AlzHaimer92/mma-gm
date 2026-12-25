import { clamp, hashString, Rng } from '../rng';
import { contractedWeight, DIVISION_BY_ID, type DivisionId } from '../config/divisions';
import { addDays, daysBetween, formatDate, type BoutId, type ContractId, type EventId, type FighterId, type GymId, type IsoDate } from '../types/common';
import { isFinish, METHOD_LABEL, type Bout, type FightResult } from '../types/fight';
import { ovrDisplayed, type Fighter, type RatingKey } from '../types/fighter';
import type { CampFocus, Contract, FightCardEvent } from '../types/world';
import type { SaveGame } from '../types/save';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from '../config/branding';
import { addInboxMessage } from './inbox';
import { generateContract } from './economy';
import { isPlayerFighter } from './player-roster';
import { pushNews } from './history';
import { canCompete, applyWear, rollTrainingInjury, trainingCapacityOf } from './health';
import { applyDeltas, developSubAttributesWeek, developWeek, evenFocus } from './development';
import { COACH_SPECIALTY_LABEL, type PersonalCoach, type PersonalCoachSpecialty } from './personal-coach';
import { hasLiveBooking } from './availability';
import { clearFightWeek } from './fightweek';
import { computeResumeQuality, graduateToMainRoster } from './regional';
import { getPlayerFighterIds } from './player-roster';

/**
 * Invite-only UFC pathway systems inside the existing career world:
 *   1. Dana White's Contender Series (DWCS): invite-only single-bout showcase scheduled on the
 *      real calendar. Uses the standard fight engine (live playback or quick sim). Winning does
 *      NOT guarantee a UFC contract; a rare standout losing war can still earn one.
 *   2. The Ultimate Fighter (TUF): multi-week reality competition (default 8 weeks, configurable)
 *      with real active UFC fighters as opposing coaches, temporary official coach assignment
 *      (original coach is safely preserved & restored after the season), coach-planned weekly
 *      training schedules, rotating sparring partners, house life events, exclusive TUF contract,
 *      real fight-engine bouts placed on real calendar dates, finale, and earned contracts.
 */

export const TUF_PROMOTION_ID = 'tuf';
export const DWCS_PROMOTION_ID = 'dwcs';
export const DEFAULT_TUF_DURATION_WEEKS = 8;
export const TUF_INVITE_COOLDOWN_DAYS = 180;
export const DWCS_INVITE_COOLDOWN_DAYS = 150;
export const INVITE_DEADLINE_DAYS = 14;

export type DwcsOutcomeStatus = 'invited' | 'signed' | 'unsigned' | 'standout-loss-signed';

export interface DwcsDecisionFactor {
  label: string;
  score: number;
  max: number;
  detail: string;
}

export interface DwcsAppearance {
  id: string;
  season: number;
  date: IsoDate;
  eventId?: EventId | null;
  boutId?: BoutId | null;
  fighterId: FighterId;
  opponentId?: FighterId | null;
  opponentName: string;
  divisionId: DivisionId;
  won: boolean;
  finished: boolean;
  method?: string | null;
  excitementScore: number;
  contractEarned: boolean;
  status: DwcsOutcomeStatus;
  note: string;
  danaQuote?: string | null;
  decisionScore?: number;
  decisionBreakdown?: DwcsDecisionFactor[];
}

export interface DwcsInvite {
  id: string;
  season: number;
  fighterId: FighterId;
  divisionId: DivisionId;
  opponentId: FighterId;
  opponentName: string;
  eventDate: IsoDate;
  offeredOn: IsoDate;
  deadline: IsoDate;
  rationale: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  messageId: string | null;
}

export interface ActiveDwcsBooking {
  season: number;
  fighterId: FighterId;
  opponentId: FighterId;
  opponentName: string;
  divisionId: DivisionId;
  eventId: EventId;
  boutId: BoutId;
  date: IsoDate;
  contractId: ContractId | null;
  savedPreviousContractId: ContractId | null;
  rationale: string;
}

export interface TufCoachPair {
  teamAName: string;
  teamACoach: string;
  teamBName: string;
  teamBCoach: string;
  teamACoachId?: FighterId | null;
  teamBCoachId?: FighterId | null;
  teamASpecialty?: PersonalCoachSpecialty;
  teamBSpecialty?: PersonalCoachSpecialty;
  teamACoachLevel?: number;
  teamBCoachLevel?: number;
  teamAStyleLabel?: string;
  teamBStyleLabel?: string;
}

export const TUF_COACH_PAIRS: TufCoachPair[] = [
  { teamAName: 'Team Mendez', teamACoach: 'Javier Mendez', teamBName: 'Team Zahabi', teamBCoach: 'Firas Zahabi', teamASpecialty: 'wrestling', teamBSpecialty: 'all-around', teamACoachLevel: 82, teamBCoachLevel: 82, teamAStyleLabel: 'Wrestling & pressure', teamBStyleLabel: 'Tactical MMA' },
  { teamAName: 'Team Serra-Longo', teamACoach: 'Ray Longo', teamBName: 'Team Jackson', teamBCoach: 'Greg Jackson', teamASpecialty: 'striking', teamBSpecialty: 'all-around', teamACoachLevel: 80, teamBCoachLevel: 84, teamAStyleLabel: 'Boxing & grit', teamBStyleLabel: 'Game-plan MMA' },
  { teamAName: 'Team Bareman', teamACoach: 'Eugene Bareman', teamBName: 'Team Hooft', teamBCoach: 'Henri Hooft', teamASpecialty: 'striking', teamBSpecialty: 'striking', teamACoachLevel: 85, teamBCoachLevel: 81, teamAStyleLabel: 'Feints & kickboxing', teamBStyleLabel: 'Dutch kickboxing' },
  { teamAName: 'Team Cordeiro', teamACoach: 'Rafael Cordeiro', teamBName: 'Team Hume', teamBCoach: 'Matt Hume', teamASpecialty: 'striking', teamBSpecialty: 'grappling', teamACoachLevel: 83, teamBCoachLevel: 82, teamAStyleLabel: 'Muay Thai pressure', teamBStyleLabel: 'Technical grappling' },
];

export type TufTrainingCategory =
  | 'striking'
  | 'boxing'
  | 'wrestling'
  | 'bjj'
  | 'clinch'
  | 'defense'
  | 'tactics'
  | 'conditioning'
  | 'recovery'
  | 'scrimmage'
  | 'weigh-in'
  | 'fight-day';

export interface TufTrainingSession {
  dayIndex: number;
  week: number;
  date: IsoDate;
  title: string;
  category: TufTrainingCategory;
  intensity: number;
  focus: CampFocus;
  note: string;
}

export interface TufHouseEvent {
  date: IsoDate;
  week: number;
  kind: 'training' | 'feedback' | 'house' | 'recovery' | 'weigh-in' | 'fight-prep' | 'elimination' | 'activity' | 'injury';
  title: string;
  detail: string;
  moraleDelta?: number;
  fatigueDelta?: number;
}

export interface TufParticipant {
  fighterId: FighterId;
  name: string;
  team: 'A' | 'B';
  eliminatedRound: number | null;
  isPlayer: boolean;
  chemistry: number;
  sparringPartnerId?: FighterId | null;
  seasonWins?: number;
  seasonFinishes?: number;
  peakExcitement?: number;
  totalSkillDelta?: number;
}

export interface TufMatch {
  id: string;
  round: 'quarterfinal' | 'semifinal' | 'finale';
  fighterAId: FighterId;
  fighterBId: FighterId;
  winnerId: FighterId | null;
  finished: boolean;
  summary: string | null;
  date?: IsoDate;
  eventId?: EventId | null;
  boutId?: BoutId | null;
  method?: string | null;
  excitementScore?: number | null;
  /** True when the bout was canceled with no advancing winner (for example double weight miss). */
  canceled?: boolean;
}

export interface TufContractDecision {
  fighterId: FighterId;
  name: string;
  earned: boolean;
  score: number;
  role: 'champion' | 'runner-up' | 'semifinalist' | 'quarterfinalist';
  reason: string;
}

export interface TufCoachBackup {
  fighterId: FighterId;
  personalCoach: PersonalCoach | null;
  gymId: GymId | null;
  relationshipsCoach: number;
  tufCoachId: string;
  restored: boolean;
}

export interface TufInvite {
  id: string;
  season: number;
  fighterId: FighterId;
  divisionId: DivisionId;
  offeredOn: IsoDate;
  deadline: IsoDate;
  durationWeeks: number;
  coaches: TufCoachPair;
  playerTeam: 'A' | 'B';
  rationale: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  messageId: string | null;
}

export interface TufSeasonState {
  season: number;
  name?: string;
  divisionId: DivisionId;
  startedOn: IsoDate;
  endDate?: IsoDate;
  durationWeeks?: number;
  currentWeek?: number;
  lastProcessedDate?: IsoDate;
  coaches: TufCoachPair;
  playerFighterId?: FighterId | null;
  playerTeam?: 'A' | 'B';
  tufContractId?: ContractId | null;
  savedPreviousContractId?: ContractId | null;
  originalCoachBackup?: TufCoachBackup | null;
  participants: TufParticipant[];
  matches: TufMatch[];
  status: 'active' | 'completed';
  championId: FighterId | null;
  signedFighterIds: FighterId[];
  contractDecisions?: TufContractDecision[];
  teamMoraleA: number;
  teamMoraleB: number;
  playerFatigue?: number;
  playerMotivation?: number;
  weeklyPlan?: TufTrainingSession[];
  houseLog?: TufHouseEvent[];
  coachFeedback?: string[];
  lastTrainingWeek?: number;
  roundDates?: {
    quarterfinals: IsoDate[];
    semifinals: IsoDate[];
    finale: IsoDate;
  };
  finaleResolved?: boolean;
  /** Optional player preference (never forced micromanagement). */
  effortLevel?: 'light' | 'balanced' | 'hard';
}

export interface PathwaysState {
  dwcsSeason: number;
  dwcsHistory: DwcsAppearance[];
  pendingDwcsInvite?: DwcsInvite | null;
  activeDwcs?: ActiveDwcsBooking | null;
  lastDwcsInviteOn?: IsoDate | null;
  dwcsCooldownUntil?: IsoDate | null;
  lastAiDwcsMonth?: string | null;

  tufSeason: number;
  activeTuf: TufSeasonState | null;
  tufHistory: TufSeasonState[];
  pendingTufInvite?: TufInvite | null;
  lastTufInviteOn?: IsoDate | null;
  tufCooldownUntil?: IsoDate | null;
}

export function ensurePathwaysState(save: SaveGame): PathwaysState {
  if (!save.pathways) {
    save.pathways = {
      dwcsSeason: 1,
      dwcsHistory: [],
      pendingDwcsInvite: null,
      activeDwcs: null,
      lastDwcsInviteOn: null,
      dwcsCooldownUntil: null,
      lastAiDwcsMonth: null,
      tufSeason: 1,
      activeTuf: null,
      tufHistory: [],
      pendingTufInvite: null,
      lastTufInviteOn: null,
      tufCooldownUntil: null,
    };
  }
  const pw = save.pathways;
  if (pw.pendingDwcsInvite === undefined) pw.pendingDwcsInvite = null;
  if (pw.activeDwcs === undefined) pw.activeDwcs = null;
  if (pw.lastDwcsInviteOn === undefined) pw.lastDwcsInviteOn = null;
  if (pw.dwcsCooldownUntil === undefined) pw.dwcsCooldownUntil = null;
  if (pw.lastAiDwcsMonth === undefined) pw.lastAiDwcsMonth = null;
  if (pw.pendingTufInvite === undefined) pw.pendingTufInvite = null;
  if (pw.lastTufInviteOn === undefined) pw.lastTufInviteOn = null;
  if (pw.tufCooldownUntil === undefined) pw.tufCooldownUntil = null;
  return pw;
}

export function isFighterInActiveTuf(save: SaveGame, fighterId: FighterId): boolean {
  const tuf = save.pathways?.activeTuf;
  if (!tuf || tuf.status !== 'active') return false;
  return tuf.participants.some((p) => p.fighterId === fighterId);
}

export function hasActivePathwayContract(save: SaveGame, fighterId: FighterId): 'tuf' | 'dwcs' | null {
  if (isFighterInActiveTuf(save, fighterId)) return 'tuf';
  const f = save.fighters[fighterId];
  const c = f?.contractId ? save.contracts[f.contractId] : null;
  if (c && c.status === 'active') {
    if (c.contractKind === 'tuf') return 'tuf';
    if (c.contractKind === 'dwcs') return 'dwcs';
  }
  const dwcs = save.pathways?.activeDwcs;
  if (dwcs && dwcs.fighterId === fighterId) return 'dwcs';
  return null;
}

export function tufDaysRemaining(save: SaveGame, season: TufSeasonState): number {
  const end = season.endDate ?? addDays(season.startedOn, (season.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS) * 7);
  return Math.max(0, daysBetween(save.date, end));
}

// ---------------------------------------------------------------------------
// Eligibility evaluation (invite-only!)
// ---------------------------------------------------------------------------

export function evaluateDwcsEligibility(save: SaveGame, fighter: Fighter): {
  eligible: boolean;
  score: number;
  reason: string;
} {
  if (!fighter.circuit) {
    return { eligible: false, score: 0, reason: `Already competing outside the regional circuit (${PROMOTION_NAME}).` };
  }
  if (fighter.circuit.endsWith(':am')) {
    return { eligible: false, score: 0, reason: 'Amateur fighters must turn pro before receiving a DWCS invite.' };
  }
  if (hasActivePathwayContract(save, fighter.id) === 'tuf') {
    return { eligible: false, score: 0, reason: 'Currently under a The Ultimate Fighter contract.' };
  }
  if (hasActivePathwayContract(save, fighter.id) === 'dwcs') {
    return { eligible: false, score: 0, reason: 'Already booked for Dana White\'s Contender Series.' };
  }
  const pw = save.pathways;
  if (pw?.dwcsCooldownUntil && save.date < pw.dwcsCooldownUntil) {
    return { eligible: false, score: 0, reason: `Next DWCS consideration opens after ${formatDate(pw.dwcsCooldownUntil)}.` };
  }
  const resume = computeResumeQuality(save, fighter);
  const wins = resume.wins;
  const losses = resume.losses;
  const finishRate = resume.finishRate;
  const ovr = ovrDisplayed(fighter.ratings);
  const fame = Math.max(fighter.fame?.recognition ?? 0, fighter.popularity ?? 0);

  const easyPenalty =
    resume.loggedWins >= 3 ? clamp((resume.easyWins / Math.max(1, resume.loggedWins)) * 10, 0, 8) : 0;

  const score = Math.round(
    ovr * 0.44 +
      resume.qualityWins * 2.4 +
      resume.strongWins * 2.2 -
      losses * 4.5 -
      easyPenalty +
      finishRate * 12 +
      fighter.winStreak * 2.0 +
      fighter.pot * 0.1 +
      fame * 0.1 +
      (resume.orgPrestige - 45) * 0.22
  );
  const minWins = resume.exceptionalProspect ? 4 : resume.orgLevel === 1 && !resume.isChampion ? 6 : 5;
  const eligible =
    wins >= minWins &&
    fighter.winStreak >= 2 &&
    fighter.lossStreak === 0 &&
    resume.winRatio >= 0.64 &&
    ovr >= 56 &&
    (resume.loggedWins < 4 || resume.qualityWins >= 1) &&
    score >= 56;
  const reason = eligible
    ? `Proven regional run (${wins}-${losses}, ${resume.qualityWins} quality wins, ${Math.round(finishRate * 100)}% finishes, score ${score}).`
    : wins < minWins
      ? `Need at least ${minWins} pro wins${resume.orgLevel === 1 && !resume.isChampion ? ' (or the local title)' : ''} for DWCS consideration.`
      : fighter.winStreak < 2 || fighter.lossStreak > 0
        ? 'Need an active win streak of at least 2 fights to draw DWCS scouts.'
        : resume.winRatio < 0.64
          ? 'DWCS scouts look for a stronger win percentage (64%+).'
          : ovr < 56
            ? `Current ability (Ovr ${ovr}) needs to reach 56+ before the Contender Series.`
            : resume.loggedWins >= 4 && resume.qualityWins < 1
              ? 'Beat stronger, credible opponents before earning a DWCS look.'
              : `Showcase readiness (${score}/56) needs tougher wins, finishes, or a higher-tier promotion.`;
  return { eligible, score, reason };
}

export function evaluateTufEligibility(save: SaveGame, fighter: Fighter): {
  eligible: boolean;
  score: number;
  reason: string;
} {
  if (!fighter.circuit) {
    return { eligible: false, score: 0, reason: `Already competing on the ${PROMOTION_NAME} roster.` };
  }
  if (fighter.circuit.endsWith(':am')) {
    return { eligible: false, score: 0, reason: 'Amateur fighters must turn pro before TUF casting.' };
  }
  if (hasActivePathwayContract(save, fighter.id) === 'tuf') {
    return { eligible: false, score: 0, reason: 'Currently competing inside the TUF House.' };
  }
  if (hasActivePathwayContract(save, fighter.id) === 'dwcs') {
    return { eligible: false, score: 0, reason: 'Committed to a DWCS showcase bout.' };
  }
  const pw = save.pathways;
  if (pw?.tufCooldownUntil && save.date < pw.tufCooldownUntil) {
    return { eligible: false, score: 0, reason: `Next TUF casting window opens after ${formatDate(pw.tufCooldownUntil)}.` };
  }
  const resume = computeResumeQuality(save, fighter);
  const wins = resume.wins;
  const losses = resume.losses;
  const finishRate = resume.finishRate;
  const ovr = ovrDisplayed(fighter.ratings);
  const fame = Math.max(fighter.fame?.recognition ?? 0, fighter.popularity ?? 0);

  const easyPenalty =
    resume.loggedWins >= 3 ? clamp((resume.easyWins / Math.max(1, resume.loggedWins)) * 8, 0, 6) : 0;

  const score = Math.round(
    ovr * 0.44 +
      resume.qualityWins * 2.1 +
      resume.strongWins * 1.8 -
      losses * 3.8 -
      easyPenalty +
      finishRate * 9 +
      fighter.winStreak * 1.8 +
      fighter.pot * 0.12 +
      fame * 0.12 +
      (resume.orgPrestige - 45) * 0.18
  );
  const minWins = resume.exceptionalProspect ? 3 : 4;
  const eligible =
    wins >= minWins &&
    fighter.winStreak >= 2 &&
    fighter.lossStreak === 0 &&
    resume.winRatio >= 0.58 &&
    losses <= 5 &&
    ovr >= 55 &&
    score >= 50;
  const reason = eligible
    ? `Casting profile ready (${wins}-${losses}, ${resume.qualityWins} quality wins, ${Math.round(finishRate * 100)}% finishes, score ${score}).`
    : wins < minWins
      ? `Need at least ${minWins} pro wins to attract TUF casting producers.`
      : fighter.winStreak < 2 || fighter.lossStreak > 0
        ? 'Need an active 2+ fight win streak for a casting call.'
        : resume.winRatio < 0.58 || losses > 5
          ? 'Need a stronger, cleaner record for The Ultimate Fighter house.'
          : ovr < 55
            ? `Current level (Ovr ${ovr}) is still too green for The Ultimate Fighter house.`
            : `Casting score (${score}/50) needs more convincing regional wins.`;
  return { eligible, score, reason };
}

// ---------------------------------------------------------------------------
// Real UFC Fighter Coach Selection (ZERO duplicate fighters!)
// ---------------------------------------------------------------------------

function deriveCoachProfile(fighter: Fighter): { specialty: PersonalCoachSpecialty; level: number; styleLabel: string } {
  const r = fighter.ratings;
  const candidates: [PersonalCoachSpecialty, number, string][] = [
    ['striking', r.striking, 'Striking & distance'],
    ['wrestling', r.wrestling, 'Wrestling & top pressure'],
    ['grappling', r.grappling, 'Grappling & control'],
    ['submissions', r.submissions, 'Submissions & BJJ'],
    ['cardio', r.cardio, 'Pace & conditioning'],
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  const [topSpec, topVal, label] = candidates[0];
  const spread = topVal - candidates[candidates.length - 1][1];
  const specialty: PersonalCoachSpecialty = spread <= 6 ? 'all-around' : topSpec;
  const styleLabel = specialty === 'all-around' ? 'Well-rounded MMA' : label;
  const level = clamp(Math.round(ovrDisplayed(r) * 0.92 + (fighter.popularity ?? 50) * 0.1), 62, 92);
  return { specialty, level, styleLabel };
}

export function pickTufCoaches(save: SaveGame, divisionId: DivisionId, rng: Rng): TufCoachPair {
  const candidates = Object.values(save.fighters)
    .filter(
      (f) =>
        !f.circuit &&
        !f.retired &&
        f.activityStatus === 'active' &&
        !isPlayerFighter(save, f.id) &&
        !f.isChampion &&
        ovrDisplayed(f.ratings) >= 70
    )
    .sort((a, b) => {
      const sameA = a.divisionId === divisionId ? 10 : 0;
      const sameB = b.divisionId === divisionId ? 10 : 0;
      const scoreA = sameA + ovrDisplayed(a.ratings) + (a.popularity ?? 0) * 0.25;
      const scoreB = sameB + ovrDisplayed(b.ratings) + (b.popularity ?? 0) * 0.25;
      return scoreB - scoreA;
    });

  // Also allow top champions if needed so coaches always feel like recognizable top UFC stars.
  const fallbackStars =
    candidates.length >= 2
      ? candidates
      : Object.values(save.fighters)
          .filter((f) => !f.circuit && !f.retired && !isPlayerFighter(save, f.id))
          .sort((a, b) => ovrDisplayed(b.ratings) + (b.popularity ?? 0) * 0.25 - (ovrDisplayed(a.ratings) + (a.popularity ?? 0) * 0.25));

  if (fallbackStars.length >= 2) {
    const pool = fallbackStars.slice(0, Math.min(18, fallbackStars.length));
    const firstIdx = rng.int(0, Math.min(5, pool.length - 1));
    const coachA = pool[firstIdx];
    const profA = deriveCoachProfile(coachA);
    // Prefer a coach with a contrasting style to create a real team dynamic.
    const rest = pool.filter((f) => f.id !== coachA.id);
    const contrasting = rest.filter((f) => deriveCoachProfile(f).specialty !== profA.specialty);
    const coachB = contrasting.length > 0 ? rng.pick(contrasting.slice(0, Math.min(6, contrasting.length))) : rng.pick(rest.slice(0, Math.min(6, rest.length)));
    const profB = deriveCoachProfile(coachB);

    return {
      teamAName: `Team ${coachA.lastName}`,
      teamACoach: coachA.name,
      teamBName: `Team ${coachB.lastName}`,
      teamBCoach: coachB.name,
      teamACoachId: coachA.id,
      teamBCoachId: coachB.id,
      teamASpecialty: profA.specialty,
      teamBSpecialty: profB.specialty,
      teamACoachLevel: profA.level,
      teamBCoachLevel: profB.level,
      teamAStyleLabel: profA.styleLabel,
      teamBStyleLabel: profB.styleLabel,
    };
  }

  return { ...TUF_COACH_PAIRS[(ensurePathwaysState(save).tufSeason - 1) % TUF_COACH_PAIRS.length] };
}

function makeTempTufPersonalCoach(season: TufSeasonState, team: 'A' | 'B', startedOn: IsoDate): PersonalCoach {
  const isA = team === 'A';
  const coachId = isA ? season.coaches.teamACoachId : season.coaches.teamBCoachId;
  const coachName = isA ? season.coaches.teamACoach : season.coaches.teamBCoach;
  const specialty = (isA ? season.coaches.teamASpecialty : season.coaches.teamBSpecialty) ?? 'all-around';
  const level = (isA ? season.coaches.teamACoachLevel : season.coaches.teamBCoachLevel) ?? 78;
  const styleLabel = (isA ? season.coaches.teamAStyleLabel : season.coaches.teamBStyleLabel) ?? COACH_SPECIALTY_LABEL[specialty];
  return {
    id: `tuf-coach-${season.season}-${coachId ?? team}`,
    name: coachName,
    specialty,
    level,
    experienceYears: 10,
    monthlyFee: 0,
    affiliatedGymId: null,
    hiredOn: startedOn,
    monthsTogether: 2,
    synergy: 68,
    summary: `Temporary The Ultimate Fighter Season ${season.season} head coach (${styleLabel}). Your permanent coach returns when the season concludes.`,
    isReal: Boolean(coachId),
  };
}

export function restoreOriginalCoach(save: SaveGame, season: TufSeasonState): void {
  const backup = season.originalCoachBackup;
  if (!backup || backup.restored) return;
  const fighter = save.fighters[backup.fighterId];
  if (!fighter) {
    backup.restored = true;
    return;
  }
  // Only overwrite if the fighter is still holding the temporary TUF coach (never clobber an explicit later hire).
  if (fighter.personalCoach?.id === backup.tufCoachId || fighter.personalCoach?.id?.startsWith(`tuf-coach-${season.season}-`)) {
    fighter.personalCoach = backup.personalCoach ? { ...backup.personalCoach } : null;
    fighter.relationships.coach = backup.relationshipsCoach;
  }
  backup.restored = true;
}

// ---------------------------------------------------------------------------
// Events, Bouts & Temporary Contracts
// ---------------------------------------------------------------------------

function createPathwayEvent(
  save: SaveGame,
  kind: 'tuf' | 'dwcs',
  name: string,
  date: IsoDate
): FightCardEvent {
  const key = kind === 'tuf' ? 'tufEvent' : 'dwcsEvent';
  const num = (save.counters[key] = (save.counters[key] ?? 0) + 1);
  const id = `${kind}-event-${num}`;
  const event: FightCardEvent = {
    id,
    name,
    date,
    city: 'Las Vegas',
    country: 'United States',
    countryCode: 'US',
    venue: 'UFC Apex',
    tier: 'apex',
    boutIds: [],
    status: 'announced',
    attendance: null,
    drawScore: kind === 'dwcs' ? 40 : 35,
    fightOfTheNightBoutId: null,
    performanceBonusFighterIds: [],
    bonusAmount: 0,
    plannedBouts: 1,
    plannedMain: 1,
    plannedPrelim: 0,
    plannedEarly: 0,
    announcedBoutIds: [],
    weighInBoutIds: [],
    contestedBoutIds: [],
    canceledBoutIds: [],
    promotionId: kind === 'tuf' ? TUF_PROMOTION_ID : DWCS_PROMOTION_ID,
  };
  save.events[id] = event;
  return event;
}

function createPathwayBout(
  save: SaveGame,
  event: FightCardEvent,
  fighterA: Fighter,
  fighterB: Fighter,
  kind: 'tuf' | 'dwcs',
  reason: string,
  isFinale = false
): Bout {
  const id = `bout-${++save.counters.bout}`;
  const bout: Bout = {
    id,
    eventId: event.id,
    date: event.date,
    fighterAId: fighterA.id,
    fighterBId: fighterB.id,
    divisionId: fighterA.divisionId,
    contractedWeightLb: contractedWeight(fighterA.divisionId, false),
    scheduledRounds: 3,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    isMainEvent: isFinale || kind === 'dwcs',
    isCoMain: false,
    cardSegment: 'main',
    boutOrder: 1,
    isCatchweight: false,
    status: 'scheduled',
    resultId: null,
    bookedOn: save.date,
    replacementHistory: [],
    cancelReason: null,
    purseA: kind === 'dwcs' ? { show: 5000, win: 5000 } : isFinale ? { show: 10000, win: 10000 } : { show: 0, win: 0 },
    purseB: kind === 'dwcs' ? { show: 5000, win: 5000 } : isFinale ? { show: 10000, win: 10000 } : { show: 0, win: 0 },
    weighInA: null,
    weighInB: null,
    bookingReason: reason,
    bookingKind: kind,
    pathwayKind: kind,
  };
  save.bouts[id] = bout;
  event.boutIds.push(id);
  event.announcedBoutIds.push(id);
  return bout;
}

function createTemporaryPathwayContract(
  save: SaveGame,
  fighter: Fighter,
  kind: 'tuf' | 'dwcs',
  endDate: IsoDate | null,
  note: string
): Contract {
  const prevId = fighter.contractId ?? null;
  const counterKey = kind === 'tuf' ? 'tufContract' : 'dwcsContract';
  const n = (save.counters[counterKey] = (save.counters[counterKey] ?? 0) + 1);
  const contract: Contract = {
    id: `contract-${fighter.id}-${kind}-${n}`,
    fighterId: fighter.id,
    promotion: kind === 'tuf' ? 'The Ultimate Fighter' : "Dana White's Contender Series",
    promotionId: kind === 'tuf' ? TUF_PROMOTION_ID : DWCS_PROMOTION_ID,
    startDate: save.date,
    endCondition: kind === 'tuf' ? 'date' : 'fights-exhausted',
    endDate,
    terms: {
      fights: kind === 'tuf' ? 3 : 1,
      showPay: kind === 'dwcs' ? 5000 : 0,
      winBonus: kind === 'dwcs' ? 5000 : 0,
      signingBonus: 0,
      ppvPoints: 0,
      championEscalator: 0,
      mainEventBonus: 0,
      shortNoticeBonus: 0,
      guaranteedMinimum: 0,
      performanceBonusEligible: false,
      exclusive: true,
    },
    fightsRemaining: kind === 'tuf' ? 3 : 1,
    status: 'active',
    isSimulated: true,
    minimumTurnaroundDays: kind === 'tuf' ? 14 : 35,
    injuryExtension: false,
    championClause: false,
    weightClassClause: fighter.divisionId,
    negotiationHistory: [],
    signedOn: save.date,
    note,
    contractKind: kind,
    savedPreviousContractId: prevId,
  };
  save.contracts[contract.id] = contract;
  fighter.contractId = contract.id;
  return contract;
}

function endTemporaryPathwayContract(
  save: SaveGame,
  fighter: Fighter,
  tempContractId: ContractId | null | undefined,
  savedPreviousContractId: ContractId | null | undefined,
  signedToUfc: boolean,
  rng: Rng,
  contractNote: string
): void {
  if (tempContractId && save.contracts[tempContractId]) {
    save.contracts[tempContractId].status = 'expired';
    save.contracts[tempContractId].fightsRemaining = 0;
  }
  if (signedToUfc) {
    fighter.circuit = null;
    const ufcContract = generateContract(fighter, save, rng, {
      isPlayerFighter: isPlayerFighter(save, fighter.id),
      fights: 4,
      note: contractNote,
    });
    save.contracts[ufcContract.id] = ufcContract;
    fighter.contractId = ufcContract.id;
    return;
  }
  // Restore underlying regional contract cleanly so the fighter can immediately resume their circuit career.
  if (savedPreviousContractId && save.contracts[savedPreviousContractId]) {
    const prev = save.contracts[savedPreviousContractId];
    if (prev.status === 'active' && prev.fightsRemaining > 0) {
      fighter.contractId = prev.id;
      return;
    }
  }
  fighter.contractId = null;
}

// ---------------------------------------------------------------------------
// Training schedule & sparring partners
// ---------------------------------------------------------------------------

function focusForCategory(cat: TufTrainingCategory): CampFocus {
  switch (cat) {
    case 'striking':
      return { striking: 0.44, grappling: 0.08, wrestling: 0.12, submissions: 0.06, cardio: 0.2, durability: 0.1 };
    case 'boxing':
      return { striking: 0.5, grappling: 0.06, wrestling: 0.1, submissions: 0.04, cardio: 0.2, durability: 0.1 };
    case 'wrestling':
      return { striking: 0.1, grappling: 0.2, wrestling: 0.42, submissions: 0.08, cardio: 0.16, durability: 0.04 };
    case 'bjj':
      return { striking: 0.06, grappling: 0.34, wrestling: 0.12, submissions: 0.36, cardio: 0.08, durability: 0.04 };
    case 'clinch':
      return { striking: 0.18, grappling: 0.24, wrestling: 0.32, submissions: 0.06, cardio: 0.14, durability: 0.06 };
    case 'defense':
      return { striking: 0.2, grappling: 0.14, wrestling: 0.16, submissions: 0.06, cardio: 0.16, durability: 0.28 };
    case 'tactics':
      return { striking: 0.22, grappling: 0.18, wrestling: 0.18, submissions: 0.14, cardio: 0.14, durability: 0.14 };
    case 'conditioning':
      return { striking: 0.12, grappling: 0.1, wrestling: 0.12, submissions: 0.06, cardio: 0.48, durability: 0.12 };
    case 'scrimmage':
      return { striking: 0.22, grappling: 0.18, wrestling: 0.2, submissions: 0.14, cardio: 0.18, durability: 0.08 };
    case 'recovery':
    case 'weigh-in':
    case 'fight-day':
    default:
      return evenFocus();
  }
}

const SESSION_META: Record<TufTrainingCategory, { title: string; intensity: number; note: string }> = {
  striking: { title: 'Kickboxing & range drills', intensity: 0.72, note: 'Footwork, kicks, and distance management.' },
  boxing: { title: 'Boxing & pad work', intensity: 0.7, note: 'Combination rhythm, jab setups, and crisp hands.' },
  wrestling: { title: 'Wrestling & takedowns', intensity: 0.8, note: 'Entries, chain wrestling, wall work, and top rides.' },
  bjj: { title: 'BJJ & mat work', intensity: 0.68, note: 'Guard retention, positional escapes, and submission chains.' },
  clinch: { title: 'Clinch fighting & knees', intensity: 0.74, note: 'Pummeling, dirty boxing, short elbows, and trips.' },
  defense: { title: 'Defense & counter drills', intensity: 0.6, note: 'Head movement, frames, sprawl timing, and counters.' },
  tactics: { title: 'Film study & game plan', intensity: 0.45, note: 'Breaking down opponent habits and round management.' },
  conditioning: { title: 'Strength & conditioning', intensity: 0.78, note: 'Interval rounds, anaerobic recovery, and pace.' },
  recovery: { title: 'Recovery & mobility', intensity: 0.25, note: 'Light flow, ice bath, sleep focus, and tissue care.' },
  scrimmage: { title: 'Team sparring scrimmage', intensity: 0.84, note: 'Live rounds against teammates with coaches scoring.' },
  'weigh-in': { title: 'Weight cut & official weigh-in', intensity: 0.35, note: 'Making weight safely and starting rehydration.' },
  'fight-day': { title: 'Fight day walkout', intensity: 0.2, note: 'Warm-up, hand wraps, and final corner check-in.' },
};

export function buildCoachWeeklyPlan(
  season: TufSeasonState,
  team: 'A' | 'B',
  weekNumber: number,
  weekStartDate: IsoDate,
  upcomingPlayerBoutDate: IsoDate | null,
  hasBlockingInjury: boolean
): TufTrainingSession[] {
  const specialty = (team === 'A' ? season.coaches.teamASpecialty : season.coaches.teamBSpecialty) ?? 'all-around';
  const fatigue = season.playerFatigue ?? 18;

  const baseBySpecialty: Record<PersonalCoachSpecialty, TufTrainingCategory[]> = {
    striking: ['boxing', 'striking', 'defense', 'conditioning', 'clinch', 'tactics', 'recovery'],
    wrestling: ['wrestling', 'clinch', 'conditioning', 'wrestling', 'scrimmage', 'tactics', 'recovery'],
    grappling: ['bjj', 'wrestling', 'clinch', 'bjj', 'defense', 'tactics', 'recovery'],
    submissions: ['bjj', 'defense', 'bjj', 'clinch', 'scrimmage', 'tactics', 'recovery'],
    cardio: ['conditioning', 'boxing', 'wrestling', 'conditioning', 'striking', 'tactics', 'recovery'],
    jkd: ['striking', 'defense', 'tactics', 'conditioning', 'boxing', 'clinch', 'recovery'],
    'stockton-pressure': ['boxing', 'conditioning', 'bjj', 'defense', 'clinch', 'scrimmage', 'recovery'],
    'all-around': ['striking', 'wrestling', 'bjj', 'conditioning', 'scrimmage', 'defense', 'recovery'],
  };

  const pattern = [...baseBySpecialty[specialty]];
  if (weekNumber % 2 === 0 && !hasBlockingInjury) {
    pattern[4] = 'scrimmage';
  }
  if (fatigue >= 58 || hasBlockingInjury) {
    pattern[3] = 'recovery';
    pattern[4] = 'tactics';
  }

  return pattern.map((cat, idx) => {
    const date = addDays(weekStartDate, idx);
    let finalCat = cat;
    if (upcomingPlayerBoutDate) {
      const diff = daysBetween(date, upcomingPlayerBoutDate);
      if (diff === 0) finalCat = 'fight-day';
      else if (diff === 1) finalCat = 'weigh-in';
      else if (diff === 2 || diff === 3) finalCat = 'tactics';
      else if (diff <= 5 && finalCat === 'scrimmage') finalCat = 'recovery';
    }
    const meta = SESSION_META[finalCat];
    const effortScale = season.effortLevel === 'light' ? 0.85 : season.effortLevel === 'hard' ? 1.12 : 1.0;
    return {
      dayIndex: idx,
      week: weekNumber,
      date,
      title: meta.title,
      category: finalCat,
      intensity: clamp(meta.intensity * effortScale, 0.15, 0.95),
      focus: focusForCategory(finalCat),
      note: meta.note,
    };
  });
}

export function assignSparringPartners(save: SaveGame, season: TufSeasonState, weekNumber: number): void {
  for (const team of ['A', 'B'] as const) {
    const members = season.participants.filter((p) => p.team === team);
    if (members.length < 2) continue;
    for (let i = 0; i < members.length; i++) {
      const me = members[i];
      const f = save.fighters[me.fighterId];
      const myOvr = f ? ovrDisplayed(f.ratings) : 65;
      const others = members
        .filter((o) => o.fighterId !== me.fighterId)
        .sort((a, b) => {
          const fa = save.fighters[a.fighterId];
          const fb = save.fighters[b.fighterId];
          const dA = Math.abs((fa ? ovrDisplayed(fa.ratings) : 65) - myOvr);
          const dB = Math.abs((fb ? ovrDisplayed(fb.ratings) : 65) - myOvr);
          return dA - dB;
        });
      // Rotate sparring partners across the season so teammates get varied looks.
      const pick = others[(weekNumber + i) % others.length];
      me.sparringPartnerId = pick?.fighterId ?? null;
    }
  }
}

function buildRoundDates(startDate: IsoDate, durationWeeks: number) {
  const totalDays = Math.max(21, Math.round(durationWeeks * 7));
  const at = (frac: number) => addDays(startDate, Math.max(3, Math.round(totalDays * frac)));
  return {
    quarterfinals: [at(0.25), at(0.375), at(0.5), at(0.625)],
    semifinals: [at(0.75), at(0.875)],
    finale: addDays(startDate, totalDays),
  };
}

function scheduleTufMatch(
  save: SaveGame,
  season: TufSeasonState,
  match: TufMatch,
  date: IsoDate,
  label: string
): void {
  const fa = save.fighters[match.fighterAId];
  const fb = save.fighters[match.fighterBId];
  if (!fa || !fb) return;
  const event = createPathwayEvent(save, 'tuf', `TUF Season ${season.season}: ${label}`, date);
  const bout = createPathwayBout(
    save,
    event,
    fa,
    fb,
    'tuf',
    `The Ultimate Fighter Season ${season.season} (${match.round})`,
    match.round === 'finale'
  );
  match.date = date;
  match.eventId = event.id;
  match.boutId = bout.id;
  fa.nextBoutId = bout.id;
  fb.nextBoutId = bout.id;
}

// ---------------------------------------------------------------------------
// Starting & advancing a full TUF season
// ---------------------------------------------------------------------------

/**
 * Starts a full multi-week The Ultimate Fighter season (default 8 weeks / 56 days) featuring:
 *  - Two real, active UFC fighters as opposing coaches (no duplicates!)
 *  - Temporary coach assignment for the player (original coach saved & restored afterward)
 *  - Exclusive TUF contract for the season duration
 *  - Coach-planned weekly training schedules & rotating team sparring partners
 *  - Real calendar-dated bouts using the standard fight engine
 */
export function startTufSeason(
  save: SaveGame,
  playerFighter: Fighter,
  opts?: { durationWeeks?: number; coaches?: TufCoachPair; playerTeam?: 'A' | 'B' }
): TufSeasonState | null {
  const pw = ensurePathwaysState(save);
  if (pw.activeTuf) return pw.activeTuf;

  const durationWeeks = Math.max(3, opts?.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS);
  const rng = new Rng(hashString(`tuf-${save.seed}-${pw.tufSeason}-${playerFighter.id}`));
  const coaches = opts?.coaches ?? pickTufCoaches(save, playerFighter.divisionId, rng);
  const playerTeam = opts?.playerTeam ?? 'A';

  // Prefer regional/unranked prospects near the player's level so the cast feels authentic.
  const allCandidates = Object.values(save.fighters)
    .filter(
      (f) =>
        f.id !== playerFighter.id &&
        f.divisionId === playerFighter.divisionId &&
        !f.retired &&
        !f.isChampion &&
        f.id !== coaches.teamACoachId &&
        f.id !== coaches.teamBCoachId &&
        !hasLiveBooking(save, f)
    )
    .sort((a, b) => {
      const regA = a.circuit ? -10 : 0;
      const regB = b.circuit ? -10 : 0;
      const dA = Math.abs(ovrDisplayed(a.ratings) - ovrDisplayed(playerFighter.ratings)) + regA;
      const dB = Math.abs(ovrDisplayed(b.ratings) - ovrDisplayed(playerFighter.ratings)) + regB;
      return dA - dB;
    })
    .slice(0, 7);

  if (allCandidates.length < 7) return null;

  const otherTeam: 'A' | 'B' = playerTeam === 'A' ? 'B' : 'A';
  const participants: TufParticipant[] = [
    {
      fighterId: playerFighter.id,
      name: playerFighter.name,
      team: playerTeam,
      eliminatedRound: null,
      isPlayer: true,
      chemistry: 72,
      seasonWins: 0,
      seasonFinishes: 0,
      peakExcitement: 0,
      totalSkillDelta: 0,
    },
    ...allCandidates.map((f, idx) => ({
      fighterId: f.id,
      name: f.name,
      team: (idx % 2 === 0 ? otherTeam : playerTeam) as 'A' | 'B',
      eliminatedRound: null,
      isPlayer: false,
      chemistry: rng.int(55, 82),
      seasonWins: 0,
      seasonFinishes: 0,
      peakExcitement: 0,
      totalSkillDelta: 0,
    })),
  ];

  const roundDates = buildRoundDates(save.date, durationWeeks);
  const endDate = roundDates.finale;
  const teamA = participants.filter((p) => p.team === 'A');
  const teamB = participants.filter((p) => p.team === 'B');
  const matches: TufMatch[] = [];
  for (let i = 0; i < Math.min(teamA.length, teamB.length); i++) {
    matches.push({
      id: `tuf-${pw.tufSeason}-qf-${i + 1}`,
      round: 'quarterfinal',
      fighterAId: teamA[i].fighterId,
      fighterBId: teamB[i].fighterId,
      winnerId: null,
      finished: false,
      summary: null,
      date: roundDates.quarterfinals[i] ?? roundDates.quarterfinals[0],
    });
  }

  // Put the player's quarterfinal bout on QF slot 2 so they get real camp & house weeks first.
  const playerQfIdx = matches.findIndex((m) => m.fighterAId === playerFighter.id || m.fighterBId === playerFighter.id);
  if (playerQfIdx >= 0 && matches.length > 1 && playerQfIdx !== 1) {
    const tmp = matches[1].date;
    matches[1].date = matches[playerQfIdx].date;
    matches[playerQfIdx].date = tmp;
  }

  const savedPreviousContractId = playerFighter.contractId ?? null;
  const tufContract = createTemporaryPathwayContract(
    save,
    playerFighter,
    'tuf',
    endDate,
    `Exclusive The Ultimate Fighter Season ${pw.tufSeason} contract (${durationWeeks} weeks). Competing outside TUF is suspended until the season concludes.`
  );

  const season: TufSeasonState = {
    season: pw.tufSeason,
    name: `The Ultimate Fighter ${pw.tufSeason}: ${coaches.teamAName} vs ${coaches.teamBName}`,
    divisionId: playerFighter.divisionId,
    startedOn: save.date,
    endDate,
    durationWeeks,
    currentWeek: 1,
    lastProcessedDate: save.date,
    coaches,
    playerFighterId: playerFighter.id,
    playerTeam,
    tufContractId: tufContract.id,
    savedPreviousContractId,
    originalCoachBackup: null,
    participants,
    matches,
    status: 'active',
    championId: null,
    signedFighterIds: [],
    contractDecisions: [],
    teamMoraleA: 74,
    teamMoraleB: 74,
    playerFatigue: 18,
    playerMotivation: 82,
    weeklyPlan: [],
    houseLog: [],
    coachFeedback: [],
    lastTrainingWeek: 0,
    roundDates,
    finaleResolved: false,
    effortLevel: 'balanced',
  };

  // Back up the player's permanent personal coach & install the TUF coach temporarily.
  const tempCoach = makeTempTufPersonalCoach(season, playerTeam, save.date);
  season.originalCoachBackup = {
    fighterId: playerFighter.id,
    personalCoach: playerFighter.personalCoach ? { ...playerFighter.personalCoach } : null,
    gymId: playerFighter.gymId,
    relationshipsCoach: playerFighter.relationships.coach,
    tufCoachId: tempCoach.id,
    restored: false,
  };
  playerFighter.personalCoach = tempCoach;
  playerFighter.relationships.coach = clamp(68, 40, 95);

  assignSparringPartners(save, season, 1);
  const playerQf = matches.find((m) => m.fighterAId === playerFighter.id || m.fighterBId === playerFighter.id);
  season.weeklyPlan = buildCoachWeeklyPlan(
    season,
    playerTeam,
    1,
    save.date,
    playerQf?.date ?? null,
    !canCompete(playerFighter, save.date).ok
  );

  // Schedule all quarterfinal bouts as real FightCardEvents & Bouts on their dates.
  for (let i = 0; i < matches.length; i++) {
    scheduleTufMatch(save, season, matches[i], matches[i].date ?? roundDates.quarterfinals[0], `Quarterfinal ${i + 1}`);
  }

  season.houseLog!.unshift({
    date: save.date,
    week: 1,
    kind: 'house',
    title: 'Welcome to the TUF House',
    detail: `${playerFighter.name} joins ${playerTeam === 'A' ? coaches.teamAName : coaches.teamBName} under head coach ${playerTeam === 'A' ? coaches.teamACoach : coaches.teamBCoach}. ${durationWeeks}-week season underway.`,
    moraleDelta: 4,
  });
  const coachName = playerTeam === 'A' ? coaches.teamACoach : coaches.teamBCoach;
  const specLabel = COACH_SPECIALTY_LABEL[(playerTeam === 'A' ? coaches.teamASpecialty : coaches.teamBSpecialty) ?? 'all-around'];
  season.coachFeedback!.unshift(`${coachName}: "We lean on ${specLabel.toLowerCase()} here. Follow the schedule, recover smart, and stay sharp."`);

  pw.activeTuf = season;
  pw.pendingTufInvite = null;

  pushNews(save, {
    date: save.date,
    headline: `TUF Season ${season.season} kicks off: ${coaches.teamAName} vs ${coaches.teamBName}`,
    body: `${playerFighter.name} enters the ${durationWeeks}-week ${DIVISION_BY_ID[season.divisionId].name} bracket under ${coachName}.`,
    tags: ['tuf', season.divisionId],
    fighterIds: [playerFighter.id],
    importance: 4,
  });

  return season;
}

/**
 * Advances one calendar day inside an active TUF season (called daily from `tick.ts`).
 * Handles weekly coach-planned training, sparring rotation, realistic development & existing
 * unmodified injury risk, house life events, morale/fatigue, and season conclusion.
 */
export function runTufDay(save: SaveGame, rng: Rng, headlines: string[]): void {
  const pw = save.pathways;
  const season = pw?.activeTuf;
  if (!season || season.status !== 'active') return;
  // Reconcile canceled, missing, or stalled TUF bouts before running the day's house events.
  reconcileActiveTufSeason(save, rng);
  if (!pw.activeTuf || pw.activeTuf.status !== 'active') return;

  if (season.lastProcessedDate === save.date) return;
  season.lastProcessedDate = save.date;

  const playerId = season.playerFighterId ?? save.player.fighterId;
  const player = playerId ? save.fighters[playerId] : null;
  const team = season.playerTeam ?? 'A';
  const coachName = team === 'A' ? season.coaches.teamACoach : season.coaches.teamBCoach;
  const coachLevel = (team === 'A' ? season.coaches.teamACoachLevel : season.coaches.teamBCoachLevel) ?? 78;
  const daysElapsed = Math.max(0, daysBetween(season.startedOn, save.date));
  const durationWeeks = season.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS;
  const week = clamp(Math.floor(daysElapsed / 7) + 1, 1, durationWeeks + 1);
  season.currentWeek = week;
  season.houseLog ??= [];
  season.coachFeedback ??= [];

  const upcomingPlayerMatch = season.matches.find(
    (m) => !isTufMatchResolved(m) && (m.fighterAId === playerId || m.fighterBId === playerId)
  );
  const todaysSession = season.weeklyPlan?.find((s) => s.date === save.date) ?? null;

  // Apply daily fatigue & recovery effects based on coach's planned session.
  if (todaysSession && player) {
    const f = season.playerFatigue ?? 18;
    const delta =
      todaysSession.category === 'recovery'
        ? -12
        : todaysSession.category === 'tactics' || todaysSession.category === 'fight-day'
          ? -5
          : todaysSession.category === 'weigh-in'
            ? 8
            : Math.round((todaysSession.intensity - 0.42) * 14);
    season.playerFatigue = clamp(f + delta, 5, 95);

    if (todaysSession.category === 'weigh-in') {
      season.houseLog.unshift({
        date: save.date,
        week,
        kind: 'weigh-in',
        title: 'Official TUF Weigh-In',
        detail: `${player.name} cuts down and hits the scale ahead of tomorrow's bout.`,
        fatigueDelta: delta,
      });
    } else if (todaysSession.category === 'fight-day') {
      season.houseLog.unshift({
        date: save.date,
        week,
        kind: 'fight-prep',
        title: 'Fight Day Inside the House',
        detail: `${coachName} runs a light morning shakeout and locks in the game plan.`,
      });
    }
  }

  // Start of a new training week: coach builds next week's plan, rotates partners, runs development.
  if (player && week !== (season.lastTrainingWeek ?? 0) && week <= durationWeeks) {
    season.lastTrainingWeek = week;
    assignSparringPartners(save, season, week);
    const hasInjury = !canCompete(player, save.date).ok;
    season.weeklyPlan = buildCoachWeeklyPlan(season, team, week, save.date, upcomingPlayerMatch?.date ?? null, hasInjury);

    // Aggregate average weekly focus from coach plan.
    const avgFocus: CampFocus = { striking: 0, grappling: 0, wrestling: 0, submissions: 0, cardio: 0, durability: 0 };
    for (const s of season.weeklyPlan) {
      for (const k of Object.keys(avgFocus) as RatingKey[]) {
        avgFocus[k] += s.focus[k] / season.weeklyPlan.length;
      }
    }
    const avgIntensity = season.weeklyPlan.reduce((sum, s) => sum + s.intensity, 0) / Math.max(1, season.weeklyPlan.length);

    const participant = season.participants.find((p) => p.fighterId === player.id);
    const partner = participant?.sparringPartnerId ? save.fighters[participant.sparringPartnerId] : null;
    const partnerRatings = partner
      ? partner.ratings
      : { striking: 62, grappling: 62, wrestling: 62, submissions: 62, cardio: 64, durability: 64 };

    const fatiguePenalty = (season.playerFatigue ?? 18) > 70 ? 0.72 : (season.playerFatigue ?? 18) > 50 ? 0.88 : 1.0;
    const capacity = trainingCapacityOf(player, save.date);
    const deltas = developWeek(
      player,
      save.date,
      {
        trainingQuality: clamp(0.62 * fatiguePenalty, 0.35, 0.78),
        focus: avgFocus,
        coaching: coachLevel,
        partners: partnerRatings,
        activity: 0.9,
        longevity: player.longevity,
        difficultyScale: 0.85,
        trainingCapacity: capacity,
      },
      rng
    );
    const prevOvr = ovrDisplayed(player.ratings);
    player.ratings = applyDeltas(player.ratings, deltas);
    player.subAttributes = developSubAttributesWeek(player, avgFocus, deltas, 'balanced');
    const ovrDiff = ovrDisplayed(player.ratings) - prevOvr;
    if (participant) participant.totalSkillDelta = Number(((participant.totalSkillDelta ?? 0) + ovrDiff).toFixed(2));

    // Reuse existing unmodified injury & wear system!
    applyWear(player, { neurological: 0.04 * avgIntensity, joint: 0.08 * avgIntensity, body: 0.05 * avgIntensity }, 1.0);
    const rolledInj = rollTrainingInjury(
      player,
      {
        intensity: avgIntensity,
        hardSparring: season.effortLevel === 'hard' ? 72 : season.effortLevel === 'light' ? 35 : 55,
        safety: 70,
        cause: 'training',
        difficultyScale: 1,
      },
      save.date,
      rng
    );
    if (rolledInj) {
      player.injuries.push(rolledInj);
      season.houseLog.unshift({
        date: save.date,
        week,
        kind: 'injury',
        title: `Training setback: ${rolledInj.type}`,
        detail: `Medical staff evaluate ${player.name}. Coach ${coachName} dials back hard sparring.`,
        moraleDelta: -4,
      });
      headlines.push(`TUF House: ${player.name} picked up a ${rolledInj.type.toLowerCase()} in training.`);
    }

    // House life & team discussion flavor event (lightweight, never micromanagement).
    const houseEvents = [
      {
        kind: 'activity' as const,
        title: 'Team dinner & film session',
        detail: `${team === 'A' ? season.coaches.teamAName : season.coaches.teamBName} watches tape together and talks shop late into the evening.`,
        morale: 3,
      },
      {
        kind: 'house' as const,
        title: 'Tension in the TUF House',
        detail: 'A heated exchange over matchups gets everyone fired up before sparring.',
        morale: rng.chance(0.55) ? 2 : -3,
      },
      {
        kind: 'recovery' as const,
        title: 'Team recovery session',
        detail: 'Ice baths, mobility work, and a lighter afternoon keep bodies fresh.',
        morale: 2,
      },
      {
        kind: 'training' as const,
        title: 'Hard intrasquad scrimmage',
        detail: `${partner ? `Paired with ${partner.name}` : 'Full team rounds'} pushed the pace with coaches keeping score.`,
        morale: 2,
      },
    ];
    const picked = rng.pick(houseEvents);
    if (team === 'A') season.teamMoraleA = clamp(season.teamMoraleA + picked.morale, 25, 100);
    else season.teamMoraleB = clamp(season.teamMoraleB + picked.morale, 25, 100);
    season.playerMotivation = clamp((season.playerMotivation ?? 80) + (picked.morale > 0 ? 2 : -1), 30, 100);
    season.houseLog.unshift({
      date: save.date,
      week,
      kind: picked.kind,
      title: picked.title,
      detail: picked.detail,
      moraleDelta: picked.morale,
    });

    const coachLines = [
      `${coachName}: "Keep working with ${partner?.name ?? 'the room'}. Your timing looks sharper this week."`,
      `${coachName}: "${(season.playerFatigue ?? 0) > 55 ? 'Back off the gas a touch so we peak for fight night.' : 'Great energy in the room. Stay disciplined in the transitions.'}"`,
      `${coachName}: "Trust the ${COACH_SPECIALTY_LABEL[(team === 'A' ? season.coaches.teamASpecialty : season.coaches.teamBSpecialty) ?? 'all-around'].toLowerCase()} base and make them fight at your pace."`,
    ];
    season.coachFeedback.unshift(rng.pick(coachLines));
    if (season.coachFeedback.length > 16) season.coachFeedback.length = 16;
    if (season.houseLog.length > 36) season.houseLog.length = 36;
  }

  // Safety check: if all bouts are resolved or finale is done, wrap up cleanly.
  if (season.status === 'active' && season.finaleResolved) {
    concludeTufSeason(save, season, rng);
  }
}

function isTufMatchResolved(match: TufMatch): boolean {
  return Boolean(match.winnerId || match.canceled);
}

function tufRoundNumber(round: TufMatch['round']): 1 | 2 | 3 {
  return round === 'quarterfinal' ? 1 : round === 'semifinal' ? 2 : 3;
}

function isFighterMissingOrRetired(save: SaveGame, fighterId: FighterId): boolean {
  const f = save.fighters[fighterId];
  return !f || Boolean(f.retired);
}

function didFighterMissWeighIn(save: SaveGame, bout: Bout, fighterId: FighterId): boolean {
  const isA = bout.fighterAId === fighterId;
  const recorded = isA ? bout.weighInA : bout.weighInB;
  if (recorded && !recorded.madeWeight) return true;
  const ws = save.weighIns?.[bout.id];
  if (ws) {
    if (ws.player?.fighterId === fighterId && (!ws.player.madeWeight || ws.player.outcome === 'pulled-out')) {
      return true;
    }
    if (ws.opponent?.fighterId === fighterId && (!ws.opponent.madeWeight || ws.opponent.outcome === 'pulled-out')) {
      return true;
    }
  }
  return false;
}

function determineTufForfeitOutcome(
  save: SaveGame,
  bout: Bout,
  reason: string
): { winnerId: FighterId | null; loserId: FighterId | null; kind: 'missed-weight' | 'forfeit' | 'double-miss' | 'canceled'; label: string } {
  const fa = save.fighters[bout.fighterAId];
  const fb = save.fighters[bout.fighterBId];
  const nameA = fa?.name ?? bout.fighterAId;
  const nameB = fb?.name ?? bout.fighterBId;

  const aOutMissing = isFighterMissingOrRetired(save, bout.fighterAId);
  const bOutMissing = isFighterMissingOrRetired(save, bout.fighterBId);
  if (aOutMissing && bOutMissing) {
    return {
      winnerId: null,
      loserId: null,
      kind: 'canceled',
      label: `Canceled: neither ${nameA} nor ${nameB} could compete.`,
    };
  }
  if (aOutMissing) {
    return {
      winnerId: bout.fighterBId,
      loserId: bout.fighterAId,
      kind: 'forfeit',
      label: `${nameB} advanced by forfeit (${nameA} unavailable).`,
    };
  }
  if (bOutMissing) {
    return {
      winnerId: bout.fighterAId,
      loserId: bout.fighterBId,
      kind: 'forfeit',
      label: `${nameA} advanced by forfeit (${nameB} unavailable).`,
    };
  }

  const aMissed = didFighterMissWeighIn(save, bout, bout.fighterAId);
  const bMissed = didFighterMissWeighIn(save, bout, bout.fighterBId);
  if (aMissed && bMissed) {
    return {
      winnerId: null,
      loserId: null,
      kind: 'double-miss',
      label: `Canceled: both ${nameA} and ${nameB} missed weight.`,
    };
  }
  if (aMissed) {
    return {
      winnerId: bout.fighterBId,
      loserId: bout.fighterAId,
      kind: 'missed-weight',
      label: `${nameB} advanced by forfeit (${nameA} missed weight).`,
    };
  }
  if (bMissed) {
    return {
      winnerId: bout.fighterAId,
      loserId: bout.fighterBId,
      kind: 'missed-weight',
      label: `${nameA} advanced by forfeit (${nameB} missed weight).`,
    };
  }

  // Fallback for medical/injury/commission withdrawals before weigh-in records are saved.
  const lowerReason = reason.toLowerCase();
  const mentionsA = Boolean(fa?.name && lowerReason.includes(fa.name.toLowerCase()));
  const mentionsB = Boolean(fb?.name && lowerReason.includes(fb.name.toLowerCase()));
  if (mentionsA && !mentionsB) {
    return {
      winnerId: bout.fighterBId,
      loserId: bout.fighterAId,
      kind: 'forfeit',
      label: `${nameB} advanced by forfeit (${nameA} withdrew: ${reason}).`,
    };
  }
  if (mentionsB && !mentionsA) {
    return {
      winnerId: bout.fighterAId,
      loserId: bout.fighterBId,
      kind: 'forfeit',
      label: `${nameA} advanced by forfeit (${nameB} withdrew: ${reason}).`,
    };
  }

  const aHealthy = fa ? canCompete(fa, save.date).ok : false;
  const bHealthy = fb ? canCompete(fb, save.date).ok : false;
  if (!aHealthy && bHealthy) {
    return {
      winnerId: bout.fighterBId,
      loserId: bout.fighterAId,
      kind: 'forfeit',
      label: `${nameB} advanced by forfeit (${nameA} unable to compete).`,
    };
  }
  if (!bHealthy && aHealthy) {
    return {
      winnerId: bout.fighterAId,
      loserId: bout.fighterBId,
      kind: 'forfeit',
      label: `${nameA} advanced by forfeit (${nameB} unable to compete).`,
    };
  }

  return {
    winnerId: null,
    loserId: null,
    kind: 'canceled',
    label: `Canceled: ${reason || 'the bout could not be held.'}`,
  };
}

function advanceTufBracketIfReady(
  save: SaveGame,
  season: TufSeasonState,
  completedRound: TufMatch['round'],
  rng: Rng
): void {
  if (season.status !== 'active') return;
  const roundMatches = season.matches.filter((m) => m.round === completedRound);
  if (roundMatches.length === 0) return;
  if (!roundMatches.every(isTufMatchResolved)) return;

  const seenWinners = new Set<FighterId>();
  const winners: FighterId[] = [];
  for (const m of roundMatches) {
    if (!m.winnerId) continue;
    if (seenWinners.has(m.winnerId)) continue;
    if (!save.fighters[m.winnerId]) continue;
    seenWinners.add(m.winnerId);
    winners.push(m.winnerId);
  }

  const dates = season.roundDates ?? buildRoundDates(season.startedOn, season.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS);

  if (completedRound === 'quarterfinal') {
    if (season.matches.some((m) => m.round === 'semifinal')) {
      return;
    }
    if (winners.length <= 1) {
      season.finaleResolved = true;
      concludeTufSeason(save, season, rng);
      return;
    }
    const pairedCount = Math.floor(winners.length / 2);
    for (let i = 0; i < pairedCount * 2; i += 2) {
      const sfMatch: TufMatch = {
        id: `tuf-${season.season}-sf-${i / 2 + 1}`,
        round: 'semifinal',
        fighterAId: winners[i],
        fighterBId: winners[i + 1],
        winnerId: null,
        finished: false,
        summary: null,
      };
      season.matches.push(sfMatch);
      const d = dates.semifinals[i / 2] ?? addDays(save.date, 7);
      scheduleTufMatch(save, season, sfMatch, d < save.date ? addDays(save.date, 7) : d, `Semifinal ${i / 2 + 1}`);
    }
    // Odd survivor count after a withdrawal or double miss: grant a real bye into the finale so nobody is stranded.
    if (winners.length % 2 === 1) {
      const byeFighterId = winners[winners.length - 1];
      const byeName = save.fighters[byeFighterId]?.name ?? byeFighterId;
      season.matches.push({
        id: `tuf-${season.season}-sf-bye`,
        round: 'semifinal',
        fighterAId: byeFighterId,
        fighterBId: byeFighterId,
        winnerId: byeFighterId,
        finished: false,
        canceled: false,
        method: 'bye',
        excitementScore: 0,
        summary: `${byeName} advanced to the finale by bye after an opponent withdrawal.`,
      });
    }
    if (season.playerFighterId && isPlayerFighter(save, season.playerFighterId)) {
      addInboxMessage(save, {
        sender: 'system',
        senderName: 'The Ultimate Fighter',
        subject: `TUF Season ${season.season}: Semifinals set`,
        body: `All quarterfinal bouts are resolved. Check the TUF bracket for the semifinal matchups and training schedule.`,
        category: 'career',
        requiresAction: false,
        choices: [{ key: 'ack', label: 'Acknowledge' }],
        linkedFighterId: season.playerFighterId,
        recipientFighterId: season.playerFighterId,
      });
    }
    return;
  }

  if (completedRound === 'semifinal') {
    if (season.matches.some((m) => m.round === 'finale')) {
      return;
    }
    if (winners.length >= 2) {
      const finaleMatch: TufMatch = {
        id: `tuf-${season.season}-finale`,
        round: 'finale',
        fighterAId: winners[0],
        fighterBId: winners[1],
        winnerId: null,
        finished: false,
        summary: null,
      };
      season.matches.push(finaleMatch);
      const d = dates.finale < save.date ? addDays(save.date, 7) : dates.finale;
      scheduleTufMatch(save, season, finaleMatch, d, 'Live Finale');
      season.endDate = d;
      if (season.playerFighterId && isPlayerFighter(save, season.playerFighterId)) {
        addInboxMessage(save, {
          sender: 'system',
          senderName: 'The Ultimate Fighter',
          subject: `TUF Season ${season.season}: Finale locked in`,
          body: `The finalists are decided. One more fight crowns the TUF Season ${season.season} winner.`,
          category: 'career',
          requiresAction: false,
          choices: [{ key: 'ack', label: 'Acknowledge' }],
          linkedFighterId: season.playerFighterId,
          recipientFighterId: season.playerFighterId,
        });
      }
      return;
    }
    // 0 or 1 surviving finalist: no finale can be staged, so conclude the season cleanly.
    season.finaleResolved = true;
    concludeTufSeason(save, season, rng);
    return;
  }

  season.finaleResolved = true;
  concludeTufSeason(save, season, rng);
}

/**
 * Resolves a canceled TUF bout (missed weight, catchweight refusal, injury withdrawal, or
 * any other call to `cancelBout`) so neither the fighter nor the tournament bracket can hang.
 */
export function handleTufBoutCancellation(
  save: SaveGame,
  bout: Bout,
  reason: string,
  rng?: Rng
): boolean {
  const pw = save.pathways;
  const season = pw?.activeTuf;
  if (!season || season.status !== 'active') return false;
  if (bout.pathwayKind !== 'tuf') return false;

  const match = season.matches.find((m) => m.boutId === bout.id);
  if (!match || isTufMatchResolved(match)) return false;

  // Never leave fighter pointers attached to a canceled TUF bout.
  const fa = save.fighters[bout.fighterAId];
  const fb = save.fighters[bout.fighterBId];
  if (fa?.nextBoutId === bout.id) fa.nextBoutId = null;
  if (fb?.nextBoutId === bout.id) fb.nextBoutId = null;

  const usedRng = rng ?? new Rng(hashString(`tuf-cancel-${save.seed}-${season.season}-${bout.id}`));
  const outcome = determineTufForfeitOutcome(save, bout, reason);
  const elimRound = tufRoundNumber(match.round);

  if (outcome.winnerId) {
    match.winnerId = outcome.winnerId;
    match.finished = false;
    match.canceled = false;
    match.method = outcome.kind === 'missed-weight' ? 'forfeit (missed weight)' : 'forfeit';
    match.excitementScore = 0;
    match.summary = outcome.label;

    const winPart = season.participants.find((p) => p.fighterId === outcome.winnerId);
    const losePart = outcome.loserId ? season.participants.find((p) => p.fighterId === outcome.loserId) : null;
    if (winPart) {
      winPart.seasonWins = (winPart.seasonWins ?? 0) + 1;
      if (winPart.team === 'A') season.teamMoraleA = clamp(season.teamMoraleA + 2, 20, 100);
      else season.teamMoraleB = clamp(season.teamMoraleB + 2, 20, 100);
    }
    if (losePart) {
      losePart.eliminatedRound = elimRound;
    }
  } else {
    match.winnerId = null;
    match.finished = false;
    match.canceled = true;
    match.method = outcome.kind === 'double-miss' ? 'canceled (both missed weight)' : 'canceled';
    match.excitementScore = 0;
    match.summary = outcome.label;

    const partA = season.participants.find((p) => p.fighterId === match.fighterAId);
    const partB = season.participants.find((p) => p.fighterId === match.fighterBId);
    if (partA) partA.eliminatedRound = elimRound;
    if (partB) partB.eliminatedRound = elimRound;
  }

  season.houseLog ??= [];
  season.houseLog.unshift({
    date: save.date,
    week: season.currentWeek ?? 1,
    kind: 'elimination',
    title: `${match.round === 'finale' ? 'TUF Finale' : match.round === 'semifinal' ? 'Semifinal' : 'Quarterfinal'} ruling`,
    detail: outcome.label,
  });

  const playerId = season.playerFighterId;
  if (playerId && isPlayerFighter(save, playerId) && (bout.fighterAId === playerId || bout.fighterBId === playerId)) {
    const playerWon = outcome.winnerId === playerId;
    addInboxMessage(save, {
      sender: 'system',
      senderName: 'The Ultimate Fighter',
      subject: playerWon
        ? `TUF Season ${season.season}: Advanced by forfeit`
        : outcome.winnerId === null
          ? `TUF Season ${season.season}: Bout canceled`
          : `TUF Season ${season.season}: Eliminated by forfeit`,
      body: playerWon
        ? `${outcome.label} You advance in the bracket.`
        : `${outcome.label} The rest of the TUF season will continue and your contract and coach will be restored when the season concludes.`,
      category: 'career',
      requiresAction: false,
      choices: [{ key: 'ack', label: 'Acknowledge' }],
      linkedFighterId: playerId,
      recipientFighterId: playerId,
    });
  }

  advanceTufBracketIfReady(save, season, match.round, usedRng);
  return true;
}

/**
 * Safety net that scans an active TUF season for canceled, missing, or stale bouts,
 * advances any completed rounds, and concludes the season if no viable bouts remain.
 */
export function reconcileActiveTufSeason(save: SaveGame, rng?: Rng): void {
  const pw = save.pathways;
  if (!pw?.activeTuf || pw.activeTuf.status !== 'active') return;
  const usedRng = rng ?? new Rng(hashString(`tuf-rec-${save.seed}-${pw.activeTuf.season}-${save.date}`));

  for (let pass = 0; pass < 4; pass++) {
    const season = pw.activeTuf;
    if (!season || season.status !== 'active') return;

    let changed = false;
    for (const m of [...season.matches]) {
      if (isTufMatchResolved(m)) continue;
      const bout = m.boutId ? save.bouts[m.boutId] : null;
      if (!bout) {
        const aOk = !isFighterMissingOrRetired(save, m.fighterAId);
        const bOk = !isFighterMissingOrRetired(save, m.fighterBId);
        const elimRound = tufRoundNumber(m.round);
        if (aOk && !bOk) {
          m.winnerId = m.fighterAId;
          m.canceled = false;
          m.method = 'forfeit';
          m.summary = `${save.fighters[m.fighterAId]?.name ?? m.fighterAId} advanced by forfeit (opponent unavailable).`;
          const losePart = season.participants.find((p) => p.fighterId === m.fighterBId);
          if (losePart) losePart.eliminatedRound = elimRound;
        } else if (!aOk && bOk) {
          m.winnerId = m.fighterBId;
          m.canceled = false;
          m.method = 'forfeit';
          m.summary = `${save.fighters[m.fighterBId]?.name ?? m.fighterBId} advanced by forfeit (opponent unavailable).`;
          const losePart = season.participants.find((p) => p.fighterId === m.fighterAId);
          if (losePart) losePart.eliminatedRound = elimRound;
        } else {
          m.winnerId = null;
          m.canceled = true;
          m.method = 'canceled';
          m.summary = 'Canceled: bout could not be scheduled.';
          const partA = season.participants.find((p) => p.fighterId === m.fighterAId);
          const partB = season.participants.find((p) => p.fighterId === m.fighterBId);
          if (partA) partA.eliminatedRound = elimRound;
          if (partB) partB.eliminatedRound = elimRound;
        }
        const fa = save.fighters[m.fighterAId];
        const fb = save.fighters[m.fighterBId];
        if (m.boutId && fa?.nextBoutId === m.boutId) fa.nextBoutId = null;
        if (m.boutId && fb?.nextBoutId === m.boutId) fb.nextBoutId = null;
        m.finished = false;
        changed = true;
        continue;
      }

      if (bout.status === 'canceled') {
        if (handleTufBoutCancellation(save, bout, bout.cancelReason ?? 'Bout was canceled.', usedRng)) {
          changed = true;
        }
        continue;
      }

      if (bout.status === 'completed' && bout.resultId && save.history.results[bout.resultId]) {
        applyTufBoutResult(save, bout, save.history.results[bout.resultId], usedRng);
        changed = true;
        continue;
      }

      if (isFighterMissingOrRetired(save, bout.fighterAId) || isFighterMissingOrRetired(save, bout.fighterBId)) {
        bout.status = 'canceled';
        bout.cancelReason = bout.cancelReason ?? 'A fighter is no longer available to compete.';
        clearFightWeek(save, bout.id);
        handleTufBoutCancellation(save, bout, bout.cancelReason, usedRng);
        changed = true;
      }
    }

    if (!pw.activeTuf || pw.activeTuf.status !== 'active') return;

    // Ensure completed rounds always trigger the next stage or season conclusion.
    for (const r of ['quarterfinal', 'semifinal', 'finale'] as const) {
      if (pw.activeTuf && pw.activeTuf.status === 'active') {
        const beforeCount = pw.activeTuf.matches.length;
        advanceTufBracketIfReady(save, pw.activeTuf, r, usedRng);
        if (!pw.activeTuf || pw.activeTuf.status !== 'active') return;
        if (pw.activeTuf.matches.length !== beforeCount) changed = true;
      }
    }

    const activeSeason = pw.activeTuf;
    if (!activeSeason || activeSeason.status !== 'active') return;

    if (activeSeason.finaleResolved) {
      concludeTufSeason(save, activeSeason, usedRng);
      return;
    }

    const openMatches = activeSeason.matches.filter((m) => !isTufMatchResolved(m));
    if (openMatches.length === 0) {
      activeSeason.finaleResolved = true;
      concludeTufSeason(save, activeSeason, usedRng);
      return;
    }

    // Past season end window with zero live scheduled bouts: prevent an indefinite hang.
    const liveScheduledCount = openMatches.filter((m) => m.boutId && save.bouts[m.boutId]?.status === 'scheduled').length;
    if (liveScheduledCount === 0 && activeSeason.endDate && save.date > addDays(activeSeason.endDate, 14)) {
      for (const m of openMatches) {
        m.winnerId = null;
        m.canceled = true;
        m.finished = false;
        m.method = 'canceled';
        m.summary = 'Canceled: season window expired with no active bout.';
      }
      activeSeason.finaleResolved = true;
      concludeTufSeason(save, activeSeason, usedRng);
      return;
    }

    if (!changed) break;
  }
}

/** Handles a single resolved TUF bout from the REAL fight engine (`tick.ts -> applyResult`). */
export function applyTufBoutResult(save: SaveGame, bout: Bout, result: FightResult, rng: Rng): void {
  const pw = ensurePathwaysState(save);
  const season = pw.activeTuf;
  if (!season || season.status !== 'active') return;
  const match = season.matches.find((m) => m.boutId === bout.id);
  if (!match || isTufMatchResolved(match)) return;

  let winnerId = result.winnerId;
  let tiebreaker = false;
  if (!winnerId) {
    // Draws/no contests cannot stall a single-elimination bracket: resolve deterministically.
    tiebreaker = true;
    const totals = result.scorecards.reduce(
      (acc, sc) => {
        for (const r of sc.rounds) {
          acc.a += r.a;
          acc.b += r.b;
        }
        return acc;
      },
      { a: 0, b: 0 }
    );
    if (totals.a !== totals.b) {
      winnerId = totals.a > totals.b ? bout.fighterAId : bout.fighterBId;
    } else {
      winnerId = rng.chance(0.5) ? bout.fighterAId : bout.fighterBId;
    }
  }
  const loserId = winnerId === bout.fighterAId ? bout.fighterBId : bout.fighterAId;
  const winner = save.fighters[winnerId];
  const finished = isFinish(result.method);
  const excitement = clamp(Math.round(result.fightQuality ?? 58), 10, 100);

  match.winnerId = winnerId;
  match.finished = finished;
  match.canceled = false;
  match.method = tiebreaker ? `${METHOD_LABEL[result.method]} (tiebreaker)` : METHOD_LABEL[result.method];
  match.excitementScore = excitement;
  match.summary = `${winner?.name ?? winnerId} won by ${match.method}${finished ? ' (finish)' : ''}.`;

  const winPart = season.participants.find((p) => p.fighterId === winnerId);
  const losePart = season.participants.find((p) => p.fighterId === loserId);
  if (winPart) {
    winPart.seasonWins = (winPart.seasonWins ?? 0) + 1;
    if (finished) winPart.seasonFinishes = (winPart.seasonFinishes ?? 0) + 1;
    winPart.peakExcitement = Math.max(winPart.peakExcitement ?? 0, excitement);
    if (winPart.team === 'A') season.teamMoraleA = clamp(season.teamMoraleA + 4, 20, 100);
    else season.teamMoraleB = clamp(season.teamMoraleB + 4, 20, 100);
  }
  if (losePart) {
    losePart.eliminatedRound = tufRoundNumber(match.round);
    losePart.peakExcitement = Math.max(losePart.peakExcitement ?? 0, excitement);
  }

  season.houseLog ??= [];
  season.houseLog.unshift({
    date: result.date,
    week: season.currentWeek ?? 1,
    kind: 'elimination',
    title: `${match.round === 'finale' ? 'TUF Finale' : match.round === 'semifinal' ? 'Semifinal result' : 'Quarterfinal result'}`,
    detail: match.summary,
  });

  advanceTufBracketIfReady(save, season, match.round, rng);
}

export function concludeTufSeason(save: SaveGame, season: TufSeasonState, rng: Rng): void {
  if (season.status === 'completed') return;
  const pw = ensurePathwaysState(save);
  const finale = season.matches.find((m) => m.round === 'finale');
  const fallbackWinnerMatch = [...season.matches].reverse().find((m) => Boolean(m.winnerId));
  const champId = finale?.winnerId ?? fallbackWinnerMatch?.winnerId ?? null;
  const hasRealFinale = Boolean(finale && finale.fighterAId !== finale.fighterBId && champId && (finale.fighterAId === champId || finale.fighterBId === champId));
  const runnerUpId = hasRealFinale && finale ? (finale.fighterAId === champId ? finale.fighterBId : finale.fighterAId) : null;

  season.status = 'completed';
  season.championId = champId;
  season.signedFighterIds = [];
  season.contractDecisions = [];

  // Cancel any leftover scheduled TUF bouts so no orphaned fight stays on the calendar or blocks bookings.
  for (const b of Object.values(save.bouts)) {
    if (b.pathwayKind !== 'tuf' || b.status !== 'scheduled') continue;
    b.status = 'canceled';
    b.cancelReason = b.cancelReason ?? `TUF Season ${season.season} concluded.`;
    const ev = save.events[b.eventId];
    if (ev) {
      ev.boutIds = ev.boutIds.filter((id) => id !== b.id);
      if (!ev.canceledBoutIds) ev.canceledBoutIds = [];
      if (!ev.canceledBoutIds.includes(b.id)) ev.canceledBoutIds.push(b.id);
    }
    clearFightWeek(save, b.id);
    const fa = save.fighters[b.fighterAId];
    const fb = save.fighters[b.fighterBId];
    if (fa?.nextBoutId === b.id) fa.nextBoutId = null;
    if (fb?.nextBoutId === b.id) fb.nextBoutId = null;
  }

  // Evaluate UFC contracts fairly based on placement, decisiveness, skill, excitement, and growth.
  for (const part of season.participants) {
    const f = save.fighters[part.fighterId];
    if (!f) continue;
    const isChamp = champId !== null && part.fighterId === champId;
    const isRunnerUp = runnerUpId !== null && part.fighterId === runnerUpId;
    const role: TufContractDecision['role'] = isChamp
      ? 'champion'
      : isRunnerUp
        ? 'runner-up'
        : part.eliminatedRound === 2
          ? 'semifinalist'
          : 'quarterfinalist';

    const ovr = ovrDisplayed(f.ratings);
    const score = Math.round(
      (isChamp ? 55 : isRunnerUp ? 35 : role === 'semifinalist' ? 18 : 6) +
        (part.seasonFinishes ?? 0) * 10 +
        (part.peakExcitement ?? 50) * 0.22 +
        Math.max(0, ovr - 55) * 0.8 +
        Math.max(0, part.totalSkillDelta ?? 0) * 2
    );

    let earned = false;
    let reason = '';
    if (isChamp) {
      earned = score >= 68 && (ovr >= 60 || (part.seasonFinishes ?? 0) >= 1);
      reason = earned
        ? `Won TUF Season ${season.season} convincingly and earned a ${PROMOTION_NAME} contract.`
        : `Won the finale, though matchmakers want more regional seasoning before a full contract.`;
    } else if (isRunnerUp) {
      earned = score >= 80 && (part.peakExcitement ?? 0) >= 72 && ovr >= 60;
      reason = earned
        ? `Runner-up finish backed by electric fights and readiness earned a ${PROMOTION_NAME} contract.`
        : `Fell short in the finale. Strong upside, needs another convincing regional run for the call-up.`;
    } else if (role === 'semifinalist') {
      earned = score >= 84 && (part.seasonFinishes ?? 0) >= 2 && (part.peakExcitement ?? 0) >= 80;
      reason = earned
        ? `Electric finishing semifinal run earned a rare ${PROMOTION_NAME} opportunity.`
        : `Eliminated in the semifinals. Back to the regional circuit to rebuild momentum.`;
    } else {
      earned = false;
      reason = `Eliminated in the quarterfinals. Gains experience from the house but no contract offered.`;
    }

    season.contractDecisions.push({ fighterId: part.fighterId, name: part.name, earned, score, role, reason });
    if (earned) season.signedFighterIds.push(part.fighterId);
  }

  // Always restore player's original coach & resolve temporary TUF contract.
  restoreOriginalCoach(save, season);

  const seasonBoutIds = new Set<string>(
    season.matches.map((m) => m.boutId).filter((id): id is string => Boolean(id))
  );
  const shouldClearTufPointer = (boutId: string | null | undefined): boolean => {
    if (!boutId) return false;
    if (seasonBoutIds.has(boutId)) return true;
    const b = save.bouts[boutId];
    return !b || b.pathwayKind === 'tuf';
  };

  const playerId = season.playerFighterId;
  if (playerId && save.fighters[playerId]) {
    const player = save.fighters[playerId];
    const playerEarned = season.signedFighterIds.includes(playerId);
    // Cancel any leftover or missing TUF nextBoutId pointer on player.
    if (shouldClearTufPointer(player.nextBoutId)) {
      player.nextBoutId = null;
    }
    if (playerEarned && player.circuit) {
      graduateToMainRoster(save, player, 'signed', rng);
    }
    endTemporaryPathwayContract(
      save,
      player,
      season.tufContractId,
      season.savedPreviousContractId,
      playerEarned,
      rng,
      `Contract earned from TUF Season ${season.season}.`
    );
    if (!playerEarned && player.circuit) {
      pw.tufCooldownUntil = addDays(save.date, TUF_INVITE_COOLDOWN_DAYS);
    }
    addInboxMessage(save, {
      sender: 'matchmaker',
      senderName: `${PROMOTION_ABBREVIATION} Talent Relations`,
      subject: playerEarned
        ? `TUF Season ${season.season}: ${PROMOTION_ABBREVIATION} contract offered!`
        : `TUF Season ${season.season} concluded`,
      body:
        season.contractDecisions.find((d) => d.fighterId === playerId)?.reason ??
        `TUF Season ${season.season} has wrapped up. Your original head coach has resumed working with you.`,
      category: 'contract',
      requiresAction: false,
      choices: [{ key: 'ack', label: 'Acknowledge' }],
      linkedFighterId: playerId,
      recipientFighterId: playerId,
    });
  }

  // Clear stale or missing TUF nextBoutId pointers on NPC participants and graduate any who earned a contract.
  for (const part of season.participants) {
    const f = save.fighters[part.fighterId];
    if (!f) continue;
    if (shouldClearTufPointer(f.nextBoutId)) {
      f.nextBoutId = null;
    }
    if (part.fighterId !== playerId && season.signedFighterIds.includes(part.fighterId) && f.circuit) {
      graduateToMainRoster(save, f, 'npc', rng);
    }
  }

  const champName = champId ? (save.fighters[champId]?.name ?? champId) : null;
  pushNews(save, {
    date: save.date,
    headline: champName
      ? `${champName} wins The Ultimate Fighter Season ${season.season}`
      : `The Ultimate Fighter Season ${season.season} concludes without a champion`,
    body: `${season.signedFighterIds.length} fighter(s) earned a ${PROMOTION_NAME} contract from the season.`,
    tags: ['tuf', season.divisionId],
    fighterIds: champId ? [champId] : [],
    importance: 4,
  });

  pw.tufHistory.unshift(season);
  pw.activeTuf = null;
  pw.tufSeason += 1;
}

/**
 * Legacy / headless helper that advances all open bouts in the current TUF round.
 * Uses the real fight state where available so existing bracket tests stay deterministic.
 */
export function advanceTufRound(save: SaveGame): { ok: boolean; message: string; season: TufSeasonState | null } {
  const pw = ensurePathwaysState(save);
  const season = pw.activeTuf;
  if (!season || season.status === 'completed') {
    return { ok: false, message: 'No active TUF season to advance.', season: null };
  }
  const rng = new Rng(hashString(`tuf-adv-${save.seed}-${season.season}-${season.matches.filter(isTufMatchResolved).length}`));
  const open = season.matches.filter((m) => !isTufMatchResolved(m));
  if (open.length === 0) {
    reconcileActiveTufSeason(save, rng);
    return { ok: false, message: 'Current round already resolved.', season };
  }

  const roundName = open[0].round;
  for (const m of open.filter((match) => match.round === roundName)) {
    const a = save.fighters[m.fighterAId];
    const b = save.fighters[m.fighterBId];
    const ovrA = a ? ovrDisplayed(a.ratings) : 65;
    const ovrB = b ? ovrDisplayed(b.ratings) : 65;
    const pA = clamp(0.5 + (ovrA - ovrB) * 0.025 + (season.teamMoraleA - season.teamMoraleB) * 0.002, 0.18, 0.82);
    const aWins = rng.chance(pA);
    const winnerId = aWins ? m.fighterAId : m.fighterBId;
    const loserId = aWins ? m.fighterBId : m.fighterAId;
    const finished = rng.chance(0.45);
    const excitement = rng.int(52, 92);

    // Mark scheduled bout completed if present so no stale pointer lingers.
    if (m.boutId && save.bouts[m.boutId]) {
      const bout = save.bouts[m.boutId];
      bout.status = 'completed';
      if (a?.nextBoutId === bout.id) a.nextBoutId = null;
      if (b?.nextBoutId === bout.id) b.nextBoutId = null;
      const ev = save.events[bout.eventId];
      if (ev) ev.status = 'completed';
    }

    m.winnerId = winnerId;
    m.finished = finished;
    m.canceled = false;
    m.excitementScore = excitement;
    m.method = finished ? 'finish' : 'decision';
    const winName = aWins ? a?.name ?? m.fighterAId : b?.name ?? m.fighterBId;
    m.summary = `${winName} advanced by ${m.method}.`;
    const winPart = season.participants.find((p) => p.fighterId === winnerId);
    const losePart = season.participants.find((p) => p.fighterId === loserId);
    if (winPart) {
      winPart.seasonWins = (winPart.seasonWins ?? 0) + 1;
      if (finished) winPart.seasonFinishes = (winPart.seasonFinishes ?? 0) + 1;
      winPart.peakExcitement = Math.max(winPart.peakExcitement ?? 0, excitement);
      if (winPart.team === 'A') season.teamMoraleA = clamp(season.teamMoraleA + 4, 20, 100);
      else season.teamMoraleB = clamp(season.teamMoraleB + 4, 20, 100);
    }
    if (losePart) {
      losePart.eliminatedRound = tufRoundNumber(roundName);
      losePart.peakExcitement = Math.max(losePart.peakExcitement ?? 0, excitement);
    }
  }

  advanceTufBracketIfReady(save, season, roundName, rng);

  if (!pw.activeTuf || pw.activeTuf.status === 'completed') {
    const champName = season.championId ? (save.fighters[season.championId]?.name ?? season.championId) : 'No champion';
    return {
      ok: true,
      message: `TUF Season ${season.season} concluded. ${champName === 'No champion' ? 'No champion was crowned.' : `${champName} won the tournament.`}`,
      season,
    };
  }
  if (roundName === 'quarterfinal') {
    return { ok: true, message: `TUF Season ${season.season} quarterfinals complete. Semifinals are set.`, season };
  }
  return { ok: true, message: `TUF Season ${season.season} semifinals complete. The finale is locked in.`, season };
}

// ---------------------------------------------------------------------------
// DWCS – Dana White's Contender Series
// ---------------------------------------------------------------------------

function pickDwcsOpponent(save: SaveGame, player: Fighter, rng: Rng): Fighter {
  const myOvr = ovrDisplayed(player.ratings);
  const regionalPool = Object.values(save.fighters)
    .filter(
      (f) =>
        f.id !== player.id &&
        f.divisionId === player.divisionId &&
        Boolean(f.circuit) &&
        !f.circuit?.endsWith(':am') &&
        !f.retired &&
        !isPlayerFighter(save, f.id) &&
        !hasLiveBooking(save, f)
    )
    .sort((a, b) => Math.abs(ovrDisplayed(a.ratings) - myOvr) - Math.abs(ovrDisplayed(b.ratings) - myOvr));

  if (regionalPool.length > 0) {
    return rng.pick(regionalPool.slice(0, Math.min(5, regionalPool.length)));
  }
  const fallbackPool = Object.values(save.fighters)
    .filter((f) => f.id !== player.id && f.divisionId === player.divisionId && !f.retired && !f.isChampion && !isPlayerFighter(save, f.id))
    .sort((a, b) => Math.abs(ovrDisplayed(a.ratings) - myOvr) - Math.abs(ovrDisplayed(b.ratings) - myOvr));
  return fallbackPool[0] ?? player;
}

export function evaluateDanaWhiteDecision(
  fighter: Fighter,
  opponent: Fighter | null,
  opts: {
    won: boolean;
    finished: boolean;
    endRound?: number;
    excitementScore: number;
    activityScore?: number;
    method?: string | null;
  },
  rng: Rng
): { contractEarned: boolean; status: DwcsOutcomeStatus; score: number; breakdown: DwcsDecisionFactor[]; danaQuote: string; note: string } {
  const ovr = ovrDisplayed(fighter.ratings);
  const oppOvr = opponent ? ovrDisplayed(opponent.ratings) : ovr - 2;
  const age = fighter.ageAtSnapshot ?? 25;
  const finishes = fighter.methods.koWins + fighter.methods.subWins;
  const finishRate = fighter.record.wins > 0 ? finishes / fighter.record.wins : 0;

  const resultPts = opts.won ? 24 : 0;
  const finishPts = opts.finished && opts.won ? clamp(24 - ((opts.endRound ?? 2) - 1) * 4, 14, 24) : opts.won ? 6 : 0;
  const excitementPts = Math.round(clamp(opts.excitementScore / 100, 0, 1) * 20);
  const activityPts = Math.round(clamp((opts.activityScore ?? opts.excitementScore) / 100, 0, 1) * 12);
  const oppPts = clamp(Math.round(6 + (oppOvr - ovr) * 0.6), 2, 10);
  const momentumPts = clamp(Math.round(fighter.winStreak * 1.2 + finishRate * 5), 0, 8);
  const upsidePts = clamp(Math.round((fighter.pot - 55) * 0.16 + (age <= 27 ? 2 : 0)), 0, 6);

  const score = resultPts + finishPts + excitementPts + activityPts + oppPts + momentumPts + upsidePts;
  const breakdown: DwcsDecisionFactor[] = [
    { label: 'Result', score: resultPts, max: 24, detail: opts.won ? 'Won the showcase bout.' : 'Came up short on the night.' },
    { label: 'Decisiveness', score: finishPts, max: 24, detail: opts.finished && opts.won ? `Finished in round ${opts.endRound ?? 1}.` : opts.won ? 'Went to the scorecards.' : 'Did not finish.' },
    { label: 'Excitement', score: excitementPts, max: 20, detail: `Fight quality ${Math.round(opts.excitementScore)}/100.` },
    { label: 'Activity & aggression', score: activityPts, max: 12, detail: `Output & pressure rating ${Math.round(opts.activityScore ?? opts.excitementScore)}/100.` },
    { label: 'Opponent quality', score: oppPts, max: 10, detail: opponent ? `${opponent.name} (Ovr ${oppOvr})` : 'Regional prospect.' },
    { label: 'Track record', score: momentumPts, max: 8, detail: `${fighter.winStreak} fight streak, ${Math.round(finishRate * 100)}% finishes.` },
    { label: 'UFC upside', score: upsidePts, max: 6, detail: `Ovr ${ovr}, Pot ${fighter.pot}.` },
  ];

  let contractEarned = false;
  let status: DwcsOutcomeStatus = 'unsigned';
  let danaQuote = '';
  let note = '';

  const activity = opts.activityScore ?? opts.excitementScore;
  if (opts.won) {
    if (opts.finished && opts.excitementScore >= 68 && activity >= 60 && score >= 74 && ovr >= 60) {
      contractEarned = true;
      status = 'signed';
      danaQuote = `"That's exactly what we look for on the Contender Series. Come over here, welcome to the ${PROMOTION_ABBREVIATION}."`;
      note = `Emphatic finish on DWCS earned ${fighter.name} a ${PROMOTION_NAME} contract.`;
    } else if (score >= 82 && opts.excitementScore >= 82 && activity >= 76 && ovr >= 64) {
      contractEarned = true;
      status = 'signed';
      danaQuote = `"You went in there, pushed a relentless pace for three rounds, and didn't coast for a second. You're in."`;
      note = `High-output decision convinced Dana White to offer a ${PROMOTION_NAME} contract.`;
    } else {
      contractEarned = false;
      status = 'unsigned';
      danaQuote = `"You got the win, and I respect it, but this show is about proving you're ready for the big stage right now. Keep winning and come back."`;
      note = `Won the bout, but Dana White passed for now. ${fighter.name} returns to the regional circuit.`;
    }
  } else if (opts.excitementScore >= 92 && activity >= 86 && ovr >= 65 && rng.chance(0.22)) {
    contractEarned = true;
    status = 'standout-loss-signed';
    danaQuote = `"You didn't get the nod tonight, but you fought like you belong in the Octagon. I can't let you leave without a deal."`;
    note = `Despite coming up short on the scorecards, an electric war earned a rare ${PROMOTION_NAME} contract.`;
  } else {
    contractEarned = false;
    status = 'unsigned';
    danaQuote = `"Tough night. Head back to the regional scene, put a stronger streak together, and we'll keep watching."`;
    note = `Fell short on DWCS and returns to the regional promotion to rebuild momentum.`;
  }

  return { contractEarned, status, score, breakdown, danaQuote, note };
}

/** Handles a resolved real-engine DWCS bout from `tick.ts -> applyResult`. */
export function applyDwcsBoutResult(save: SaveGame, bout: Bout, result: FightResult, rng: Rng): void {
  const pw = ensurePathwaysState(save);
  const booking = pw.activeDwcs;
  if (!booking || booking.boutId !== bout.id) return;

  const fighter = save.fighters[booking.fighterId];
  if (!fighter) return;
  const opponent = save.fighters[booking.opponentId] ?? null;
  const won = result.winnerId === fighter.id;
  const finished = isFinish(result.method);
  const isA = result.fighterAId === fighter.id;
  const stats = isA ? result.totalsA : result.totalsB;
  const minutes = Math.max(1, (result.endRound - 1) * 5 + (result.endTimeSeconds ?? 300) / 60);
  const activityScore = clamp(
    Math.round(
      (stats.sigStrikesAttempted / minutes) * 4.5 +
        (stats.sigStrikesLanded / minutes) * 4 +
        stats.knockdowns * 14 +
        stats.submissionAttempts * 10 +
        stats.takedownsAttempted * 4
    ),
    15,
    100
  );
  const excitement = clamp(Math.round(result.fightQuality ?? 58), 10, 100);

  const decision = evaluateDanaWhiteDecision(
    fighter,
    opponent,
    {
      won,
      finished,
      endRound: result.endRound,
      excitementScore: excitement,
      activityScore,
      method: METHOD_LABEL[result.method],
    },
    rng
  );

  const entry: DwcsAppearance = {
    id: `dwcs-${booking.season}-${fighter.id}`,
    season: booking.season,
    date: result.date,
    eventId: booking.eventId,
    boutId: booking.boutId,
    fighterId: fighter.id,
    opponentId: booking.opponentId,
    opponentName: booking.opponentName,
    divisionId: booking.divisionId,
    won,
    finished,
    method: METHOD_LABEL[result.method],
    excitementScore: excitement,
    contractEarned: decision.contractEarned,
    status: decision.status,
    note: decision.note,
    danaQuote: decision.danaQuote,
    decisionScore: decision.score,
    decisionBreakdown: decision.breakdown,
  };

  pw.dwcsHistory.unshift(entry);
  pw.activeDwcs = null;
  pw.dwcsSeason += 1;

  if (decision.contractEarned && fighter.circuit) {
    graduateToMainRoster(save, fighter, 'signed', rng);
  }
  endTemporaryPathwayContract(
    save,
    fighter,
    booking.contractId,
    booking.savedPreviousContractId,
    decision.contractEarned,
    rng,
    `Contract earned via DWCS Season ${entry.season}.`
  );
  if (!decision.contractEarned) {
    pw.dwcsCooldownUntil = addDays(save.date, DWCS_INVITE_COOLDOWN_DAYS);
  }

  if (isPlayerFighter(save, fighter.id)) {
    addInboxMessage(save, {
      sender: 'matchmaker',
      senderName: 'Dana White / DWCS',
      subject: decision.contractEarned ? `DWCS Season ${entry.season}: Contract offered!` : `DWCS Season ${entry.season}: Decision`,
      body: `${decision.note}\n\n${decision.danaQuote}`,
      category: 'contract',
      requiresAction: false,
      choices: [{ key: 'ack', label: 'Acknowledge' }],
      linkedFighterId: fighter.id,
      recipientFighterId: fighter.id,
    });
  }
  pushNews(save, {
    date: result.date,
    headline: decision.contractEarned
      ? `${fighter.name} earns ${PROMOTION_ABBREVIATION} contract on DWCS`
      : `${fighter.name} passed over after DWCS appearance`,
    body: decision.note,
    tags: ['dwcs', fighter.divisionId],
    fighterIds: [fighter.id],
    importance: decision.contractEarned ? 4 : 2,
  });
}

/**
 * Legacy/headless direct DWCS appearance resolver preserved for unit tests & quick checks.
 */
export function resolveDwcsAppearance(
  save: SaveGame,
  fighter: Fighter,
  opts: { won: boolean; finished: boolean; excitementScore?: number }
): DwcsAppearance {
  const pw = ensurePathwaysState(save);
  const rng = new Rng(hashString(`dwcs-${save.seed}-${fighter.id}-${pw.dwcsSeason}-${save.date}`));
  const excitementScore = clamp(
    opts.excitementScore ?? Math.round((opts.finished ? 76 : 54) + rng.range(-12, 22)),
    15,
    100
  );
  const opp = pickDwcsOpponent(save, fighter, rng);

  const decision = evaluateDanaWhiteDecision(
    fighter,
    opp.id !== fighter.id ? opp : null,
    { won: opts.won, finished: opts.finished, excitementScore, activityScore: excitementScore },
    rng
  );
  const contractEarned = decision.contractEarned;
  const status = decision.status;
  const note = decision.note;

  const entry: DwcsAppearance = {
    id: `dwcs-${pw.dwcsSeason}-${fighter.id}`,
    season: pw.dwcsSeason,
    date: save.date,
    fighterId: fighter.id,
    opponentId: opp.id !== fighter.id ? opp.id : null,
    opponentName: opp.id !== fighter.id ? opp.name : rng.pick(['Marco Silva', 'Devon Brooks', 'Lukas Novak', 'Tariq Hassan', 'Tomasz Kowalski', 'Mateo Cruz']),
    divisionId: fighter.divisionId,
    won: opts.won,
    finished: opts.finished,
    excitementScore,
    contractEarned,
    status,
    note,
  };
  pw.dwcsHistory.unshift(entry);
  pw.dwcsSeason += 1;

  if (contractEarned && isPlayerFighter(save, fighter.id)) {
    fighter.circuit = null;
    const contract = generateContract(fighter, save, rng, {
      isPlayerFighter: true,
      fights: 4,
      note: `Contract earned via DWCS Season ${entry.season}.`,
    });
    save.contracts[contract.id] = contract;
    fighter.contractId = contract.id;
  }
  if (isPlayerFighter(save, fighter.id)) {
    addInboxMessage(save, {
      sender: 'matchmaker',
      senderName: 'DWCS Matchmaking',
      subject: contractEarned ? `DWCS Season ${entry.season}: Contract offered` : `DWCS Season ${entry.season}: Decision`,
      body: note,
      category: 'contract',
      requiresAction: false,
      choices: [],
      linkedFighterId: fighter.id,
      recipientFighterId: fighter.id,
    });
  }
  return entry;
}

// ---------------------------------------------------------------------------
// Invite-only generation, acceptance & decline
// ---------------------------------------------------------------------------

export function sendTufInvite(save: SaveGame, fighter: Fighter, rng: Rng, opts?: { durationWeeks?: number; force?: boolean }): TufInvite | null {
  const pw = ensurePathwaysState(save);
  if (pw.activeTuf || pw.pendingTufInvite?.status === 'pending') return null;
  const elig = evaluateTufEligibility(save, fighter);
  if (!opts?.force && !elig.eligible) return null;
  if (!opts?.force && (hasLiveBooking(save, fighter) || !canCompete(fighter, save.date).ok)) return null;

  const durationWeeks = opts?.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS;
  const coaches = pickTufCoaches(save, fighter.divisionId, rng);
  const playerTeam: 'A' | 'B' = rng.chance(0.5) ? 'A' : 'B';
  const myCoach = playerTeam === 'A' ? coaches.teamACoach : coaches.teamBCoach;
  const invite: TufInvite = {
    id: `tuf-invite-${pw.tufSeason}-${fighter.id}`,
    season: pw.tufSeason,
    fighterId: fighter.id,
    divisionId: fighter.divisionId,
    offeredOn: save.date,
    deadline: addDays(save.date, INVITE_DEADLINE_DAYS),
    durationWeeks,
    coaches,
    playerTeam,
    rationale: elig.reason,
    status: 'pending',
    messageId: null,
  };
  const msg = addInboxMessage(save, {
    sender: 'matchmaker',
    senderName: 'TUF Casting',
    subject: `Invitation: The Ultimate Fighter Season ${invite.season}`,
    body: `${fighter.name} has been invited to compete on The Ultimate Fighter Season ${invite.season} (${DIVISION_BY_ID[fighter.divisionId].name}, ${durationWeeks} weeks).\n\nCoaches: ${coaches.teamACoach} (${coaches.teamAName}) vs ${coaches.teamBCoach} (${coaches.teamBName}). If you accept, you will join ${myCoach}'s team under an exclusive TUF contract for the duration of the season.`,
    category: 'career',
    requiresAction: true,
    deadline: invite.deadline,
    choices: [
      { key: 'tuf-accept', label: 'Accept TUF invitation' },
      { key: 'tuf-decline', label: 'Decline invitation', destructive: true },
    ],
    linkedFighterId: fighter.id,
    recipientFighterId: fighter.id,
  });
  msg.linkedPathwayKind = 'tuf-invite';
  invite.messageId = msg.id;
  pw.pendingTufInvite = invite;
  pw.lastTufInviteOn = save.date;
  return invite;
}

export function acceptTufInvite(save: SaveGame, fighterId: FighterId): { ok: boolean; message: string; season: TufSeasonState | null } {
  const pw = ensurePathwaysState(save);
  const invite = pw.pendingTufInvite;
  if (!invite || invite.status !== 'pending' || invite.fighterId !== fighterId) {
    return { ok: false, message: 'No pending TUF invitation for this fighter.', season: null };
  }
  const fighter = save.fighters[fighterId];
  if (!fighter) return { ok: false, message: 'Fighter not found.', season: null };
  if (hasLiveBooking(save, fighter)) {
    return { ok: false, message: 'Cannot enter the TUF House while booked for another fight.', season: null };
  }
  const season = startTufSeason(save, fighter, {
    durationWeeks: invite.durationWeeks,
    coaches: invite.coaches,
    playerTeam: invite.playerTeam,
  });
  if (!season) {
    return { ok: false, message: 'Not enough available cast members in this division.', season: null };
  }
  invite.status = 'accepted';
  if (invite.messageId) {
    const msg = save.inbox.find((m) => m.id === invite.messageId);
    if (msg && msg.status !== 'resolved') {
      msg.status = 'resolved';
      msg.resolution = `Accepted TUF Season ${season.season} invitation.`;
      msg.decisionResolvedOn = save.date;
    }
  }
  return { ok: true, message: `Joined TUF Season ${season.season} (${season.durationWeeks} weeks). Welcome to the house.`, season };
}

export function declineTufInvite(save: SaveGame, fighterId: FighterId): { ok: boolean; message: string } {
  const pw = ensurePathwaysState(save);
  const invite = pw.pendingTufInvite;
  if (!invite || invite.status !== 'pending' || invite.fighterId !== fighterId) {
    return { ok: false, message: 'No pending TUF invitation to decline.' };
  }
  invite.status = 'declined';
  pw.pendingTufInvite = null;
  pw.tufCooldownUntil = addDays(save.date, TUF_INVITE_COOLDOWN_DAYS);
  if (invite.messageId) {
    const msg = save.inbox.find((m) => m.id === invite.messageId);
    if (msg && msg.status !== 'resolved') {
      msg.status = 'resolved';
      msg.resolution = 'Declined TUF invitation.';
      msg.decisionResolvedOn = save.date;
    }
  }
  return { ok: true, message: `Declined TUF Season ${invite.season}. Casting may check back later in your career.` };
}

export function sendDwcsInvite(save: SaveGame, fighter: Fighter, rng: Rng, opts?: { force?: boolean; daysOut?: number }): DwcsInvite | null {
  const pw = ensurePathwaysState(save);
  if (pw.activeDwcs || pw.pendingDwcsInvite?.status === 'pending') return null;
  const elig = evaluateDwcsEligibility(save, fighter);
  if (!opts?.force && !elig.eligible) return null;
  if (!opts?.force && (hasLiveBooking(save, fighter) || !canCompete(fighter, save.date).ok)) return null;

  const opponent = pickDwcsOpponent(save, fighter, rng);
  if (opponent.id === fighter.id) return null;
  const eventDate = addDays(save.date, opts?.daysOut ?? rng.int(24, 38));
  const invite: DwcsInvite = {
    id: `dwcs-invite-${pw.dwcsSeason}-${fighter.id}`,
    season: pw.dwcsSeason,
    fighterId: fighter.id,
    divisionId: fighter.divisionId,
    opponentId: opponent.id,
    opponentName: opponent.name,
    eventDate,
    offeredOn: save.date,
    deadline: addDays(save.date, Math.min(INVITE_DEADLINE_DAYS, Math.max(5, daysBetween(save.date, eventDate) - 10))),
    rationale: elig.reason,
    status: 'pending',
    messageId: null,
  };
  const msg = addInboxMessage(save, {
    sender: 'matchmaker',
    senderName: 'DWCS Matchmaking',
    subject: `Invitation: Dana White's Contender Series Season ${invite.season}`,
    body: `${fighter.name} has earned a showcase invitation for Dana White's Contender Series on ${formatDate(eventDate)} in Las Vegas against ${opponent.name}.\n\n${elig.reason}\n\nWinning does not guarantee a ${PROMOTION_ABBREVIATION} contract. Dana White evaluates finishes, excitement, activity, and UFC readiness.`,
    category: 'career',
    requiresAction: true,
    deadline: invite.deadline,
    choices: [
      { key: 'dwcs-accept', label: 'Accept DWCS bout' },
      { key: 'dwcs-decline', label: 'Decline invitation', destructive: true },
    ],
    linkedFighterId: fighter.id,
    recipientFighterId: fighter.id,
  });
  msg.linkedPathwayKind = 'dwcs-invite';
  invite.messageId = msg.id;
  pw.pendingDwcsInvite = invite;
  pw.lastDwcsInviteOn = save.date;
  return invite;
}

export function acceptDwcsInvite(save: SaveGame, fighterId: FighterId): { ok: boolean; message: string; booking: ActiveDwcsBooking | null } {
  const pw = ensurePathwaysState(save);
  const invite = pw.pendingDwcsInvite;
  if (!invite || invite.status !== 'pending' || invite.fighterId !== fighterId) {
    return { ok: false, message: 'No pending DWCS invitation for this fighter.', booking: null };
  }
  const fighter = save.fighters[fighterId];
  const opponent = save.fighters[invite.opponentId];
  if (!fighter || !opponent) return { ok: false, message: 'Fighter or opponent unavailable.', booking: null };
  if (hasLiveBooking(save, fighter)) {
    return { ok: false, message: 'Cannot accept DWCS while booked for another bout.', booking: null };
  }

  const event = createPathwayEvent(save, 'dwcs', `Dana White's Contender Series S${invite.season}`, invite.eventDate);
  const bout = createPathwayBout(save, event, fighter, opponent, 'dwcs', `DWCS Season ${invite.season} showcase bout`);
  fighter.nextBoutId = bout.id;
  opponent.nextBoutId = bout.id;

  const savedPreviousContractId = fighter.contractId ?? null;
  const contract = createTemporaryPathwayContract(
    save,
    fighter,
    'dwcs',
    invite.eventDate,
    `Single-bout Dana White's Contender Series Season ${invite.season} agreement.`
  );

  const booking: ActiveDwcsBooking = {
    season: invite.season,
    fighterId,
    opponentId: opponent.id,
    opponentName: opponent.name,
    divisionId: invite.divisionId,
    eventId: event.id,
    boutId: bout.id,
    date: invite.eventDate,
    contractId: contract.id,
    savedPreviousContractId,
    rationale: invite.rationale,
  };
  pw.activeDwcs = booking;
  pw.pendingDwcsInvite = null;
  invite.status = 'accepted';

  if (invite.messageId) {
    const msg = save.inbox.find((m) => m.id === invite.messageId);
    if (msg && msg.status !== 'resolved') {
      msg.status = 'resolved';
      msg.resolution = `Accepted DWCS Season ${invite.season} bout against ${opponent.name}.`;
      msg.decisionResolvedOn = save.date;
    }
  }
  pushNews(save, {
    date: save.date,
    headline: `${fighter.name} vs ${opponent.name} set for DWCS Season ${invite.season}`,
    body: `The showcase takes place on ${formatDate(invite.eventDate)} at the Apex in Las Vegas.`,
    tags: ['dwcs', invite.divisionId],
    fighterIds: [fighter.id, opponent.id],
    importance: 3,
  });

  return { ok: true, message: `Booked for DWCS Season ${invite.season} vs ${opponent.name} on ${formatDate(invite.eventDate)}.`, booking };
}

export function declineDwcsInvite(save: SaveGame, fighterId: FighterId): { ok: boolean; message: string } {
  const pw = ensurePathwaysState(save);
  const invite = pw.pendingDwcsInvite;
  if (!invite || invite.status !== 'pending' || invite.fighterId !== fighterId) {
    return { ok: false, message: 'No pending DWCS invitation to decline.' };
  }
  invite.status = 'declined';
  pw.pendingDwcsInvite = null;
  pw.dwcsCooldownUntil = addDays(save.date, DWCS_INVITE_COOLDOWN_DAYS);
  if (invite.messageId) {
    const msg = save.inbox.find((m) => m.id === invite.messageId);
    if (msg && msg.status !== 'resolved') {
      msg.status = 'resolved';
      msg.resolution = 'Declined DWCS invitation.';
      msg.decisionResolvedOn = save.date;
    }
  }
  return { ok: true, message: `Declined DWCS Season ${invite.season}. Matchmakers will reassess after your next run.` };
}

/** Called weekly from `tick.ts` to expire stale invites and occasionally extend earned invites. */
export function maybeSendPathwayInvites(save: SaveGame, rng: Rng, headlines: string[]): void {
  const pw = save.pathways;
  if (!pw) return;

  if (pw.pendingTufInvite?.status === 'pending' && save.date > pw.pendingTufInvite.deadline) {
    declineTufInvite(save, pw.pendingTufInvite.fighterId);
  }
  if (pw.pendingDwcsInvite?.status === 'pending' && save.date > pw.pendingDwcsInvite.deadline) {
    declineDwcsInvite(save, pw.pendingDwcsInvite.fighterId);
  }
  if (pw.activeTuf || pw.activeDwcs) return;
  if (pw.pendingTufInvite?.status === 'pending' || pw.pendingDwcsInvite?.status === 'pending') return;

  const playerIds = getPlayerFighterIds(save);
  for (const pid of playerIds) {
    const me = save.fighters[pid];
    if (!me || me.retired || !me.circuit || me.circuit.endsWith(':am')) continue;
    if (hasLiveBooking(save, me) || !canCompete(me, save.date).ok) continue;

    const dwcsElig = evaluateDwcsEligibility(save, me);
    if (dwcsElig.eligible && rng.chance(dwcsElig.score >= 74 ? 0.14 : 0.055)) {
      const inv = sendDwcsInvite(save, me, rng);
      if (inv) {
        headlines.push(`${me.name} received an invitation to Dana White's Contender Series!`);
        return;
      }
    }

    const tufElig = evaluateTufEligibility(save, me);
    if (tufElig.eligible && rng.chance(tufElig.score >= 68 ? 0.10 : 0.04)) {
      const inv = sendTufInvite(save, me, rng);
      if (inv) {
        headlines.push(`${me.name} received an invitation to The Ultimate Fighter Season ${inv.season}!`);
        return;
      }
    }
  }
}

export function applyPathwayInviteChoice(save: SaveGame, fighterId: FighterId, choiceKey: string): string | null {
  switch (choiceKey) {
    case 'tuf-accept':
      return acceptTufInvite(save, fighterId).message;
    case 'tuf-decline':
      return declineTufInvite(save, fighterId).message;
    case 'dwcs-accept':
      return acceptDwcsInvite(save, fighterId).message;
    case 'dwcs-decline':
      return declineDwcsInvite(save, fighterId).message;
    default:
      return null;
  }
}
