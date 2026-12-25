import { contractedWeight, DIVISION_BY_ID, DIVISIONS, type DivisionId } from '../config/divisions';
import { DIFFICULTY } from '../config/calibration';
import {
  FEATURED_PROMOTION_IDS,
  ICE_CAGE_PROMOTION_ID,
  MIN_REGIONAL_START_AGE,
  ONE_PROMOTION_ID,
  PFL_PROMOTION_ID,
  PRO_AGE,
  promotionCardLayout,
  PROVING_GROUND_ID,
  REGIONAL_LEVELS,
  REGIONAL_PROMOTION_BY_ID,
  RIZIN_PROMOTION_ID,
  type RegionalPromotionConfig,
} from '../config/regional';
import { PROMOTION_ABBREVIATION, PROMOTION_CONTRACTS, PROMOTION_NAME } from '../config/branding';
import { bankForCountry } from '../data/names';
import { PFL_ACTIVE_DIVISIONS, PFL_SEED_ROSTER, type PflSeedFighter } from '../data/pfl-roster';
import {
  GLOBAL_ORG_SEED_ROSTER,
  ONE_ACTIVE_DIVISIONS,
  RIZIN_ACTIVE_DIVISIONS,
  type GlobalOrgSeedFighter,
} from '../data/global-org-rosters';
import { estimatedBirthDate } from '../data/real-fighter';
import { clamp, Rng } from '../rng';
import { addDays, ageOn, dayOfWeek, daysBetween, formatDate, formatMoney, type BoutId, type FighterId, type IsoDate } from '../types/common';
import { isFinish, type Bout, type FightResult } from '../types/fight';
import { ovrDisplayed, type CareerMethodTotals, type Fighter, type FightRecord, historyRatings } from '../types/fighter';
import type { SaveGame } from '../types/save';
import type { Contract, ContractOffer, FightCardEvent } from '../types/world';
import { bookBout, hasLiveBooking, offerBlockReason, releaseBooking } from './availability';
import { canCompete } from './health';
import { generateFighter, pickNameBank } from './generator';
import { generateFame, generateSocial } from './identity';
import { updatePot } from './pot';
import { potConfidenceFor } from './development';
import { createFightOffer } from './offers';
import { createContractOffer, createPromotionContractOffer, generateContract, hasActiveContract, signContractOffer } from './economy';
import { addInboxMessage, resolveMessagesForOffer } from './inbox';
import { pushNews } from './history';
import { assignBestGymForFighter, moveFighterToGym } from './gyms';
import { orderEventCard } from './card-order';
import { offerPlayerDebut } from './debut';
import type { NegotiationRound } from '../types/world';
import { getPlayerFighterIds, isPlayerFighter } from './player-roster';

/**
 * The regional circuit and the call up.
 *
 * A created fighter can start below the main promotion, on a fictional regional promotion, as
 * young as sixteen. Bouts before eighteen are amateur. From there the career is the one players
 * asked for: fight on small cards, climb a regional ranking, win a regional belt, and get called up
 * when the main promotion decides the record, the regional standing and the ability are there.
 *
 * Only the player's own promotion is simulated, and only in the division the player fights at, so
 * the cost is a dozen extra fighters rather than a second world. Every regional fight still runs
 * through the same engine, camp, fight week and fight page as a main promotion fight.
 */

export interface RegionalReign {
  promotionId: string;
  divisionId: DivisionId;
  fighterId: FighterId;
  wonOn: IsoDate;
  wonBoutId: BoutId | null;
  lostOn: IsoDate | null;
  defenses: number;
}

export interface CallUpState {
  /** The last readiness score, 0 to 100. */
  readiness: number;
  /** One reading per month, for the chart on the regional page. */
  history: { date: IsoDate; readiness: number }[];
  /** When the main promotion last put a contract in front of the player. */
  offeredOn: IsoDate | null;
  tryoutInvitedOn: IsoDate | null;
  tryoutsLost: number;
  calledUpOn: IsoDate | null;
}

export interface RegionalState {
  /** The promotion the player fights for. Null once called up. */
  playerPromotionId: string | null;
  /** Promotions whose cards are running, and the divisions each one runs. */
  circuits: Record<string, { divisions: DivisionId[]; eventNumber: number }>;
  /** Regional champions, keyed `promotionId|divisionId`. */
  champions: Record<string, FighterId | null>;
  reigns: RegionalReign[];
  /** Standing points per fighter on the circuit. */
  points: Record<FighterId, number>;
  callUp: CallUpState;
  /** Fighters who left the circuit for the main promotion, newest first. */
  graduates: { fighterId: FighterId; promotionId: string; date: IsoDate; wasChampion: boolean }[];
  /** The day the player turns professional, for a career that started as an amateur. */
  turnsProOn: IsoDate | null;
  /** The last calendar month the monthly regional pass ran. */
  lastMonthly: string | null;
}

export const CALL_UP_THRESHOLD = 91;
export const AI_DIRECT_CALL_UP_THRESHOLD = 86;
export const TRYOUT_THRESHOLD = 74;
const TRYOUT_COOLDOWN_DAYS = 330;
const CALL_UP_REOFFER_DAYS = 180;
export const AMATEUR = ':am';
const CHAMPION_IDLE_DAYS = 84;
const REGIONAL_TURNAROUND_DAYS = 42;

const ICE_CAGE_ACTIVE_DIVISIONS: DivisionId[] = [
  'lightweight',
  'welterweight',
  'featherweight',
  'bantamweight',
  'middleweight',
  'light-heavyweight',
];

const FEATURED_DEFAULT_DIVISIONS: Record<string, DivisionId[]> = {
  [PFL_PROMOTION_ID]: PFL_ACTIVE_DIVISIONS,
  [ONE_PROMOTION_ID]: ONE_ACTIVE_DIVISIONS,
  [RIZIN_PROMOTION_ID]: RIZIN_ACTIVE_DIVISIONS,
  [ICE_CAGE_PROMOTION_ID]: ICE_CAGE_ACTIVE_DIVISIONS,
  'rp-lfa': ['lightweight', 'welterweight', 'featherweight', 'bantamweight'],
  'rp-cage-warriors': ['lightweight', 'welterweight', 'featherweight', 'bantamweight'],
  'rp-ksw': ['lightweight', 'welterweight', 'middleweight', 'light-heavyweight'],
  'rp-uae-warriors': ['lightweight', 'welterweight', 'featherweight', 'bantamweight'],
  'rp-cffc': ['lightweight', 'welterweight', 'featherweight'],
  'rp-ares-fc': ['lightweight', 'welterweight', 'middleweight'],
};

/** Appends a promotion move to a fighter's career history while keeping circuit as the single active org. */
export function recordPromotionMove(
  save: SaveGame,
  fighter: Fighter,
  nextPromotionId: string | null,
  reason: string
): void {
  const promoId = nextPromotionId ? nextPromotionId.replace(AMATEUR, '') : 'ufc';
  const promoName = nextPromotionId ? (promotionConfig(promoId)?.name ?? promoId) : PROMOTION_NAME;
  if (!fighter.promotionHistory) fighter.promotionHistory = [];
  const open = [...fighter.promotionHistory].reverse().find((h) => h.leftOn === null);
  if (open) {
    if (open.promotionId === promoId) return;
    open.leftOn = save.date;
  }
  fighter.promotionHistory.push({
    promotionId: promoId,
    promotionName: promoName,
    joinedOn: save.date,
    leftOn: null,
    reason,
  });
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export function promotionConfig(id: string | null | undefined): RegionalPromotionConfig | null {
  if (!id) return null;
  if (id === PROVING_GROUND_ID) return provingGround();
  return REGIONAL_PROMOTION_BY_ID[id.replace(AMATEUR, '')] ?? null;
}

/** The main promotion's tryout series, described in the same shape as a regional promotion. */
export function provingGround(): RegionalPromotionConfig {
  return {
    id: PROVING_GROUND_ID,
    name: `${PROMOTION_ABBREVIATION} Proving Ground`,
    abbreviation: `${PROMOTION_ABBREVIATION} PG`,
    level: 3,
    country: 'United States',
    countryCode: 'US',
    region: 'north-america',
    cities: ['Las Vegas'],
    venueLabel: 'Training Facility',
    blurb: 'A tryout in front of the matchmakers. Win well and a contract follows.',
  };
}

export function promotionOfFighter(f: Fighter | null | undefined): RegionalPromotionConfig | null {
  return promotionConfig(f?.circuit ?? null);
}

export function isAmateurFighter(f: Fighter | null | undefined): boolean {
  return Boolean(f?.circuit?.endsWith(AMATEUR));
}

export function championKey(promotionId: string, divisionId: DivisionId): string {
  return `${promotionId}|${divisionId}`;
}

export function regionalChampionId(save: SaveGame, promotionId: string, divisionId: DivisionId): FighterId | null {
  return save.regional?.champions[championKey(promotionId, divisionId)] ?? null;
}

export function isRegionalChampion(save: SaveGame, f: Fighter): boolean {
  if (!f.circuit) return false;
  return regionalChampionId(save, f.circuit, f.divisionId) === f.id;
}

/** Fighters on one promotion's professional roster in one division. */
export function circuitRoster(save: SaveGame, promotionId: string, divisionId: DivisionId): Fighter[] {
  return Object.values(save.fighters).filter(
    (f) => f.circuit === promotionId && f.divisionId === divisionId && !f.retired && f.activityStatus === 'active'
  );
}

export interface RegionalStanding {
  championId: FighterId | null;
  entries: { fighterId: FighterId; rank: number; points: number }[];
}

/** The regional ranking: the champion apart, then everyone else by standing points. */
export function regionalStandings(save: SaveGame, promotionId: string, divisionId: DivisionId): RegionalStanding {
  const championId = regionalChampionId(save, promotionId, divisionId);
  const points = save.regional?.points ?? {};
  const entries = circuitRoster(save, promotionId, divisionId)
    .filter((f) => f.id !== championId)
    .sort((a, b) => (points[b.id] ?? 0) - (points[a.id] ?? 0) || b.record.wins - a.record.wins || a.id.localeCompare(b.id))
    .slice(0, 10)
    .map((f, i) => ({ fighterId: f.id, rank: i + 1, points: Math.round(points[f.id] ?? 0) }));
  return { championId, entries };
}

export function regionalRank(save: SaveGame, f: Fighter): number | null {
  if (!f.circuit) return null;
  return regionalStandings(save, f.circuit, f.divisionId).entries.find((e) => e.fighterId === f.id)?.rank ?? null;
}

function emptyRecord(): FightRecord {
  return { wins: 0, losses: 0, draws: 0, noContests: 0 };
}

function methodsFor(rng: Rng, wins: number, losses: number): CareerMethodTotals {
  const ko = Math.round(wins * clamp(rng.normal(0.38, 0.15), 0.05, 0.75));
  const sub = Math.min(wins - ko, Math.round(wins * clamp(rng.normal(0.26, 0.12), 0.02, 0.6)));
  const koL = Math.round(losses * 0.35);
  const subL = Math.min(losses - koL, Math.round(losses * 0.25));
  return { koWins: ko, subWins: sub, decWins: wins - ko - sub, koLosses: koL, subLosses: subL, decLosses: losses - koL - subL };
}

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------

/** A regional fighter, with a record and a following that fit the level they fight at. */
export function generateRegionalFighter(
  save: SaveGame,
  rng: Rng,
  promotion: RegionalPromotionConfig,
  divisionId: DivisionId,
  opts: { amateur?: boolean; ovr?: number; age?: number } = {}
): Fighter {
  const level = REGIONAL_LEVELS[promotion.level];
  let bank = rng.chance(0.65) ? bankForCountry(promotion.country) ?? pickNameBank(rng) : pickNameBank(rng);
  if (promotion.nordicPipeline) {
    const roll = rng.next();
    if (roll < 0.55) bank = bankForCountry('Finland') ?? bank;
    else if (roll < 0.88) bank = bankForCountry(rng.pick(['Sweden', 'Norway', 'Denmark', 'Iceland'])) ?? bank;
  }
  const age = opts.age ?? (opts.amateur ? rng.int(MIN_REGIONAL_START_AGE, 21) : rng.int(19, 32));
  const targetOvr = opts.ovr ?? rng.normalClamped(level.rosterOvr, level.rosterOvrSd, level.rosterOvr - 12, level.rosterOvr + 11);
  const f = generateFighter(rng, {
    divisionId,
    targetOvr,
    spread: rng.range(4, 11),
    age,
    today: save.date,
    idPrefix: 'reg',
    idNumber: ++save.counters.fighter,
    countryBank: bank,
  });

  if (opts.amateur) {
    const amWins = rng.int(0, 7);
    f.amateurRecord = { wins: amWins, losses: rng.int(0, 3), draws: 0, noContests: 0 };
    f.record = emptyRecord();
    f.methods = methodsFor(rng, 0, 0);
    f.winStreak = Math.min(amWins, rng.int(0, 3));
    f.circuit = `${promotion.id}${AMATEUR}`;
  } else {
    const proFights = Math.round(clamp(rng.normal((age - 19) * 1.5 + 2, 2.5), 0, 24));
    const winRate = clamp(0.55 + (targetOvr - level.rosterOvr) / 28, 0.25, 0.94);
    const wins = Math.round(proFights * winRate);
    const losses = proFights - wins;
    f.record = { wins, losses, draws: 0, noContests: 0 };
    f.methods = methodsFor(rng, wins, losses);
    f.winStreak = Math.min(wins, rng.int(0, 4));
    f.amateurRecord = { wins: rng.int(2, 9), losses: rng.int(0, 3), draws: 0, noContests: 0 };
    f.circuit = promotion.id;
  }
  f.lossStreak = 0;
  f.ufcRecord = emptyRecord();
  f.contractId = null;
  f.gymId = null;
  f.popularity = clamp(Math.round(f.popularity * 0.3 + promotion.level * 2), 1, 30);
  f.regionalPopularity = { [promotion.region]: clamp(Math.round(f.popularity * 1.6), 1, 60) };
  f.careerEarnings = Math.round(f.record.wins * level.baseShowPay * 1.6 + f.record.losses * level.baseShowPay);
  f.lastFightDate = addDays(save.date, -rng.int(20, 150));
  f.fame = generateFame(rng, f);
  f.social = generateSocial(rng, f);
  // Slightly lift ceiling distribution for young prospects in smaller/regional orgs:
  // mostly average pros, a realistic share of promising contenders, and rare elite talents.
  if (!opts.amateur && age <= 25) {
    const roll = rng.next();
    if (roll < 0.04) {
      f.development.hiddenCeiling = Math.max(f.development.hiddenCeiling, clamp(rng.normal(88, 3), 84, 93));
      f.development.growthRate = Math.max(f.development.growthRate, clamp(rng.normal(1.22, 0.1), 1.08, 1.45));
    } else if (roll < 0.24) {
      f.development.hiddenCeiling = Math.max(f.development.hiddenCeiling, clamp(rng.normal(78, 3), 74, 83));
      f.development.growthRate = Math.max(f.development.growthRate, clamp(rng.normal(1.08, 0.08), 0.96, 1.28));
    }
  }
  updatePot(save, f);
  f.potConfidence = potConfidenceFor(f, save.date);
  f.ratingHistory = [
    { date: save.date, ratings: historyRatings(f.ratings), ovr: ovrDisplayed(historyRatings(f.ratings)), pot: f.pot, longevity: f.longevity, reason: 'joined the regional circuit' },
  ];
  f.promotionHistory = [
    { promotionId: promotion.id, promotionName: promotion.name, joinedOn: save.date, leftOn: null, reason: opts.amateur ? 'amateur debut' : 'signed' },
  ];
  save.fighters[f.id] = f;
  if (!isPlayerFighter(save, f.id)) {
    assignBestGymForFighter(save, f, rng);
  }
  if (save.regional && !opts.amateur) {
    save.regional.points[f.id] = clamp(f.record.wins * 3 - f.record.losses * 2 + f.winStreak * 2 + (targetOvr - level.rosterOvr) * 1.2 + rng.range(0, 6), 0, 60);
  }
  return f;
}

function buildPflRatings(baseRatings: Fighter['ratings'], seed: PflSeedFighter): Fighter['ratings'] {
  const biases: Record<PflSeedFighter['style'], Partial<Record<keyof Fighter['ratings'], number>>> = {
    striker: { striking: 7, cardio: 2, wrestling: -4, submissions: -4 },
    wrestler: { wrestling: 8, grappling: 4, cardio: 2, submissions: -3, striking: -3 },
    grappler: { grappling: 7, submissions: 8, wrestling: 2, striking: -4 },
    'all-around': { striking: 2, grappling: 2, wrestling: 2, cardio: 2 },
  };
  const out = { ...baseRatings };
  const styleBias = biases[seed.style] ?? {};
  const keys = Object.keys(out) as (keyof Fighter['ratings'])[];
  for (const k of keys) {
    out[k] = clamp(Math.round(seed.ovr + (styleBias[k] ?? 0) + ((baseRatings[k] - ovrDisplayed(baseRatings)) * 0.35)), 35, 95);
  }
  const avg = keys.reduce((s, k) => s + out[k], 0) / keys.length;
  const shift = seed.ovr - avg;
  for (const k of keys) out[k] = clamp(Math.round(out[k] + shift), 35, 95);
  return out;
}

/** Seeds the curated PFL roster (with former Bellator stars, champs, vets, and prospects) skipping any snapshot duplicate. */
export function seedPflRoster(save: SaveGame, rng: Rng): number {
  const pfl = promotionConfig(PFL_PROMOTION_ID);
  if (!pfl) return 0;
  const state = regionalStateOf(save);
  const existingNames = new Set(Object.values(save.fighters).map((f) => f.name.trim().toLowerCase()));
  let added = 0;

  for (const seed of PFL_SEED_ROSTER) {
    if (existingNames.has(seed.name.trim().toLowerCase())) continue;
    const bank = bankForCountry(seed.country) ?? pickNameBank(rng);
    const f = generateFighter(rng, {
      divisionId: seed.divisionId,
      targetOvr: seed.ovr,
      spread: 6,
      age: seed.age,
      today: save.date,
      idPrefix: 'pfl',
      idNumber: ++save.counters.fighter,
      countryBank: bank,
    });
    const parts = seed.name.split(/\s+/);
    f.name = seed.name;
    f.firstName = parts[0] ?? seed.name;
    f.lastName = parts.slice(1).join(' ') || parts[0] || '';
    f.nickname = seed.nickname ?? null;
    f.isRealPerson = true;
    f.ageAtSnapshot = seed.age;
    f.birthDate = estimatedBirthDate(f.id, seed.age, save.snapshot.snapshotDate);
    f.birthDateEstimated = true;
    f.country = seed.country;
    f.countryCode = seed.countryCode;
    f.ratings = buildPflRatings(f.ratings, seed);
    const ko = seed.koWins ?? Math.round(seed.wins * 0.4);
    const sub = Math.min(seed.wins - ko, seed.subWins ?? Math.round(seed.wins * 0.25));
    f.record = { wins: seed.wins, losses: seed.losses, draws: 0, noContests: 0 };
    f.methods = {
      koWins: ko,
      subWins: sub,
      decWins: Math.max(0, seed.wins - ko - sub),
      koLosses: Math.round(seed.losses * 0.35),
      subLosses: Math.round(seed.losses * 0.25),
      decLosses: Math.max(0, seed.losses - Math.round(seed.losses * 0.35) - Math.round(seed.losses * 0.25)),
    };
    f.winStreak = seed.isChampion ? rng.int(2, 5) : seed.losses <= 1 ? Math.min(seed.wins, rng.int(2, 4)) : rng.int(0, 2);
    f.lossStreak = 0;
    f.ufcRecord = emptyRecord();
    f.circuit = PFL_PROMOTION_ID;
    f.ranking = null;
    f.isChampion = false;
    f.isInterimChampion = false;
    f.contractId = null;
    f.gymId = null;
    f.popularity = clamp(seed.popularity, 10, 95);
    f.regionalPopularity = { [pfl.region]: clamp(Math.round(seed.popularity * 1.05), 10, 98) };
    f.development.hiddenCeiling = clamp(Math.max(seed.ovr, seed.pot), 45, 96);
    f.lastFightDate = addDays(save.date, -rng.int(35, 160));
    f.fame = generateFame(rng, f);
    f.fame.recognition = Math.max(f.fame.recognition, seed.popularity);
    f.fame.drawingPower = Math.max(f.fame.drawingPower, Math.round(seed.popularity * 0.9));
    f.social = generateSocial(rng, f);
    if (seed.formerBellator) {
      f.awards = [...f.awards, 'Former Bellator fighter'];
    }
    updatePot(save, f);
    f.potConfidence = potConfidenceFor(f, save.date);
    f.ratingHistory = [
      { date: save.date, ratings: historyRatings(f.ratings), ovr: ovrDisplayed(historyRatings(f.ratings)), pot: f.pot, longevity: f.longevity, reason: 'signed with PFL' },
    ];
    f.promotionHistory = [
      { promotionId: PFL_PROMOTION_ID, promotionName: pfl.name, joinedOn: save.date, leftOn: null, reason: seed.formerBellator ? 'Bellator merger roster' : 'active roster' },
    ];
    save.fighters[f.id] = f;
    assignBestGymForFighter(save, f, rng);
    signRegionalDeal(save, f, pfl, false);
    state.points[f.id] = clamp((seed.ovr - 62) * 1.8 + seed.wins * 0.6 - seed.losses * 0.8 + (seed.isChampion ? 18 : 0) + rng.range(0, 6), 6, 80);
    if (seed.isChampion) {
      const key = championKey(PFL_PROMOTION_ID, seed.divisionId);
      state.champions[key] = f.id;
      state.reigns.push({
        promotionId: PFL_PROMOTION_ID,
        divisionId: seed.divisionId,
        fighterId: f.id,
        wonOn: addDays(save.date, -rng.int(60, 320)),
        wonBoutId: null,
        lostOn: null,
        defenses: rng.int(0, 2),
      });
    }
    existingNames.add(seed.name.trim().toLowerCase());
    added++;
  }
  return added;
}

function normalizeFighterKey(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildSeedRatings(baseRatings: Fighter['ratings'], seed: Pick<GlobalOrgSeedFighter, 'style' | 'ovr'>): Fighter['ratings'] {
  const biases: Record<GlobalOrgSeedFighter['style'], Partial<Record<keyof Fighter['ratings'], number>>> = {
    striker: { striking: 7, cardio: 2, wrestling: -4, submissions: -4 },
    wrestler: { wrestling: 8, grappling: 4, cardio: 2, submissions: -3, striking: -3 },
    grappler: { grappling: 7, submissions: 8, wrestling: 2, striking: -4 },
    'all-around': { striking: 2, grappling: 2, wrestling: 2, cardio: 2 },
  };
  const out = { ...baseRatings };
  const styleBias = biases[seed.style] ?? {};
  const keys = Object.keys(out) as (keyof Fighter['ratings'])[];
  for (const k of keys) {
    out[k] = clamp(Math.round(seed.ovr + (styleBias[k] ?? 0) + ((baseRatings[k] - ovrDisplayed(baseRatings)) * 0.35)), 35, 95);
  }
  const avg = keys.reduce((s, k) => s + out[k], 0) / keys.length;
  const shift = seed.ovr - avg;
  for (const k of keys) out[k] = clamp(Math.round(out[k] + shift), 35, 95);
  return out;
}

/** Seeds curated real MMA fighters for ONE, RIZIN, KSW, Cage Warriors, Ares FC, and ICE CAGE with strict accent-insensitive deduplication. */
export function seedGlobalOrgRosters(save: SaveGame, rng: Rng): number {
  const state = regionalStateOf(save);
  const existingNames = new Set(Object.values(save.fighters).map((f) => normalizeFighterKey(f.name)));
  let added = 0;

  for (const seed of GLOBAL_ORG_SEED_ROSTER) {
    const promo = promotionConfig(seed.promotionId);
    if (!promo) continue;
    const keyName = normalizeFighterKey(seed.name);
    if (existingNames.has(keyName)) continue;
    const bank = bankForCountry(seed.country) ?? pickNameBank(rng);
    const idPrefix = promo.abbreviation.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'org';
    const f = generateFighter(rng, {
      divisionId: seed.divisionId,
      targetOvr: seed.ovr,
      spread: 6,
      age: seed.age,
      today: save.date,
      idPrefix,
      idNumber: ++save.counters.fighter,
      countryBank: bank,
    });
    const parts = seed.name.split(/\s+/);
    f.name = seed.name;
    f.firstName = parts[0] ?? seed.name;
    f.lastName = parts.slice(1).join(' ') || parts[0] || '';
    f.nickname = seed.nickname ?? null;
    f.isRealPerson = true;
    f.ageAtSnapshot = seed.age;
    f.birthDate = estimatedBirthDate(f.id, seed.age, save.snapshot.snapshotDate);
    f.birthDateEstimated = true;
    f.country = seed.country;
    f.countryCode = seed.countryCode;
    f.ratings = buildSeedRatings(f.ratings, seed);
    const ko = seed.koWins ?? Math.round(seed.wins * 0.4);
    const sub = Math.min(seed.wins - ko, seed.subWins ?? Math.round(seed.wins * 0.25));
    f.record = { wins: seed.wins, losses: seed.losses, draws: 0, noContests: 0 };
    f.methods = {
      koWins: ko,
      subWins: sub,
      decWins: Math.max(0, seed.wins - ko - sub),
      koLosses: Math.round(seed.losses * 0.35),
      subLosses: Math.round(seed.losses * 0.25),
      decLosses: Math.max(0, seed.losses - Math.round(seed.losses * 0.35) - Math.round(seed.losses * 0.25)),
    };
    f.winStreak = seed.isChampion ? rng.int(2, 5) : seed.losses <= 1 ? Math.min(seed.wins, rng.int(2, 4)) : rng.int(0, 2);
    f.lossStreak = 0;
    f.ufcRecord = emptyRecord();
    f.circuit = promo.id;
    f.ranking = null;
    f.isChampion = false;
    f.isInterimChampion = false;
    f.contractId = null;
    f.gymId = null;
    f.popularity = clamp(seed.popularity, 10, 95);
    f.regionalPopularity = { [promo.region]: clamp(Math.round(seed.popularity * 1.05), 10, 98) };
    f.development.hiddenCeiling = clamp(Math.max(seed.ovr, seed.pot), 45, 96);
    f.lastFightDate = addDays(save.date, -rng.int(35, 160));
    f.fame = generateFame(rng, f);
    f.fame.recognition = Math.max(f.fame.recognition, seed.popularity);
    f.fame.drawingPower = Math.max(f.fame.drawingPower, Math.round(seed.popularity * 0.9));
    f.social = generateSocial(rng, f);
    updatePot(save, f);
    f.potConfidence = potConfidenceFor(f, save.date);
    f.ratingHistory = [
      { date: save.date, ratings: historyRatings(f.ratings), ovr: ovrDisplayed(historyRatings(f.ratings)), pot: f.pot, longevity: f.longevity, reason: `signed with ${promo.abbreviation}` },
    ];
    f.promotionHistory = [
      { promotionId: promo.id, promotionName: promo.name, joinedOn: save.date, leftOn: null, reason: 'active roster' },
    ];
    save.fighters[f.id] = f;
    assignBestGymForFighter(save, f, rng);
    signRegionalDeal(save, f, promo, false);
    state.points[f.id] = clamp((seed.ovr - 62) * 1.8 + seed.wins * 0.6 - seed.losses * 0.8 + (seed.isChampion ? 18 : 0) + rng.range(0, 6), 6, 80);
    if (seed.isChampion) {
      const key = championKey(promo.id, seed.divisionId);
      if (!state.champions[key]) {
        state.champions[key] = f.id;
        state.reigns.push({
          promotionId: promo.id,
          divisionId: seed.divisionId,
          fighterId: f.id,
          wonOn: addDays(save.date, -rng.int(60, 320)),
          wonBoutId: null,
          lostOn: null,
          defenses: rng.int(0, 2),
        });
      }
    }
    existingNames.add(keyName);
    added++;
  }
  return added;
}

/**
 * Ensures PFL, ONE Championship, RIZIN, and all featured regional promotions are initialized,
 * populated with active rosters and champions, and scheduled on the global calendar regardless of game mode.
 */
export function ensureFeaturedWorldActive(save: SaveGame, rng: Rng): void {
  const state = regionalStateOf(save);
  const playerFighter = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  const playerDiv = playerFighter?.divisionId ?? null;

  for (const promoId of FEATURED_PROMOTION_IDS) {
    const promo = promotionConfig(promoId);
    if (!promo) continue;
    const baseDivs = [...(FEATURED_DEFAULT_DIVISIONS[promoId] ?? ['lightweight', 'welterweight', 'featherweight'])];
    if (playerDiv && state.playerPromotionId === promoId && !baseDivs.includes(playerDiv)) {
      baseDivs.push(playerDiv);
    }
    if (!state.circuits[promoId]) {
      state.circuits[promoId] = {
        divisions: baseDivs,
        eventNumber:
          promoId === PFL_PROMOTION_ID
            ? rng.int(10, 24)
            : promoId === ONE_PROMOTION_ID
              ? rng.int(165, 178)
              : promoId === RIZIN_PROMOTION_ID
                ? rng.int(46, 56)
                : promoId === ICE_CAGE_PROMOTION_ID
                  ? rng.int(4, 14)
                  : rng.int(18, 140),
      };
    } else {
      for (const d of baseDivs) {
        if (!state.circuits[promoId].divisions.includes(d)) state.circuits[promoId].divisions.push(d);
      }
    }
  }

  seedPflRoster(save, rng);
  seedGlobalOrgRosters(save, rng);

  for (const [promoId, circuit] of Object.entries(state.circuits)) {
    const promo = promotionConfig(promoId);
    if (!promo) continue;
    for (const divId of circuit.divisions) {
      ensureRegionalRoster(save, rng, promoId, divId);
      const key = championKey(promoId, divId);
      if (!state.champions[key]) {
        const roster = circuitRoster(save, promoId, divId).filter((f) => !isPlayerFighter(save, f.id));
        const best = [...roster].sort((a, b) => (state.points[b.id] ?? 0) - (state.points[a.id] ?? 0))[0];
        if (best) {
          state.champions[key] = best.id;
          state.reigns.push({
            promotionId: promoId,
            divisionId: divId,
            fighterId: best.id,
            wonOn: addDays(save.date, -rng.int(45, 290)),
            wonBoutId: null,
            lostOn: null,
            defenses: rng.int(0, 2),
          });
        }
      }
    }
  }

  scheduleRegionalCards(save, rng);

  // Guarantee pre-seeded regional fighters (e.g. Finnish ICE CAGE seeds) also start with a fitting home gym.
  for (const f of Object.values(save.fighters)) {
    if (f.circuit && !f.retired && f.activityStatus === 'active' && !isPlayerFighter(save, f.id) && !f.gymId) {
      assignBestGymForFighter(save, f, rng);
    }
  }
}

/** Keeps the roster of a promotion's division at its size, topping it up after departures. */
export function ensureRegionalRoster(save: SaveGame, rng: Rng, promotionId: string, divisionId: DivisionId): number {
  const promotion = promotionConfig(promotionId);
  if (!promotion || promotionId === PROVING_GROUND_ID) return 0;
  const size = REGIONAL_LEVELS[promotion.level].rosterSize;
  let made = 0;
  while (circuitRoster(save, promotionId, divisionId).length < size && made < size) {
    generateRegionalFighter(save, rng, promotion, divisionId);
    made++;
  }
  return made;
}

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

/** A regional deal. An amateur registration pays nothing, which is how amateur MMA works. */
export function regionalContract(save: SaveGame, fighter: Fighter, promotion: RegionalPromotionConfig, amateur: boolean): Contract {
  const level = REGIONAL_LEVELS[promotion.level];
  const champion = isRegionalChampion(save, fighter);
  const payScale = isPlayerFighter(save, fighter.id) ? DIFFICULTY[save.settings.difficulty].payScale : 1;
  const raw = level.baseShowPay * (1 + clamp(fighter.record.wins, 0, 15) * 0.06) * (champion ? 1.6 : 1) * payScale;
  const show = amateur ? 0 : Math.max(500, Math.round(raw / 50) * 50);
  const fights = amateur ? 99 : 4;
  save.counters.regionalContract = (save.counters.regionalContract ?? 0) + 1;
  return {
    id: `contract-${fighter.id}-${save.date}-r${save.counters.regionalContract}`,
    fighterId: fighter.id,
    promotion: amateur ? `${promotion.name} amateur division` : promotion.name,
    promotionId: promotion.id,
    startDate: save.date,
    endCondition: 'fights-exhausted',
    endDate: null,
    terms: {
      fights,
      showPay: show,
      winBonus: show,
      signingBonus: 0,
      ppvPoints: 0,
      championEscalator: Math.round(show * 0.5),
      mainEventBonus: Math.round(show * 0.25),
      shortNoticeBonus: Math.round(show * 0.25),
      guaranteedMinimum: 0,
      performanceBonusEligible: false,
      exclusive: !amateur,
    },
    fightsRemaining: fights,
    status: 'active',
    isSimulated: true,
    minimumTurnaroundDays: 35,
    injuryExtension: false,
    championClause: champion,
    weightClassClause: null,
    negotiationHistory: [],
    signedOn: save.date,
    note: amateur
      ? 'Amateur registration. Amateurs are not paid and the bouts count toward the amateur record only. Simulated.'
      : `Simulated ${REGIONAL_LEVELS[promotion.level].label.toLowerCase()} exclusive deal. Other promotions may only send official offers once this contract expires.`,
  };
}

function signRegionalDeal(save: SaveGame, fighter: Fighter, promotion: RegionalPromotionConfig, amateur: boolean): Contract {
  const current = fighter.contractId ? save.contracts[fighter.contractId] : null;
  if (current && current.status === 'active') current.status = 'expired';
  const contract = regionalContract(save, fighter, promotion, amateur);
  save.contracts[contract.id] = contract;
  fighter.contractId = contract.id;
  if (fighter.activityStatus === 'released') fighter.activityStatus = 'active';
  return contract;
}

// ---------------------------------------------------------------------------
// Starting a career on the circuit
// ---------------------------------------------------------------------------

function emptyState(): RegionalState {
  return {
    playerPromotionId: null,
    circuits: {},
    champions: {},
    reigns: [],
    points: {},
    callUp: { readiness: 0, history: [], offeredOn: null, tryoutInvitedOn: null, tryoutsLost: 0, calledUpOn: null },
    graduates: [],
    turnsProOn: null,
    lastMonthly: null,
  };
}

export function regionalStateOf(save: SaveGame): RegionalState {
  if (!save.regional) save.regional = emptyState();
  return save.regional;
}

/**
 * Puts the player on a regional promotion instead of the main roster. A fighter under eighteen
 * starts as an amateur: the starting record becomes the amateur record and the professional record
 * starts at zero.
 */
export function startRegionalCareer(save: SaveGame, fighter: Fighter, promotionId: string, rng: Rng): void {
  const promotion = promotionConfig(promotionId);
  if (!promotion || promotionId === PROVING_GROUND_ID) throw new Error(`Unknown regional promotion ${promotionId}.`);
  const state = regionalStateOf(save);
  const age = ageOn(fighter.birthDate, save.date) ?? fighter.ageAtSnapshot ?? 20;
  const amateur = age < PRO_AGE;

  state.playerPromotionId = promotion.id;
  state.circuits[promotion.id] = { divisions: [fighter.divisionId], eventNumber: rng.int(18, 140) };
  fighter.ufcRecord = emptyRecord();
  fighter.octagonDebut = null;
  if (amateur) {
    fighter.amateurRecord = { ...fighter.record };
    fighter.record = emptyRecord();
    fighter.methods = methodsFor(rng, 0, 0);
    fighter.winStreak = 0;
    fighter.lossStreak = 0;
    fighter.circuit = `${promotion.id}${AMATEUR}`;
    if (fighter.birthDate) {
      const [y, m, d] = fighter.birthDate.split('-');
      state.turnsProOn = `${Number(y) + PRO_AGE}-${m}-${d === '29' && m === '02' ? '28' : d}`;
    }
  } else {
    fighter.amateurRecord = fighter.amateurRecord ?? { wins: rng.int(3, 8), losses: rng.int(0, 2), draws: 0, noContests: 0 };
    fighter.circuit = promotion.id;
  }
  fighter.popularity = clamp(Math.round(fighter.popularity * 0.4), 1, 20);
  // Career purses follow the record onto the circuit. A created fighter's are seeded at main
  // promotion rates, so an amateur who has never been paid showed tens of thousands in career
  // earnings. An amateur has earned nothing; a professional is paid at this level's rates, as the
  // circuit's own fighters are.
  const level = REGIONAL_LEVELS[promotion.level];
  fighter.careerEarnings = amateur ? 0 : Math.round(fighter.record.wins * level.baseShowPay * 1.6 + fighter.record.losses * level.baseShowPay);
  signRegionalDeal(save, fighter, promotion, amateur);
  ensureRegionalRoster(save, rng, promotion.id, fighter.divisionId);
  state.points[fighter.id] = clamp(fighter.record.wins * 3 - fighter.record.losses * 2, 0, 30);
  // A vacant belt at the start gives the circuit its first title fight from the roster.
  const roster = circuitRoster(save, promotion.id, fighter.divisionId).filter((f) => f.id !== fighter.id);
  const best = [...roster].sort((a, b) => (state.points[b.id] ?? 0) - (state.points[a.id] ?? 0))[0];
  if (best) {
    state.champions[championKey(promotion.id, fighter.divisionId)] = best.id;
    state.reigns.push({ promotionId: promotion.id, divisionId: fighter.divisionId, fighterId: best.id, wonOn: addDays(save.date, -rng.int(40, 300)), wonBoutId: null, lostOn: null, defenses: rng.int(0, 2) });
  }
  scheduleRegionalCards(save, rng);

  addInboxMessage(save, {
    sender: 'manager',
    senderName: promotion.name,
    subject: amateur ? `Welcome to the ${promotion.abbreviation} amateur division` : `Signed with ${promotion.name}`,
    body: amateur
      ? `${fighter.name} is registered as an amateur with ${promotion.name}. Amateur bouts pay nothing and build the amateur record. The professional career starts at eighteen, on ${formatDate(state.turnsProOn ?? save.date)}. ${PROMOTION_NAME} scouts do not sign amateurs, but they do watch them.`
      : `${fighter.name} has signed a ${REGIONAL_LEVELS[promotion.level].label.toLowerCase()} deal with ${promotion.name}. Win here, climb the ${promotion.abbreviation} rankings, take the belt, and ${PROMOTION_NAME} will call. The Regional page shows how close the call up is.`,
    category: 'career',
    requiresAction: false,
    choices: [{ key: 'ack', label: 'Acknowledge' }],
    linkedFighterId: fighter.id,
  });
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

function saturdayOnOrAfter(date: IsoDate): IsoDate {
  let d = date;
  while (dayOfWeek(d) !== 6) d = addDays(d, 1);
  return d;
}

function createRegionalEvent(save: SaveGame, rng: Rng, promotion: RegionalPromotionConfig, date: IsoDate, name: string): FightCardEvent {
  const city = rng.pick(promotion.cities);
  const id = `evt-${++save.counters.event}`;
  const layout = promotionCardLayout(promotion);
  const event: FightCardEvent = {
    id,
    name,
    date,
    city,
    country: promotion.country,
    countryCode: promotion.countryCode,
    venue: `${city} ${promotion.venueLabel}`,
    tier: 'regional',
    boutIds: [],
    status: 'announced',
    attendance: null,
    drawScore: 0,
    fightOfTheNightBoutId: null,
    performanceBonusFighterIds: [],
    bonusAmount: 0,
    plannedBouts: layout.total,
    plannedMain: layout.main,
    plannedPrelim: layout.prelim,
    plannedEarly: 0,
    announcedBoutIds: [],
    weighInBoutIds: [],
    contestedBoutIds: [],
    canceledBoutIds: [],
    promotionId: promotion.id,
  };
  save.events[id] = event;
  return event;
}

/** Keeps the next two cards of every running promotion on the calendar. */
export function scheduleRegionalCards(save: SaveGame, rng: Rng): FightCardEvent[] {
  const state = save.regional;
  if (!state) return [];
  const created: FightCardEvent[] = [];
  for (const [promotionId, circuit] of Object.entries(state.circuits)) {
    const promotion = promotionConfig(promotionId);
    if (!promotion) continue;
    const level = REGIONAL_LEVELS[promotion.level];
    const cards = Object.values(save.events).filter((e) => e.promotionId === promotionId && e.status !== 'canceled');
    let upcoming = cards.filter((e) => e.status === 'announced' && e.date >= save.date).length;
    let last = cards.map((e) => e.date).sort().pop() ?? null;
    while (upcoming < 2) {
      let date = last ? addDays(last, rng.int(level.intervalDays[0], level.intervalDays[1])) : addDays(save.date, rng.int(24, 38));
      if (date < addDays(save.date, 21)) date = addDays(save.date, 21);
      date = saturdayOnOrAfter(date);
      circuit.eventNumber++;
      created.push(createRegionalEvent(save, rng, promotion, date, `${promotion.abbreviation} ${circuit.eventNumber}`));
      last = date;
      upcoming++;
    }
  }
  return created;
}

// ---------------------------------------------------------------------------
// Matchmaking
// ---------------------------------------------------------------------------

function regionalPurse(promotion: RegionalPromotionConfig, f: Fighter, title: boolean): { show: number; win: number } {
  const level = REGIONAL_LEVELS[promotion.level];
  const show = Math.round((level.baseShowPay * (1 + clamp(f.record.wins, 0, 15) * 0.05) * (title ? 1.5 : 1)) / 50) * 50;
  return { show, win: show };
}

function hasOpenOffer(save: SaveGame, fighterId: FighterId): boolean {
  for (const o of Object.values(save.fightOffers)) {
    if (o.status === 'open' && (o.fighterId === fighterId || o.opponentId === fighterId)) return true;
  }
  return false;
}

/** Whether a regional NPC can take a bout on this card. */
function npcFree(save: SaveGame, f: Fighter, eventDate: IsoDate): boolean {
  if (f.retired || f.activityStatus !== 'active') return false;
  if (isPlayerFighter(save, f.id)) return false;
  if (hasLiveBooking(save, f)) return false;
  if (hasOpenOffer(save, f.id)) return false;
  if (!canCompete(f, eventDate).ok || !canCompete(f, save.date).ok) return false;
  if (f.lastFightDate && daysBetween(f.lastFightDate, eventDate) < REGIONAL_TURNAROUND_DAYS) return false;
  return true;
}

function metRecently(save: SaveGame, a: FighterId, b: FighterId, days: number): boolean {
  const fa = save.fighters[a];
  if (!fa) return false;
  for (const id of fa.boutIds.slice(-6)) {
    const r = save.history.results[id];
    if (!r) continue;
    if ((r.fighterAId === b || r.fighterBId === b) && daysBetween(r.date, save.date) < days) return true;
  }
  return false;
}

function makeRegionalBout(
  save: SaveGame,
  event: FightCardEvent,
  promotion: RegionalPromotionConfig,
  a: Fighter,
  b: Fighter,
  opts: { title: boolean; reason: string }
): Bout | null {
  const bout: Bout = {
    id: `bout-${++save.counters.bout}`,
    eventId: event.id,
    date: event.date,
    fighterAId: a.id,
    fighterBId: b.id,
    divisionId: a.divisionId,
    contractedWeightLb: contractedWeight(a.divisionId, false),
    scheduledRounds: opts.title ? 5 : 3,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    isMainEvent: opts.title,
    isCoMain: false,
    cardSegment: 'main',
    boutOrder: opts.title ? 12 : 4,
    isCatchweight: false,
    status: 'scheduled',
    resultId: null,
    bookedOn: save.date,
    replacementHistory: [],
    cancelReason: null,
    purseA: regionalPurse(promotion, a, opts.title),
    purseB: regionalPurse(promotion, b, opts.title),
    weighInA: null,
    weighInB: null,
    bookingReason: opts.reason,
    bookingKind: 'regional',
    regionalTitle: opts.title,
  };
  const booked = bookBout(save, bout);
  return booked.created ? bout : null;
}

function existingTitleBout(save: SaveGame, promotionId: string, divisionId: DivisionId): Bout | null {
  for (const b of Object.values(save.bouts)) {
    if (b.status !== 'scheduled' || !b.regionalTitle || b.divisionId !== divisionId) continue;
    if (save.events[b.eventId]?.promotionId === promotionId) return b;
  }
  for (const o of Object.values(save.fightOffers)) {
    if (o.status === 'open' && o.regionalTitle && o.divisionId === divisionId && save.events[o.eventId]?.promotionId === promotionId) return {} as Bout;
  }
  return null;
}

/** The player can take an ordinary offer for this card. */
function playerCanBeOffered(save: SaveGame, me: Fighter, event: FightCardEvent): boolean {
  return offerBlockReason(save, me, { eventDate: event.date }) === null;
}

/**
 * The player has earned the next title shot: a professional at the top of the standings, below
 * the champion, on a run. The same gate the belt block applies to any challenger.
 */
function playerIsNumberOneContender(standings: RegionalStanding, me: Fighter): boolean {
  return !isAmateurFighter(me) && standings.entries[0]?.fighterId === me.id && me.winStreak >= 2;
}

/**
 * The player is already committed to an earlier card (booked on it, or holding its offer) and
 * can compete on this one. A card enters the booking window while the player is still busy with
 * the one before, so this is the state the number one contender is almost always in when the belt
 * is booked. While it holds, the belt waits; it lasts only until that earlier card is fought.
 */
function playerCommittedToEarlierCard(save: SaveGame, me: Fighter, event: FightCardEvent): boolean {
  if (!canCompete(me, event.date).ok) return false;
  const live = hasLiveBooking(save, me);
  if (live) return live.date < event.date;
  for (const o of Object.values(save.fightOffers)) {
    if (o.status !== 'open' || o.fighterId !== me.id) continue;
    const at = save.events[o.eventId]?.date;
    if (at && at < event.date) return true;
  }
  return false;
}

/**
 * Who the player meets for the belt on this card, if anyone. The champion defends against the
 * best free contender; the number one contender meets the champion, or the next free contender
 * for a vacant belt. Null means no title fight for the player here.
 */
function playerTitleOpponent(save: SaveGame, promotionId: string, divisionId: DivisionId, me: Fighter, event: FightCardEvent): Fighter | null {
  if (isAmateurFighter(me) || existingTitleBout(save, promotionId, divisionId)) return null;
  const standings = regionalStandings(save, promotionId, divisionId);
  const holder = standings.championId;
  const contenders = standings.entries
    .map((e) => save.fighters[e.fighterId])
    .filter((f): f is Fighter => Boolean(f) && f.id !== me.id && npcFree(save, f, event.date));
  if (holder === me.id) return contenders[0] ?? null;
  if (!playerIsNumberOneContender(standings, me)) return null;
  if (holder) {
    const champ = save.fighters[holder];
    return champ && npcFree(save, champ, event.date) ? champ : null;
  }
  return contenders[0] ?? null;
}

function offerPlayerBout(
  save: SaveGame,
  rng: Rng,
  event: FightCardEvent,
  promotion: RegionalPromotionConfig,
  me: Fighter,
  opponent: Fighter,
  opts: { title: boolean; amateur: boolean; reason: string }
): boolean {
  const offer = createFightOffer(save, me, opponent, event, rng, {
    isMainEvent: opts.title,
    isTitleFight: false,
    isInterimTitleFight: false,
    scheduledRounds: opts.title ? 5 : 3,
    reason: opts.reason,
    isReplacementSlot: false,
    bookingKind: 'regional',
    senderName: `${promotion.abbreviation} matchmaking`,
    isAmateur: opts.amateur,
    regionalTitle: opts.title,
  });
  return Boolean(offer);
}

/** Books a regional card: the belt first, then the player's offer, then the rest of the roster. */
function bookRegionalCard(save: SaveGame, rng: Rng, event: FightCardEvent): void {
  const state = save.regional!;
  const promotion = promotionConfig(event.promotionId);
  if (!promotion || event.promotionId === PROVING_GROUND_ID) return;
  const circuit = state.circuits[promotion.id];
  if (!circuit) return;
  const controlledIds = getPlayerFighterIds(save);

  for (const divisionId of circuit.divisions) {
    const key = championKey(promotion.id, divisionId);
    const standings = regionalStandings(save, promotion.id, divisionId);
    const playerHere =
      controlledIds
        .map((id) => save.fighters[id])
        .find((f): f is Fighter => Boolean(f && !f.retired && f.circuit?.replace(AMATEUR, '') === promotion.id && f.divisionId === divisionId)) ?? null;
    const playerAmateur = isAmateurFighter(playerHere);
    const playerFree = playerHere ? playerCanBeOffered(save, playerHere, event) : false;

    // The belt.
    let championId = state.champions[key] ?? null;
    const champion = championId ? save.fighters[championId] : null;
    if (champion && (champion.retired || champion.circuit !== promotion.id || champion.divisionId !== divisionId)) {
      vacateRegionalTitle(save, promotion.id, divisionId, 'vacated');
      championId = null;
    }
    if (!existingTitleBout(save, promotion.id, divisionId)) {
      const contenders = standings.entries.map((e) => save.fighters[e.fighterId]).filter((f): f is Fighter => Boolean(f));
      const champ = championId ? save.fighters[championId] : null;
      const champReady = champ && (champ.id === playerHere?.id ? playerFree : npcFree(save, champ, event.date)) && (!champ.lastFightDate || daysBetween(champ.lastFightDate, event.date) >= CHAMPION_IDLE_DAYS);
      const challengers = contenders.filter((f) => (f.id === playerHere?.id ? playerFree && f.winStreak >= 2 : npcFree(save, f, event.date)));
      // The number one contender who is busy with the card before keeps the shot: the belt is not
      // handed to the next contender behind them. Without this the player could never fight for
      // it, because every belt was booked while they were still committed to their previous bout.
      const holdForPlayer = Boolean(
        playerHere && champ?.id !== playerHere.id && playerIsNumberOneContender(standings, playerHere) && playerCommittedToEarlierCard(save, playerHere, event)
      );
      if (champ && champReady && challengers[0]) {
        const challenger = challengers[0];
        if (playerHere && !playerAmateur && (challenger.id === playerHere.id || champ.id === playerHere.id)) {
          const opp = champ.id === playerHere.id ? challenger : champ;
          offerPlayerBout(save, rng, event, promotion, playerHere, opp, {
            title: true,
            amateur: false,
            reason: champ.id === playerHere.id ? `A defence of the ${promotion.abbreviation} title against the number one contender` : `A shot at the ${promotion.abbreviation} title, earned as the number one contender`,
          });
        } else if (challenger.id !== playerHere?.id && champ.id !== playerHere?.id && !holdForPlayer) {
          makeRegionalBout(save, event, promotion, champ, challenger, { title: true, reason: `${promotion.abbreviation} title: the champion against the number one contender` });
        }
      } else if (!champ && challengers.length >= 2) {
        const [x, y] = challengers;
        if (playerHere && !playerAmateur && (x.id === playerHere.id || y.id === playerHere.id)) {
          offerPlayerBout(save, rng, event, promotion, playerHere, x.id === playerHere.id ? y : x, { title: true, amateur: false, reason: `For the vacant ${promotion.abbreviation} title` });
        } else if (!holdForPlayer) {
          makeRegionalBout(save, event, promotion, x, y, { title: true, reason: `For the vacant ${promotion.abbreviation} title` });
        }
      }
    }

    // The player's own bout.
    if (playerHere && playerCanBeOffered(save, playerHere, event) && !hasOpenOffer(save, playerHere.id)) {
      if (playerAmateur) {
        const opp = generateRegionalFighter(save, rng, promotion, divisionId, {
          amateur: true,
          ovr: clamp(ovrDisplayed(playerHere.ratings) + rng.normal(0, 4), 25, 70),
          age: rng.int(MIN_REGIONAL_START_AGE, 20),
        });
        offerPlayerBout(save, rng, event, promotion, playerHere, opp, { title: false, amateur: true, reason: `An amateur bout on the ${promotion.abbreviation} undercard` });
      } else {
        // A title fight first, when the player is the champion or has earned the shot. The belt
        // block above only books one when the player is free on the day it runs, which the player
        // rarely is; this is the moment they are free.
        const titleOpponent = playerTitleOpponent(save, promotion.id, divisionId, playerHere, event);
        const holdsBelt = state.champions[key] === playerHere.id;
        if (titleOpponent) {
          const rank = regionalStandings(save, promotion.id, divisionId).entries.find((e) => e.fighterId === titleOpponent.id)?.rank ?? null;
          offerPlayerBout(save, rng, event, promotion, playerHere, titleOpponent, {
            title: true,
            amateur: false,
            reason: holdsBelt
              ? `A defence of the ${promotion.abbreviation} title against the number ${rank ?? 1} contender`
              : state.champions[key]
                ? `A shot at the ${promotion.abbreviation} title, earned as the number one contender`
                : `For the vacant ${promotion.abbreviation} title`,
          });
        }
      }
      // A champion does not take ordinary bouts, as NPC champions never do: the belt is defended
      // or it waits. A champion who lost a non title fight used to keep the belt and hand the
      // winner a top contender's points.
      if (!playerAmateur && !hasOpenOffer(save, playerHere.id) && state.champions[key] !== playerHere.id) {
        const myPoints = state.points[playerHere.id] ?? 0;
        const target = myPoints + (playerHere.winStreak >= 2 ? 10 : playerHere.lossStreak >= 1 ? -6 : 3);
        const candidates = circuitRoster(save, promotion.id, divisionId).filter(
          (f) => f.id !== playerHere.id && f.id !== state.champions[key] && npcFree(save, f, event.date) && !metRecently(save, playerHere.id, f.id, 365)
        );
        const pick = candidates
          // Standing and ability both: a regional matchmaker builds a prospect against people at
          // their level, not only against whoever sits next to them in the table.
          .map((f) => ({ f, score: Math.abs((state.points[f.id] ?? 0) - target) + Math.abs(ovrDisplayed(f.ratings) - ovrDisplayed(playerHere.ratings) - (playerHere.winStreak >= 2 ? 2 : 0)) * 1.5 + rng.range(0, 6) }))
          .sort((a, b) => a.score - b.score)[0]?.f;
        if (pick) {
          const rank = standings.entries.find((e) => e.fighterId === pick.id)?.rank ?? null;
          offerPlayerBout(save, rng, event, promotion, playerHere, pick, {
            title: false,
            amateur: false,
            reason: rank ? `${promotion.abbreviation} matchmaking against the number ${rank} ranked fighter` : `${promotion.abbreviation} matchmaking against a fighter building a record`,
          });
        }
      }
    }

    // Remaining bouts are filled across all active divisions below.
  }

  const layout = promotionCardLayout(promotion);
  const usedOnCard = new Set<FighterId>();
  for (const id of event.boutIds) {
    const b = save.bouts[id];
    if (b && b.status === 'scheduled') {
      usedOnCard.add(b.fighterAId);
      usedOnCard.add(b.fighterBId);
    }
  }
  const activeCount = () => event.boutIds.filter((id) => save.bouts[id]?.status === 'scheduled').length;
  let guard = 0;
  let madeAny = true;
  while (activeCount() < layout.total && madeAny && guard++ < 4) {
    madeAny = false;
    for (const divisionId of circuit.divisions) {
      if (activeCount() >= layout.total) break;
      const key = championKey(promotion.id, divisionId);
      const pool = circuitRoster(save, promotion.id, divisionId)
        .filter((f) => f.id !== state.champions[key] && !usedOnCard.has(f.id) && npcFree(save, f, event.date))
        .sort((a, b) => (state.points[b.id] ?? 0) - (state.points[a.id] ?? 0));
      let paired = false;
      for (let i = 0; i < pool.length && !paired; i++) {
        const a = pool[i];
        if (usedOnCard.has(a.id)) continue;
        for (let j = i + 1; j < Math.min(pool.length, i + 5); j++) {
          const b = pool[j];
          if (usedOnCard.has(b.id) || metRecently(save, a.id, b.id, 270)) continue;
          if (makeRegionalBout(save, event, promotion, a, b, { title: false, reason: `${promotion.abbreviation} matchmaking between fighters close in the standings` })) {
            usedOnCard.add(a.id);
            usedOnCard.add(b.id);
            paired = true;
            madeAny = true;
          }
          break;
        }
      }
    }
  }
  orderRegionalCard(save, event);
}

/**
 * Orders a regional card into Main Card (including Main Event & Co-Main) and Prelim Card
 * strictly by merit (title stakes, Ovr, fame, streak, finishes, standing), never artificially
 * boosting the player ahead of more accomplished fighters.
 */
export function orderRegionalCard(save: SaveGame, event: FightCardEvent): void {
  orderEventCard(save, event);
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export function vacateRegionalTitle(save: SaveGame, promotionId: string, divisionId: DivisionId, why: 'vacated' | 'stripped' | 'called up'): void {
  const state = save.regional;
  if (!state) return;
  const key = championKey(promotionId, divisionId);
  const holder = state.champions[key];
  if (!holder) return;
  state.champions[key] = null;
  const reign = state.reigns.find((r) => r.promotionId === promotionId && r.divisionId === divisionId && r.fighterId === holder && r.lostOn === null);
  if (reign) reign.lostOn = save.date;
  const f = save.fighters[holder];
  const promotion = promotionConfig(promotionId);
  if (f && promotion && (isPlayerFighter(save, f.id) || state.playerPromotionId === promotionId)) {
    pushNews(save, {
      date: save.date,
      headline: `The ${promotion.abbreviation} ${DIVISION_BY_ID[divisionId].name.toLowerCase()} title is vacant`,
      body: why === 'called up' ? `${f.name} has been called up by ${PROMOTION_NAME} and leaves the belt behind.` : `${f.name} no longer holds the ${promotion.abbreviation} title.`,
      tags: ['regional'],
      fighterIds: [f.id],
      importance: 2,
    });
  }
}

/**
 * The regional consequences of a regional result. Called by `applyResult` in place of the main
 * promotion's rankings, titles and contenders, none of which a regional bout touches.
 */
export function applyRegionalResult(save: SaveGame, bout: Bout, result: FightResult, rng: Rng): string[] {
  const state = save.regional;
  const event = save.events[bout.eventId];
  const notes: string[] = [];
  if (!state || !event?.promotionId) return notes;
  const promotion = promotionConfig(event.promotionId);
  if (!promotion) return notes;
  const winner = result.winnerId ? save.fighters[result.winnerId] : null;
  const loser = result.loserId ? save.fighters[result.loserId] : null;
  const involvesPlayer = isPlayerFighter(save, bout.fighterAId) || isPlayerFighter(save, bout.fighterBId);

  if (event.promotionId === PROVING_GROUND_ID) {
    return applyTryoutResult(save, bout, result, rng);
  }
  if (bout.isAmateur) return notes;

  const rankOf = (id: FighterId) => regionalStandings(save, promotion.id, bout.divisionId).entries.find((e) => e.fighterId === id)?.rank ?? null;
  if (winner && loser) {
    const loserRank = rankOf(loser.id);
    const loserWasChamp = state.champions[championKey(promotion.id, bout.divisionId)] === loser.id;
    const gain = 10 + (isFinish(result.method) ? 4 : 0) + (loserWasChamp ? 10 : loserRank ? (11 - loserRank) * 0.8 : 0);
    state.points[winner.id] = (state.points[winner.id] ?? 0) + gain;
    state.points[loser.id] = Math.max(0, (state.points[loser.id] ?? 0) - (result.method === 'decision-split' ? 3 : 6));
  } else {
    for (const id of [bout.fighterAId, bout.fighterBId]) state.points[id] = (state.points[id] ?? 0) + 2;
  }

  if (bout.regionalTitle) {
    const key = championKey(promotion.id, bout.divisionId);
    const holder = state.champions[key] ?? null;
    const winnerMadeWeight = winner ? (bout.fighterAId === winner.id ? bout.weighInA?.madeWeight : bout.weighInB?.madeWeight) !== false : false;
    if (winner && winner.id === holder) {
      const reign = state.reigns.find((r) => r.fighterId === holder && r.promotionId === promotion.id && r.divisionId === bout.divisionId && r.lostOn === null);
      if (reign) reign.defenses++;
      notes.push(`${winner.name} defends the ${promotion.abbreviation} title.`);
    } else if (winner && winnerMadeWeight) {
      if (holder) {
        const reign = state.reigns.find((r) => r.fighterId === holder && r.promotionId === promotion.id && r.divisionId === bout.divisionId && r.lostOn === null);
        if (reign) reign.lostOn = result.date;
      }
      state.champions[key] = winner.id;
      state.reigns.push({ promotionId: promotion.id, divisionId: bout.divisionId, fighterId: winner.id, wonOn: result.date, wonBoutId: bout.id, lostOn: null, defenses: 0 });
      winner.awards.push(`${promotion.abbreviation} ${DIVISION_BY_ID[bout.divisionId].name} Champion`);
      notes.push(`${winner.name} is the new ${promotion.abbreviation} ${DIVISION_BY_ID[bout.divisionId].name.toLowerCase()} champion.`);
    } else if (holder && winner && !winnerMadeWeight && loser?.id === holder) {
      vacateRegionalTitle(save, promotion.id, bout.divisionId, 'vacated');
    }
    for (const note of notes) {
      pushNews(save, { date: result.date, headline: note, body: result.narrativeSummary, tags: ['regional', 'title'], fighterIds: [bout.fighterAId, bout.fighterBId], importance: involvesPlayer ? 4 : 2 });
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// The call up
// ---------------------------------------------------------------------------

export interface ReadinessFactor {
  key: string;
  label: string;
  points: number;
  detail: string;
}

export interface CallUpReadiness {
  score: number;
  factors: ReadinessFactor[];
  /** Hard requirements not yet met. A fighter with any of these is not signed whatever the score. */
  blockers: string[];
  verdict: string;
}

export interface ResumeQuality {
  totalProBouts: number;
  wins: number;
  losses: number;
  draws: number;
  winRatio: number;
  finishes: number;
  finishRate: number;
  loggedWins: number;
  qualityWins: number;
  strongWins: number;
  easyWins: number;
  avgBeatenOvr: number | null;
  orgLevel: 1 | 2 | 3;
  orgPrestige: number;
  isChampion: boolean;
  exceptionalProspect: boolean;
}

function estimateOpponentOvrAtDate(opp: Fighter, date: IsoDate): number {
  const hist = opp.ratingHistory;
  if (hist && hist.length > 0) {
    let best = hist[0];
    for (const h of hist) {
      if (h.date <= date && h.date >= best.date) best = h;
    }
    if (typeof best.ovr === 'number') return best.ovr;
  }
  return ovrDisplayed(opp.ratings);
}

/**
 * Evaluates a regional fighter's real resume quality from logged pro bouts, beaten opponent
 * strength, organization prestige, finishing rate, and current standing.
 * Shared by regional call-ups, Proving Ground, DWCS, TUF, and AI graduations.
 */
export function computeResumeQuality(save: SaveGame, f: Fighter): ResumeQuality {
  const promotion = promotionOfFighter(f);
  const orgLevel: 1 | 2 | 3 = promotion?.level ?? 1;
  const orgPrestige = promotion?.reputation ?? (orgLevel === 3 ? 74 : orgLevel === 2 ? 60 : 42);
  const wins = f.record.wins;
  const losses = f.record.losses;
  const draws = f.record.draws;
  const totalProBouts = wins + losses + draws;
  const winRatio = totalProBouts > 0 ? wins / totalProBouts : 0;
  const finishes = f.methods.koWins + f.methods.subWins;
  const finishRate = wins > 0 ? finishes / wins : 0;
  const ovr = ovrDisplayed(f.ratings);
  const amateur = isAmateurFighter(f);
  const isChampion = !amateur && isRegionalChampion(save, f);

  let loggedWins = 0;
  let qualityWins = 0;
  let strongWins = 0;
  let easyWins = 0;
  let sumBeatenOvr = 0;

  for (const bid of f.boutIds ?? []) {
    const bout = save.bouts[bid];
    if (!bout || bout.isAmateur) continue;
    const res = bout.resultId ? save.history.results[bout.resultId] : save.history.results[bid];
    if (!res || res.winnerId !== f.id) continue;
    const oppId = res.fighterAId === f.id ? res.fighterBId : res.fighterAId;
    const opp = save.fighters[oppId];
    if (!opp) continue;
    loggedWins++;
    const oppOvr = estimateOpponentOvrAtDate(opp, res.date);
    sumBeatenOvr += oppOvr;
    const oppHadGoodRecord = opp.record.wins >= Math.max(3, opp.record.losses + 2);
    const oppIsStrong = oppOvr >= 58 || (oppOvr >= 55 && oppHadGoodRecord) || Boolean(opp.isChampion);
    const oppIsQuality = oppOvr >= 52 || (oppOvr >= 49 && oppHadGoodRecord);
    if (oppIsStrong) {
      strongWins++;
      qualityWins++;
    } else if (oppIsQuality) {
      qualityWins++;
    } else {
      easyWins++;
    }
  }

  const avgBeatenOvr = loggedWins > 0 ? Math.round((sumBeatenOvr / loggedWins) * 10) / 10 : null;

  // For fighters whose earlier career predates the save (no logged bouts yet), estimate conservatively
  // from their organization tier and current skill rather than treating them as having zero opposition.
  const effectiveStrongWins =
    loggedWins >= 3 ? strongWins : Math.round(wins * (orgLevel === 3 ? 0.45 : orgLevel === 2 ? 0.25 : 0.1));
  const effectiveQualityWins =
    loggedWins >= 3 ? qualityWins : Math.round(wins * (orgLevel === 3 ? 0.72 : orgLevel === 2 ? 0.48 : 0.25));

  const exceptionalProspect =
    ovr >= 72 &&
    f.pot >= 86 &&
    f.winStreak >= 5 &&
    wins >= 5 &&
    losses <= 1 &&
    finishRate >= 0.58 &&
    effectiveStrongWins >= 2;

  return {
    totalProBouts,
    wins,
    losses,
    draws,
    winRatio,
    finishes,
    finishRate,
    loggedWins,
    qualityWins: effectiveQualityWins,
    strongWins: effectiveStrongWins,
    easyWins,
    avgBeatenOvr,
    orgLevel,
    orgPrestige,
    isChampion,
    exceptionalProspect,
  };
}

/**
 * How close a regional fighter is to a main promotion contract.
 *
 * Requires multiple meaningful wins against credible competition, solid organization prestige,
 * convincing form/finishes, standing, ability, and visibility. Easy wins against weak opponents
 * are discounted so both player and AI fighters build authentic careers before reaching the UFC.
 */
export function callUpReadiness(save: SaveGame, f: Fighter): CallUpReadiness {
  const promotion = promotionOfFighter(f);
  const level = promotion ? REGIONAL_LEVELS[promotion.level] : REGIONAL_LEVELS[1];
  const resume = computeResumeQuality(save, f);
  const factors: ReadinessFactor[] = [];
  const add = (key: string, label: string, points: number, detail: string) =>
    factors.push({ key, label, points: Math.round(points * 10) / 10, detail });

  const w = resume.wins;
  const l = resume.losses;
  const easyDiscount = resume.loggedWins >= 3 ? clamp((resume.easyWins / Math.max(1, resume.loggedWins)) * 0.45, 0, 0.42) : 0;
  const recordPts = clamp(w * 2.15 * (1 - easyDiscount) - l * 4.8, -16, 20);
  add(
    'record',
    'Professional record',
    recordPts,
    `${w}-${l}${f.record.draws ? `-${f.record.draws}` : ''} as a professional${resume.loggedWins >= 3 && resume.easyWins >= Math.ceil(resume.loggedWins * 0.5) ? ' (heavily padded against low-tier foes)' : ''}`
  );

  // Explicit opponent quality factor so padding wins against weak opponents never substitutes for real tests.
  let oppQualPts = 0;
  if (resume.loggedWins >= 2 && resume.avgBeatenOvr !== null) {
    oppQualPts = clamp(
      (resume.avgBeatenOvr - 51) * 1.15 + resume.strongWins * 2.6 + Math.max(0, resume.qualityWins - 1) * 1.0 - resume.easyWins * 1.4,
      -10,
      18
    );
  } else {
    oppQualPts = clamp(resume.strongWins * 2.8 + resume.qualityWins * 0.9 - (resume.orgLevel === 1 ? 3 : 0), -6, 14);
  }
  add(
    'opponent-quality',
    'Opponent quality',
    oppQualPts,
    resume.avgBeatenOvr !== null
      ? `${resume.qualityWins} quality win${resume.qualityWins === 1 ? '' : 's'} (${resume.strongWins} strong), avg beaten Ovr ${resume.avgBeatenOvr}`
      : `${resume.qualityWins} estimated quality wins at ${level.label.toLowerCase()}`
  );

  const formScale = resume.orgLevel === 3 ? 1.0 : resume.orgLevel === 2 ? 0.85 : 0.7;
  add(
    'form',
    'Current form',
    clamp(f.winStreak * 2.3 * formScale, 0, 12) - clamp(f.lossStreak * 8, 0, 20),
    f.winStreak > 0 ? `${f.winStreak} straight wins` : f.lossStreak > 0 ? `${f.lossStreak} straight losses` : 'No streak'
  );

  add(
    'finishes',
    'Finishing',
    w >= 5 ? clamp((resume.finishRate - 0.45) * 24, -5, 10) : 0,
    w >= 5 ? `${Math.round(resume.finishRate * 100)} percent of wins inside the distance` : 'Need at least 5 wins to evaluate finishing'
  );

  const amateur = isAmateurFighter(f);
  const champion = resume.isChampion;
  const rank = amateur ? null : regionalRank(save, f);
  const standingBase = champion ? 17 : rank !== null && rank <= 3 ? 9 : rank !== null && rank <= 6 ? 4 : 0;
  const prestigeWeight = clamp((resume.orgPrestige / 75) * level.scoutWeight, 0.35, 1.05);
  add(
    'standing',
    'Regional standing',
    standingBase * prestigeWeight,
    amateur ? 'Amateur' : champion ? `${promotion?.abbreviation ?? 'Regional'} champion` : rank ? `Ranked number ${rank}` : 'Unranked'
  );

  const levelPts = resume.orgLevel === 3 ? 9 + (resume.orgPrestige >= 74 ? 2 : 0) : resume.orgLevel === 2 ? 4 : 0;
  add('level', 'Organization prestige', levelPts, promotion ? `${promotion.name} (${level.label}, rep ${resume.orgPrestige})` : 'Unknown');

  const ovr = ovrDisplayed(f.ratings);
  add('ability', 'Ability against the main roster', clamp((ovr - 62) * 1.15, -18, 12), `Ovr ${ovr} (Ovr alone never guarantees a UFC deal)`);

  const age = ageOn(f.birthDate, save.date) ?? f.ageAtSnapshot ?? 26;
  const upside = age <= 24 && f.pot >= ovr + 8 ? 4 : age <= 26 && f.pot >= ovr + 5 ? 2 : 0;
  const rareLift = resume.exceptionalProspect ? 5 : 0;
  const agePenalty = age >= 35 ? -15 : age >= 32 ? -8 : 0;
  add('age', 'Age and Pot', upside + rareLift + agePenalty, `Age ${age}, Pot ${f.pot}`);

  const recognition = Math.max(f.popularity ?? 0, f.fame?.recognition ?? 0);
  add('draw', 'Notoriety & following', clamp(recognition * 0.14, 0, 7), `Recognition ${Math.round(recognition)}`);

  const blockers: string[] = [];
  if (age < PRO_AGE || amateur) blockers.push(`Turn professional first, at ${PRO_AGE}.`);
  const minFights = resume.exceptionalProspect ? 6 : resume.orgLevel === 3 ? 8 : resume.orgLevel === 2 ? 9 : 10;
  const minWins = resume.exceptionalProspect ? 5 : resume.orgLevel === 3 ? 6 : resume.orgLevel === 2 ? 7 : 8;
  if (resume.totalProBouts < minFights) {
    blockers.push(`At least ${minFights} professional fights. ${resume.totalProBouts} so far.`);
  }
  if (w < minWins) {
    blockers.push(`At least ${minWins} professional wins. ${w} so far.`);
  }
  const minStreak = champion && resume.orgLevel === 3 && w >= 8 ? 2 : 3;
  if (f.lossStreak > 0 || f.winStreak < minStreak) {
    blockers.push(`Active win streak of at least ${minStreak} fights (${f.winStreak} now).`);
  }
  if (resume.loggedWins >= 4 && resume.qualityWins < 2) {
    blockers.push('Beat stronger, winning-record opponents before scouts take serious notice.');
  }
  if (promotion && isPlayerFighter(save, f.id) && !amateur && !hasCircuitBout(save, f, promotion.id)) {
    blockers.push(`At least one bout on the ${promotion.abbreviation} circuit first.`);
  }
  if (!amateur && resume.orgLevel === 1 && !champion && !resume.exceptionalProspect) {
    blockers.push('Step up to a national/international promotion or win the local title first.');
  }

  const score = clamp(Math.round(factors.reduce((s, x) => s + x.points, 0)), 0, 100);
  const verdict =
    blockers.length > 0
      ? blockers[0]
      : score >= CALL_UP_THRESHOLD
        ? `Ready. ${PROMOTION_ABBREVIATION} scouts are pushing to sign.`
        : score >= TRYOUT_THRESHOLD
          ? `On the radar. A Proving Ground tryout, DWCS, or TUF look is realistic.`
          : `Still building. Keep beating tougher opponents and climbing bigger promotions.`;
  return { score, factors, blockers, verdict };
}

/** Whether the fighter has a completed professional bout on this promotion's cards. */
function hasCircuitBout(save: SaveGame, f: Fighter, promotionId: string): boolean {
  for (const id of f.boutIds) {
    const bout = save.bouts[id];
    if (!bout || bout.isAmateur || !save.history.results[id]) continue;
    if (save.events[bout.eventId]?.promotionId === promotionId) return true;
  }
  return false;
}

/** Puts a main promotion contract in front of the player. */
export function offerCallUp(save: SaveGame, f: Fighter, rng: Rng, why: string): ContractOffer {
  const state = regionalStateOf(save);
  const offer = createContractOffer(f, save, rng);
  offer.id = `coffer-callup-${f.id}-${save.date}`;
  offer.callUp = true;
  offer.leverageSummary = `A first ${PROMOTION_ABBREVIATION} contract. ${why}`;
  save.contractOffers[offer.id] = offer;
  state.callUp.offeredOn = save.date;
  addInboxMessage(save, {
    sender: 'contract-rep',
    senderName: PROMOTION_CONTRACTS,
    subject: `The call up: ${PROMOTION_NAME} wants to sign ${f.name}`,
    body: `${why} ${PROMOTION_NAME} is offering a ${offer.terms.fights} fight contract at ${formatMoney(offer.terms.showPay)} to show and ${formatMoney(offer.terms.winBonus)} to win. Signing ends the regional deal and moves the career to the main roster, where the debut is against another newcomer. The offer is open until ${formatDate(offer.deadline)}.`,
    category: 'contract',
    requiresAction: true,
    deadline: offer.deadline,
    choices: [{ key: 'open-negotiation', label: 'Open negotiation' }],
    linkedFighterId: f.id,
    recipientFighterId: f.id,
    linkedOfferId: offer.id,
  });
  pushNews(save, {
    date: save.date,
    headline: `${PROMOTION_ABBREVIATION} makes an offer to ${f.name}`,
    body: why,
    tags: ['regional', 'roster'],
    fighterIds: [f.id],
    importance: 3,
  });
  return offer;
}

/** Signs a call up offer and moves the player to the main roster. */
export function signCallUpOffer(save: SaveGame, f: Fighter, offer: ContractOffer, round: NegotiationRound | null): Contract {
  const contract = signContractOffer(save, f, offer, round);
  graduateToMainRoster(save, f, 'signed');
  return contract;
}

/**
 * Moves a fighter from the circuit to the main promotion's world.
 *
 * The regional belt is vacated, any regional booking or offer is closed, and the fighter arrives on
 * the main roster unranked with no promotional record, which is what makes the existing debut rule
 * match them with another newcomer.
 */
export function graduateToMainRoster(save: SaveGame, f: Fighter, how: 'signed' | 'npc', rng?: Rng): void {
  const state = regionalStateOf(save);
  const promotionId = f.circuit?.replace(AMATEUR, '') ?? null;
  if (!promotionId) return;
  const promotion = promotionConfig(promotionId);
  const wasChampion = isRegionalChampion(save, f);
  if (wasChampion) vacateRegionalTitle(save, promotionId, f.divisionId, 'called up');

  const live = hasLiveBooking(save, f);
  if (live && save.events[live.eventId]?.promotionId) {
    const opponentId = live.fighterAId === f.id ? live.fighterBId : live.fighterAId;
    live.status = 'canceled';
    live.cancelReason = `${f.name} was called up by ${PROMOTION_NAME}.`;
    releaseBooking(save, f.id, live.id);
    releaseBooking(save, opponentId, live.id);
    const ev = save.events[live.eventId];
    if (ev && !ev.canceledBoutIds.includes(live.id)) ev.canceledBoutIds.push(live.id);
    for (const c of Object.values(save.camps)) {
      if (c.boutId === live.id && (c.status === 'planned' || c.status === 'running')) c.status = 'abandoned';
    }
  }
  for (const o of Object.values(save.fightOffers)) {
    if (o.status !== 'open' || (o.fighterId !== f.id && o.opponentId !== f.id)) continue;
    if (!save.events[o.eventId]?.promotionId) continue;
    o.status = 'withdrawn';
    resolveMessagesForOffer(save, o.id, `${f.name} has been called up.`);
  }

  f.circuit = null;
  f.ufcRecord = emptyRecord();
  f.ranking = null;
  recordPromotionMove(save, f, null, how === 'signed' ? 'UFC contract signed' : 'scouted from ' + (promotion?.abbreviation ?? 'regional'));
  delete state.points[f.id];
  state.graduates.unshift({ fighterId: f.id, promotionId, date: save.date, wasChampion });
  if (state.graduates.length > 60) state.graduates.length = 60;

  if (how === 'npc') {
    const r = rng ?? new Rng(save.seed ^ save.counters.fighter);
    const contract = generateContract(f, save, r, { isPlayerFighter: false });
    save.contracts[contract.id] = contract;
    f.contractId = contract.id;
    const gyms = Object.values(save.gyms).filter((g) => g.fighterIds.length < g.capacity);
    if (gyms.length > 0) moveFighterToGym(save, f.id, r.weighted(gyms, (g) => g.reputation + 10).id);
    pushNews(save, {
      date: save.date,
      headline: `${f.name} signs with ${PROMOTION_NAME}`,
      body: `${f.name}, ${f.record.wins}-${f.record.losses}${wasChampion && promotion ? ` and the ${promotion.abbreviation} champion` : ''}, has been called up from ${promotion?.name ?? 'the regional circuit'}.`,
      tags: ['roster', 'regional', f.divisionId],
      fighterIds: [f.id],
      importance: 2,
    });
    return;
  }

  // The player moves up while all other featured promotions remain active in the world.
  state.playerPromotionId = null;
  state.callUp.calledUpOn = save.date;
  if (!save.player.achievements.some((a) => a.key === 'called-up')) {
    save.player.achievements.push({ key: 'called-up', label: `Called up to ${PROMOTION_NAME}`, date: save.date });
  }
  pushNews(save, {
    date: save.date,
    headline: `${f.name} is called up to ${PROMOTION_NAME}`,
    body: `${f.name} leaves ${promotion?.name ?? 'the regional circuit'} at ${f.record.wins}-${f.record.losses}${wasChampion ? ' as champion' : ''} and joins the ${DIVISION_BY_ID[f.divisionId].name} roster.`,
    tags: ['roster', 'regional', 'career'],
    fighterIds: [f.id],
    importance: 4,
  });
  // The debut is made now rather than left to the card seeding. The seeding holds a debut to an
  // unranked newcomer near the player's level, which is right, but the division rarely had one free,
  // and a called up fighter waited sixteen months for the debut this message promises.
  const debut = offerPlayerDebut(save, f);
  const debutOpponent = debut ? save.fighters[debut.opponentId] : null;
  const debutEvent = debut ? save.events[debut.eventId] : null;
  addInboxMessage(save, {
    sender: 'manager',
    senderName: 'Your manager',
    subject: `Welcome to ${PROMOTION_NAME}`,
    body:
      debutOpponent && debutEvent
        ? `The contract is signed. ${f.name} is on the ${DIVISION_BY_ID[f.divisionId].name} roster, unranked, and the matchmakers have already offered a debut against another newcomer, ${debutOpponent.name}, at ${debutEvent.name}.`
        : `The contract is signed. ${f.name} is on the ${DIVISION_BY_ID[f.divisionId].name} roster, unranked, and the matchmakers will look for a debut against another newcomer.`,
    category: 'career',
    requiresAction: false,
    choices: [{ key: 'ack', label: 'Acknowledge' }],
    linkedFighterId: f.id,
  });
}

function tryoutOpponent(save: SaveGame, rng: Rng, me: Fighter): Fighter {
  const pool = Object.values(REGIONAL_PROMOTION_BY_ID).filter((p) => p.id !== me.circuit);
  const from = rng.pick(pool);
  // Centred on the player: a tryout is a fair test of whether they belong, not a fight against
  // someone a little better on average with a padded record.
  const opp = generateRegionalFighter(save, rng, from, me.divisionId, { ovr: clamp(ovrDisplayed(me.ratings) + rng.normal(0, 2.5), 45, 75), age: rng.int(21, 29) });
  opp.circuit = PROVING_GROUND_ID;
  opp.originPromotionId = from.id;
  opp.record.losses = Math.min(opp.record.losses, 2);
  opp.record.wins = Math.max(opp.record.wins, 5);
  opp.methods = methodsFor(rng, opp.record.wins, opp.record.losses);
  opp.winStreak = Math.min(opp.record.wins, rng.int(2, 5));
  delete save.regional!.points[opp.id];
  return opp;
}

/** Invites the player to a Proving Ground tryout against a fighter from another circuit. */
export function inviteToTryout(save: SaveGame, rng: Rng, me: Fighter): boolean {
  const state = regionalStateOf(save);
  const pg = provingGround();
  const date = saturdayOnOrAfter(addDays(save.date, rng.int(30, 44)));
  const count = (save.counters.provingGround = (save.counters.provingGround ?? 0) + 1);
  const event = createRegionalEvent(save, rng, pg, date, `${pg.name}, Week ${count}`);
  const opp = tryoutOpponent(save, rng, me);
  const offer = createFightOffer(save, me, opp, event, rng, {
    // A tryout is a three round audition, not a headliner. As a main event it was titled as one,
    // got five rounds for the asking and drew the headliner questions at the press conference.
    // A Proving Ground card is never ordered by the main card pass, so nothing needs the slot.
    isMainEvent: false,
    isTitleFight: false,
    isInterimTitleFight: false,
    scheduledRounds: 3,
    reason: `A tryout in front of the ${PROMOTION_ABBREVIATION} matchmakers. A finish all but guarantees a contract, a clear decision win usually earns one, and a loss sends you back to the circuit`,
    isReplacementSlot: false,
    bookingKind: 'tryout',
    senderName: `${PROMOTION_ABBREVIATION} talent relations`,
  });
  if (!offer) {
    event.status = 'canceled';
    return false;
  }
  state.callUp.tryoutInvitedOn = save.date;
  return true;
}

function applyTryoutResult(save: SaveGame, bout: Bout, result: FightResult, rng: Rng): string[] {
  const state = regionalStateOf(save);
  const notes: string[] = [];
  for (const id of [bout.fighterAId, bout.fighterBId]) {
    const f = save.fighters[id];
    if (!f) continue;
    const won = result.winnerId === id;
    if (isPlayerFighter(save, id)) {
      const finish = isFinish(result.method);
      const clear = result.method === 'decision-unanimous';
      const quality = Math.round(result.fightQuality ?? 55);
      const ovr = ovrDisplayed(f.ratings);
      const signed =
        won &&
        ((finish && quality >= 64) ||
          (clear && quality >= 74 && ovr >= 62));
      if (signed) {
        offerCallUp(save, f, rng, finish ? 'The convincing finish at the Proving Ground earned the matchmakers\' trust.' : 'A dominant, action-packed decision at the Proving Ground earned the call-up.');
        notes.push(`${f.name} earns a contract at the Proving Ground.`);
      } else {
        if (!won) state.callUp.tryoutsLost++;
        addInboxMessage(save, {
          sender: 'manager',
          senderName: `${PROMOTION_ABBREVIATION} talent relations`,
          subject: won ? 'Not this time, despite the win' : 'The tryout did not go our way',
          body: won
            ? `${f.name} won, but not convincingly enough for a contract. Back to the circuit; another strong run will bring them back.`
            : `${f.name} lost at the Proving Ground. Back to the circuit. The door is not closed, but the next look will take longer.`,
          category: 'career',
          requiresAction: false,
          choices: [{ key: 'ack', label: 'Acknowledge' }],
          linkedFighterId: f.id,
          recipientFighterId: f.id,
        });
      }
    } else if (won && f.circuit === PROVING_GROUND_ID) {
      // Credited to the circuit they came from. Every winner used to be filed under Crown Arena;
      // a tryout opponent from an older save has no origin and keeps that.
      f.circuit = f.originPromotionId ?? (REGIONAL_PROMOTION_BY_ID['rp-crown-arena'] ? 'rp-crown-arena' : f.circuit);
      graduateToMainRoster(save, f, 'npc', rng);
    } else if (f.circuit === PROVING_GROUND_ID) {
      // The losing tryout fighter goes home and leaves the story.
      f.activityStatus = 'retired';
      f.retired = true;
      f.retirementDate = save.date;
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// The weekly pass
// ---------------------------------------------------------------------------

/**
 * Everything the circuit does in a week: turning professional, renewing the regional deal,
 * the calendar and the cards, standings decay, the call up review, and roster turnover.
 * Runs only for a save that has a regional block, so no other save's random sequence moves.
 */
export function runRegionalWeek(save: SaveGame, rng: Rng, headlines: string[]): void {
  const state = save.regional;
  if (!state) return;
  const regionalPlayers = getPlayerFighterIds(save)
    .map((id) => save.fighters[id])
    .filter((f): f is Fighter => Boolean(f && !f.retired && f.circuit));
  // Keep all featured promotions running continuously even when the player is in the UFC or Coach mode.
  if (regionalPlayers.length === 0) state.playerPromotionId = null;

  for (const me of regionalPlayers) {
    // Fighters inside the TUF House or under a temporary TUF/DWCS deal cannot compete or sign elsewhere.
    const inActiveTuf = Boolean(
      save.pathways?.activeTuf?.status === 'active' &&
        save.pathways.activeTuf.participants.some((p) => p.fighterId === me.id)
    );
    const activeDeal = me.contractId ? save.contracts[me.contractId] : null;
    if (inActiveTuf || (activeDeal?.status === 'active' && (activeDeal.contractKind === 'tuf' || activeDeal.contractKind === 'dwcs'))) {
      continue;
    }
    const myPromotion = me.circuit ? promotionConfig(me.circuit) : null;
    if (!myPromotion) continue;
    // Turning professional.
    if (isAmateurFighter(me) && state.turnsProOn && save.date >= state.turnsProOn && !hasLiveBooking(save, me)) {
      me.circuit = myPromotion.id;
      state.turnsProOn = null;
      me.winStreak = 0;
      me.lossStreak = 0;
      signRegionalDeal(save, me, myPromotion, false);
      state.points[me.id] = clamp((me.amateurRecord?.wins ?? 0) * 1.5, 0, 15);
      const am = me.amateurRecord ?? emptyRecord();
      headlines.push(`${me.name} turns professional.`);
      addInboxMessage(save, {
        sender: 'manager',
        senderName: myPromotion.name,
        subject: 'Turning professional',
        body: `${me.name} is eighteen and turns professional with ${myPromotion.name}, leaving the amateurs at ${am.wins}-${am.losses}. From here every bout is paid, counts on the professional record, and is watched by ${PROMOTION_NAME}.`,
        category: 'career',
        requiresAction: false,
        choices: [{ key: 'ack', label: 'Acknowledge' }],
        linkedFighterId: me.id,
        recipientFighterId: me.id,
      });
    }
    // Contract expiry opens free agency: renewal plus eligible offers from other promotions.
    // Never silently renew a player fighter's pro contract.
    const contract = me.contractId ? save.contracts[me.contractId] : null;
    const contractExpired = !contract || contract.status !== 'active' || contract.fightsRemaining <= 0;
    if (contractExpired) {
      if (isAmateurFighter(me)) {
        signRegionalDeal(save, me, myPromotion, true);
      } else {
        const hasOpenContractOffer = Object.values(save.contractOffers).some((o) => o.fighterId === me.id && o.status === 'open');
        if (!hasOpenContractOffer) {
          const opened = openFreeAgencyOffers(save, me, myPromotion, rng);
          if (opened.length > 0) {
            headlines.push(`${me.name}'s contract expired. ${opened.length} promotion offer(s) are now open.`);
          }
        }
      }
    }
    // The circuit follows the player to a new division.
    const circuit = state.circuits[myPromotion.id];
    if (circuit && !circuit.divisions.includes(me.divisionId)) {
      for (const d of circuit.divisions) {
        if (state.champions[championKey(myPromotion.id, d)] === me.id) vacateRegionalTitle(save, myPromotion.id, d, 'vacated');
      }
      circuit.divisions.push(me.divisionId);
    }
    if (circuit) ensureRegionalRoster(save, rng, myPromotion.id, me.divisionId);

    // Call up review for each regional player fighter independently.
    const readiness = callUpReadiness(save, me);
    if (me.id === save.player.fighterId) {
      state.callUp.readiness = readiness.score;
      const month = save.date.slice(0, 7);
      const lastEntry = state.callUp.history[state.callUp.history.length - 1];
      if (!lastEntry || lastEntry.date.slice(0, 7) !== month) {
        state.callUp.history.push({ date: save.date, readiness: readiness.score });
        if (state.callUp.history.length > 120) state.callUp.history.shift();
      }
    }
    const busy = Boolean(hasLiveBooking(save, me)) || hasOpenOffer(save, me.id);
    const openCallUp = Object.values(save.contractOffers).some((o) => o.fighterId === me.id && o.callUp && o.status === 'open');
    const lockedInContract = !isAmateurFighter(me) && hasActiveContract(save, me);
    if (readiness.blockers.length === 0 && !busy && !openCallUp && !lockedInContract) {
      const sinceOffer = state.callUp.offeredOn ? daysBetween(state.callUp.offeredOn, save.date) : 9999;
      const sinceTryout = state.callUp.tryoutInvitedOn ? daysBetween(state.callUp.tryoutInvitedOn, save.date) : 9999;
      if (readiness.score >= CALL_UP_THRESHOLD && sinceOffer >= CALL_UP_REOFFER_DAYS) {
        offerCallUp(save, me, rng, `The record, the ${myPromotion.abbreviation} standing and the ability all say ${me.name} is ready.`);
        headlines.push(`${PROMOTION_ABBREVIATION} has made a contract offer to ${me.name}.`);
      } else if (readiness.score >= TRYOUT_THRESHOLD && sinceTryout >= TRYOUT_COOLDOWN_DAYS && state.callUp.tryoutsLost < 3) {
        if (inviteToTryout(save, rng, me)) headlines.push(`An invitation to the Proving Ground has arrived for ${me.name}.`);
      }
    }
  }

  scheduleRegionalCards(save, rng);
  // Cards are booked in date order. When two are in the window on the same day, an ordinary offer
  // on the later card must not go out first and leave the player holding an offer that keeps them
  // off the earlier card's title fight.
  const regionalCards = Object.values(save.events)
    .filter((e) => e.promotionId && e.status === 'announced')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const event of regionalCards) {
    const daysOut = daysBetween(save.date, event.date);
    if (daysOut < 14 || daysOut > 49) continue;
    bookRegionalCard(save, rng, event);
  }

  for (const id of Object.keys(state.points)) state.points[id] *= 0.994;

  // Monthly: roster turnover and the champion's inactivity.
  const month = save.date.slice(0, 7);
  if (state.lastMonthly !== month) {
    state.lastMonthly = month;
    // One off amateur opponents and tryout opponents exist for a single bout. Once it is behind
    // them, or the offer was never taken, they leave the world rather than being processed weekly.
    for (const f of Object.values(save.fighters)) {
      if (f.retired || isPlayerFighter(save, f.id) || !f.circuit) continue;
      if (!f.circuit.endsWith(AMATEUR) && f.circuit !== PROVING_GROUND_ID && f.activityStatus === 'active') continue;
      if (hasLiveBooking(save, f) || hasOpenOffer(save, f.id)) continue;
      f.retired = true;
      f.retirementDate = save.date;
      f.activityStatus = 'retired';
    }
    let directCallUps = 0;
    const directCandidates: { fighter: Fighter; promotionId: string; divisionId: DivisionId; priority: number }[] = [];
    for (const [promotionId, circuit] of Object.entries(state.circuits)) {
      const promotion = promotionConfig(promotionId);
      if (!promotion) continue;
      for (const divisionId of circuit.divisions) {
        const key = championKey(promotionId, divisionId);
        const champ = state.champions[key] ? save.fighters[state.champions[key]!] : null;
        if (champ && champ.lastFightDate && daysBetween(champ.lastFightDate, save.date) > 300 && !hasLiveBooking(save, champ)) {
          vacateRegionalTitle(save, promotionId, divisionId, 'stripped');
        }
        for (const f of circuitRoster(save, promotionId, divisionId)) {
          if (isPlayerFighter(save, f.id) || hasLiveBooking(save, f) || hasOpenOffer(save, f.id)) continue;
          const age = ageOn(f.birthDate, save.date) ?? 28;
          const readiResult = callUpReadiness(save, f);
          const aiResume = computeResumeQuality(save, f);
          const ovr = ovrDisplayed(f.ratings);
          const champFastTrack = aiResume.orgLevel === 3 && aiResume.isChampion && ovr >= 73 && f.winStreak >= 3;
          const eligibleDirect =
            (readiResult.blockers.length === 0 && readiResult.score >= AI_DIRECT_CALL_UP_THRESHOLD) ||
            champFastTrack ||
            (aiResume.exceptionalProspect && ovr >= 71);
          if (eligibleDirect) {
            const priority = readiResult.score + (champFastTrack ? 12 : 0) + (aiResume.exceptionalProspect ? 8 : 0) + rng.range(0, 6);
            directCandidates.push({ fighter: f, promotionId, divisionId, priority });
            continue;
          }
          const quits = (age >= 33 && f.lossStreak >= 2 && rng.chance(0.25)) || f.longevity < 25 || age >= 38;
          if (quits) {
            if (state.champions[key] === f.id) vacateRegionalTitle(save, promotionId, divisionId, 'vacated');
            f.retired = true;
            f.retirementDate = save.date;
            f.activityStatus = 'retired';
          }
        }
      }
    }

    // Active AI promotion scouting across ALL featured organizations.
    directCandidates.sort((a, b) => b.priority - a.priority);
    for (const c of directCandidates) {
      if (directCallUps >= 3) break;
      const majorOrg =
        c.promotionId === PFL_PROMOTION_ID ||
        c.promotionId === ONE_PROMOTION_ID ||
        c.promotionId === RIZIN_PROMOTION_ID;
      const promoteRoll = majorOrg ? 0.55 : isRegionalChampion(save, c.fighter) ? 0.48 : 0.32;
      if (!rng.chance(promoteRoll)) continue;
      graduateToMainRoster(save, c.fighter, 'npc', rng);
      headlines.push(`${c.fighter.name} signed by ${PROMOTION_ABBREVIATION} from ${promotionConfig(c.promotionId)?.abbreviation ?? 'the regional circuit'}.`);
      directCallUps++;
    }

    // Monthly global org transfers keep the whole MMA ecosystem alive.
    // The monthly 6-8 bout DWCS card is simulated via the real fight engine in tick.ts.
    runGlobalTransfersPass(save, rng, headlines);

    // Ensure every active promotion division stays replenished after call-ups, transfers, and retirements.
    for (const [promotionId, circuit] of Object.entries(state.circuits)) {
      for (const divisionId of circuit.divisions) {
        ensureRegionalRoster(save, rng, promotionId, divisionId);
      }
    }
  }
}

/**
 * Cleanly moves an AI or player fighter from one regional/featured promotion to another,
 * vacating any old title, canceling pending bookings, preventing dual-org membership,
 * preserving full bout history, and appending promotionHistory.
 */
export function transferFighterBetweenPromotions(
  save: SaveGame,
  fighter: Fighter,
  target: RegionalPromotionConfig,
  reason: string,
  rng?: Rng
): boolean {
  const state = regionalStateOf(save);
  const oldPromoId = fighter.circuit?.replace(AMATEUR, '') ?? null;
  if (oldPromoId === target.id) return false;
  if (oldPromoId) {
    if (isRegionalChampion(save, fighter)) vacateRegionalTitle(save, oldPromoId, fighter.divisionId, 'vacated');
    const live = hasLiveBooking(save, fighter);
    if (live && save.events[live.eventId]?.promotionId === oldPromoId) {
      const oppId = live.fighterAId === fighter.id ? live.fighterBId : live.fighterAId;
      live.status = 'canceled';
      live.cancelReason = `${fighter.name} signed with ${target.name}.`;
      releaseBooking(save, fighter.id, live.id);
      releaseBooking(save, oppId, live.id);
      const ev = save.events[live.eventId];
      if (ev && !ev.canceledBoutIds.includes(live.id)) ev.canceledBoutIds.push(live.id);
    }
    for (const o of Object.values(save.fightOffers)) {
      if (o.status !== 'open' || (o.fighterId !== fighter.id && o.opponentId !== fighter.id)) continue;
      if (save.events[o.eventId]?.promotionId === oldPromoId) {
        o.status = 'withdrawn';
        resolveMessagesForOffer(save, o.id, `${fighter.name} signed with ${target.name}.`);
      }
    }
  }
  fighter.circuit = target.id;
  fighter.ranking = null;
  fighter.isChampion = false;
  fighter.isInterimChampion = false;
  if (!state.circuits[target.id]) {
    state.circuits[target.id] = { divisions: [fighter.divisionId], eventNumber: rng ? rng.int(10, 40) : 10 };
    ensureRegionalRoster(save, rng ?? new Rng(save.seed ^ save.counters.fighter), target.id, fighter.divisionId);
  } else if (!state.circuits[target.id].divisions.includes(fighter.divisionId)) {
    state.circuits[target.id].divisions.push(fighter.divisionId);
    ensureRegionalRoster(save, rng ?? new Rng(save.seed ^ save.counters.fighter), target.id, fighter.divisionId);
  }
  state.points[fighter.id] = clamp((state.points[fighter.id] ?? 18) * 0.7 + (ovrDisplayed(fighter.ratings) - 55) * 0.5, 5, 55);
  signRegionalDeal(save, fighter, target, false);
  recordPromotionMove(save, fighter, target.id, reason);
  if (isPlayerFighter(save, fighter.id)) state.playerPromotionId = target.id;
  return true;
}

/** Bidirectional monthly AI transfers between all featured promotions (Ice Cage, CW, LFA, KSW, CFFC, Ares, UAEW, PFL). */
function runGlobalTransfersPass(save: SaveGame, rng: Rng, headlines: string[]): number {
  const state = save.regional;
  if (!state) return 0;
  const promos = FEATURED_PROMOTION_IDS.map((id) => promotionConfig(id)).filter((p): p is RegionalPromotionConfig => Boolean(p));
  if (promos.length < 2) return 0;

  const pool: Fighter[] = [];
  for (const [promotionId, circuit] of Object.entries(state.circuits)) {
    for (const divisionId of circuit.divisions) {
      for (const f of circuitRoster(save, promotionId, divisionId)) {
        if (isPlayerFighter(save, f.id) || hasLiveBooking(save, f) || hasOpenOffer(save, f.id)) continue;
        if (state.champions[championKey(promotionId, divisionId)] === f.id) continue;
        pool.push(f);
      }
    }
  }

  let moves = 0;
  const candidates = rng.shuffle(pool);
  for (const f of candidates) {
    if (moves >= 5) break;
    const cur = promotionConfig(f.circuit);
    if (!cur) continue;
    const ovr = ovrDisplayed(f.ratings);
    const total = f.record.wins + f.record.losses;
    if (total < 3) continue;

    let targetPool: RegionalPromotionConfig[] = [];
    let reason = 'free agency signing';
    const isMajorOrgId = (id: string | null | undefined) =>
      id === PFL_PROMOTION_ID || id === ONE_PROMOTION_ID || id === RIZIN_PROMOTION_ID;
    // Moving up: rising fighters in smaller orgs step up to bigger stages.
    if (cur.level < 3 && ((f.winStreak >= 2 && ovr >= (cur.level === 1 ? 54 : 60)) || (f.record.wins >= 6 && f.pot >= 74))) {
      targetPool = promos.filter((p) => p.id !== cur.id && p.level > cur.level && (!isMajorOrgId(p.id) || ovr >= 64));
      reason = `signed up from ${cur.abbreviation}`;
    } else if (cur.level === 3 && f.lossStreak >= 2 && ovr <= 69) {
      // Moving down: struggling fighters drop to rebuild momentum in smaller orgs.
      targetPool = promos.filter((p) => p.id !== cur.id && p.level < cur.level);
      reason = `moved to rebuild from ${cur.abbreviation}`;
    } else if (rng.chance(0.08)) {
      // Lateral move between peer organizations.
      targetPool = promos.filter((p) => p.id !== cur.id && p.level === cur.level && (!isMajorOrgId(p.id) || ovr >= 66));
      reason = `free agency move from ${cur.abbreviation}`;
    }
    if (targetPool.length === 0) continue;
    const activeTargetPool = targetPool.filter((p) => state.circuits[p.id]?.divisions.includes(f.divisionId));
    if (activeTargetPool.length === 0) continue;
    const dest = rng.pick(activeTargetPool);
    if (!rng.chance(cur.level < dest.level ? 0.25 : 0.16)) continue;

    if (transferFighterBetweenPromotions(save, f, dest, reason, rng)) {
      if (isMajorOrgId(dest.id) || isMajorOrgId(cur.id) || dest.level === 3) {
        pushNews(save, {
          date: save.date,
          headline: `${f.name} moves from ${cur.abbreviation} to ${dest.name}`,
          body: `${f.name} (${f.record.wins}-${f.record.losses}) has signed with ${dest.name} (${reason}).`,
          tags: ['regional', 'roster', f.divisionId],
          fighterIds: [f.id],
          importance: 1,
        });
      }
      headlines.push(`${f.name} transferred from ${cur.abbreviation} to ${dest.abbreviation}.`);
      moves++;
    }
  }
  return moves;
}

/**
 * Opens free agency offers once a fighter's regional contract has expired:
 * renewal from the current promotion, competing offers from eligible featured promotions,
 * and a UFC call-up offer when the fighter meets the readiness threshold.
 */
export function openFreeAgencyOffers(
  save: SaveGame,
  f: Fighter,
  currentPromotion: RegionalPromotionConfig,
  rng: Rng
): ContractOffer[] {
  const offers: ContractOffer[] = [];
  const renewal = createPromotionContractOffer(f, save, rng, currentPromotion, true);
  save.contractOffers[renewal.id] = renewal;
  offers.push(renewal);

  const readiness = callUpReadiness(save, f);
  const resume = computeResumeQuality(save, f);
  const score =
    resume.qualityWins * 4.5 +
    f.winStreak * 6 +
    (isRegionalChampion(save, f) ? 16 : 0) +
    (f.fame?.drawingPower ?? f.popularity) * 0.25 +
    Math.max(0, f.pot - 62) * 0.45;

  const candidates = FEATURED_PROMOTION_IDS.map((id) => REGIONAL_PROMOTION_BY_ID[id])
    .filter((p): p is RegionalPromotionConfig => Boolean(p && p.id !== currentPromotion.id))
    .filter((p) => {
      if (p.level <= currentPromotion.level) return rng.chance(0.35);
      if (p.level === 2) return score >= 28 || (f.record.wins >= 4 && f.winStreak >= 2);
      return score >= 46 || (isRegionalChampion(save, f) && currentPromotion.level >= 2) || (f.record.wins >= 7 && f.winStreak >= 3);
    });

  for (const promo of rng.shuffle(candidates).slice(0, 2)) {
    const offer = createPromotionContractOffer(f, save, rng, promo, false);
    save.contractOffers[offer.id] = offer;
    offers.push(offer);
  }

  if (
    readiness.blockers.length === 0 &&
    readiness.score >= CALL_UP_THRESHOLD &&
    (currentPromotion.level >= 2 || resume.exceptionalProspect)
  ) {
    offers.push(offerCallUp(save, f, rng, `With the ${currentPromotion.abbreviation} contract expired, ${PROMOTION_NAME} wants to sign ${f.name}.`));
  }

  const promoNames = offers.map((o) => o.promotionName ?? PROMOTION_NAME).join(', ');
  addInboxMessage(save, {
    sender: 'contract-rep',
    senderName: 'Your manager',
    subject: `Free agency: ${offers.length} contract offer${offers.length === 1 ? '' : 's'} received`,
    body: `Your contract with ${currentPromotion.name} has expired. Official offers are now on the table from: ${promoNames}. Review and negotiate in the Contract screen before the deadlines pass.`,
    category: 'contract',
    requiresAction: true,
    deadline: offers[0].deadline,
    choices: [{ key: 'open-negotiation', label: 'Open negotiation' }],
    linkedFighterId: f.id,
    recipientFighterId: f.id,
    linkedOfferId: offers[0].id,
  });

  return offers;
}

/** Signs an offer from another regional/featured promotion, cleanly vacating any old title and moving circuits. */
export function signPromotionOffer(save: SaveGame, f: Fighter, offer: ContractOffer, round: NegotiationRound | null): Contract {
  if (!offer.promotionId || offer.callUp) return signCallUpOffer(save, f, offer, round);
  const state = regionalStateOf(save);
  const target = promotionConfig(offer.promotionId);
  const oldPromoId = f.circuit?.replace(AMATEUR, '') ?? null;
  if (target && oldPromoId && oldPromoId !== target.id) {
    if (isRegionalChampion(save, f)) vacateRegionalTitle(save, oldPromoId, f.divisionId, 'vacated');
    const live = hasLiveBooking(save, f);
    if (live && save.events[live.eventId]?.promotionId === oldPromoId) {
      const oppId = live.fighterAId === f.id ? live.fighterBId : live.fighterAId;
      live.status = 'canceled';
      live.cancelReason = `${f.name} signed with ${target.name}.`;
      releaseBooking(save, f.id, live.id);
      releaseBooking(save, oppId, live.id);
      const ev = save.events[live.eventId];
      if (ev && !ev.canceledBoutIds.includes(live.id)) ev.canceledBoutIds.push(live.id);
    }
    f.circuit = target.id;
    state.playerPromotionId = target.id;
    if (!state.circuits[target.id]) {
      state.circuits[target.id] = { divisions: [f.divisionId], eventNumber: 1 };
    } else if (!state.circuits[target.id].divisions.includes(f.divisionId)) {
      state.circuits[target.id].divisions.push(f.divisionId);
    }
    state.points[f.id] = clamp((state.points[f.id] ?? 0) * 0.65, 5, 45);
    recordPromotionMove(save, f, target.id, `signed from ${promotionConfig(oldPromoId)?.abbreviation ?? 'free agency'}`);
    pushNews(save, {
      date: save.date,
      headline: `${f.name} signs with ${target.name}`,
      body: `${f.name} has moved from ${promotionConfig(oldPromoId)?.name ?? 'the previous promotion'} to ${target.name}.`,
      tags: ['regional', 'roster'],
      fighterIds: [f.id],
      importance: 3,
    });
  }
  const contract = signContractOffer(save, f, offer, round);
  // Close competing open offers once signed.
  for (const o of Object.values(save.contractOffers)) {
    if (o.fighterId === f.id && o.id !== offer.id && o.status === 'open') o.status = 'withdrawn';
  }
  return contract;
}

/**
 * Generates a fresh annual class of young prospects (mostly ages 18 to 23),
 * placing the majority into smaller featured promotions (ICE CAGE, CFFC, Ares FC,
 * Cage Warriors, LFA, KSW, UAE Warriors) with rare generational superstars.
 */
export function runAnnualProspectIntake(save: SaveGame, rng: Rng, headlines: string[]): number {
  const count = rng.int(10, 14);
  const featured = FEATURED_PROMOTION_IDS.map((id) => REGIONAL_PROMOTION_BY_ID[id]).filter(
    (p): p is RegionalPromotionConfig => Boolean(p)
  );
  if (featured.length === 0) return 0;

  let created = 0;
  let superstars = 0;
  const playerDiv = save.player.fighterId ? save.fighters[save.player.fighterId]?.divisionId ?? null : null;

  for (let i = 0; i < count; i++) {
    // Most enter smaller promotions; slightly weight ICE CAGE & level 1-2 organizations.
    const promo = rng.weighted(featured, (p) => (p.level === 1 ? 3 : p.level === 2 ? 2.2 : 1.5));
    const divId = playerDiv && rng.chance(0.45) ? playerDiv : rng.pick(DIVISIONS).id;
    const isYoung = rng.chance(0.85);
    const age = isYoung ? rng.int(18, 23) : rng.int(24, 25);
    const isSuperstar = rng.chance(0.045);
    const baseLevel = REGIONAL_LEVELS[promo.level];
    const targetOvr = isSuperstar
      ? clamp(baseLevel.rosterOvr + rng.normal(7, 2.5), 52, 69)
      : clamp(baseLevel.rosterOvr + rng.normal(-2, 4.5), 40, 62);

    const prospect = generateRegionalFighter(save, rng, promo, divId, { age, ovr: targetOvr });
    if (isSuperstar) {
      prospect.development.hiddenCeiling = clamp(rng.normal(92, 3), 87, 98);
      prospect.development.growthRate = clamp(rng.normal(1.32, 0.12), 1.15, 1.6);
      prospect.development.coachability = clamp(rng.normal(1.22, 0.1), 1.05, 1.4);
      updatePot(save, prospect);
      superstars++;
      pushNews(save, {
        date: save.date,
        headline: `Generational prospect ${prospect.name} debuts in ${promo.name}`,
        body: `Scouts are already tracking ${age}-year-old ${prospect.name} (${prospect.country}), entering ${promo.name} in the ${DIVISION_BY_ID[divId].name} division.`,
        tags: ['regional', 'roster', divId],
        fighterIds: [prospect.id],
        importance: 3,
      });
    }
    created++;
  }

  // Keep inactive background regional pools compact without touching active divisions.
  if (save.regional) {
    for (const promo of featured) {
      for (const d of DIVISIONS) {
        if (save.regional.circuits[promo.id]?.divisions.includes(d.id)) continue;
        const pool = circuitRoster(save, promo.id, d.id);
        if (pool.length <= 8) continue;
        const excess = pool
          .filter((f) => !isPlayerFighter(save, f.id) && !hasLiveBooking(save, f))
          .sort((a, b) => a.pot - b.pot || (ageOn(b.birthDate, save.date) ?? 25) - (ageOn(a.birthDate, save.date) ?? 25));
        for (const f of excess.slice(0, pool.length - 8)) {
          f.retired = true;
          f.activityStatus = 'retired';
          f.retirementDate = save.date;
        }
      }
    }
  }

  if (created > 0) {
    headlines.push(`${created} new young prospects entered the global circuit${superstars > 0 ? ` (${superstars} standout talent${superstars === 1 ? '' : 's'})` : ''}.`);
  }
  return created;
}
