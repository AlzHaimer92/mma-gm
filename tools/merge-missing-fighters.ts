/**
 * Builds data/missing-ufc-fighters.json and merges verified missing active UFC
 * fighters into public/data/snapshot-2026-10-01.json without altering any existing
 * fighters or introducing duplicates.
 *
 * Run with: npx vite-node tools/merge-missing-fighters.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDS, inferBuild } from '../src/core/config/builds';
import { DIVISIONS, DIVISION_BY_ID, divisionFromLabel, type DivisionId } from '../src/core/config/divisions';
import { deriveRatings, deriveTendencies, RATING_PIPELINE_VERSION, type SourcedAthleteStats } from '../src/core/data/ratings-pipeline';
import { normalizeName } from '../src/core/data/provider';
import type { SnapshotFile } from '../src/core/data/snapshot';
import { clamp, Rng } from '../src/core/rng';
import type { IsoDate, Provenance, Stance } from '../src/core/types/common';
import { ovrDisplayed, RATING_KEYS, type Fighter, type Tendencies } from '../src/core/types/fighter';
import type { Gym, GymStaff } from '../src/core/types/world';
import { deriveStyleLabels, makeDevelopmentProfile, makeTendencies } from '../src/core/world/generator';
import { generateActivityProfile, generateFame, generatePersonality, generateSocial } from '../src/core/world/identity';
import { NAME_BANKS } from '../src/core/data/names';
import { estimatePot } from '../src/core/world/development';
import { longevityFromWear } from '../src/core/world/health';
import { canonicalCountry, cleanNickname, COUNTRY_ISO, parseGymLocation } from '../src/core/data/real-fighter';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SNAPSHOT_FILE = join(ROOT, 'public', 'data', 'snapshot-2026-10-01.json');
const SNAPSHOTS_INDEX = join(ROOT, 'public', 'data', 'snapshots.json');
const MISSING_DATASET_OUT = join(ROOT, 'data', 'missing-ufc-fighters.json');

const VERIFIED_DATE = '2026-12-17';
const VERIFIED_AT = '2026-12-17T09:50:00.000Z';

const ACTIVE_NEW_SLUGS = new Set([
  'kyle-daukaus',
  'christopher-ewert',
  'quentin-pasley',
  'roque-conceicao',
  'piero-guaylupo',
  'damian-piwowarczyk',
  'trent-miller',
  'roman-puga',
  'ramiro-jimenez',
  'christopher-alvidrez',
  'smilla-sundell',
  'louis-lee-scott',
  'sean-clancy-jr',
  'preston-la-grange',
  'taner-trembley',
  'jorge-masvidal',
  'mike-perry',
  'adam-livingston',
  'akbar-abdullaev',
  'ivan-gnizditskiy',
  'modestino-rodrigues',
  'anvarbek-daniyalbekov',
  'alik-lorenz',
  'shoaib-yousaf',
  'john-mitchell',
  'samuel-sanches',
  'marcos-degli',
  'carlos-calderon',
  'asaf-chopurov',
  'louis-jourdain',
  'nick-galanti',
  'joel-faglier',
  'mackenzie-stiller',
  'jessie-rosas',
]);

const EVENT_DATES: Record<string, IsoDate> = {
  'ufc-freedom-250': '2026-06-14',
  'ufc-fight-night-september-12-2026': '2026-09-12',
  'ufc-fight-night-october-17-2026': '2026-10-17',
  'ufc-333': '2026-10-24',
  'ufc-fight-night-november-07-2026': '2026-11-07',
  'ufc-334': '2026-11-14',
  'ufc-fight-night-november-21-2026': '2026-11-21',
  'ufc-fight-night-december-05-2026': '2026-12-05',
  'ufc-335': '2026-12-12',
  'ufc-fight-night-january-16-2027': '2027-01-16',
  'ufc-fight-night-january-23-2027': '2027-01-23',
  'ufc-336': '2027-01-30',
  'ufc-fight-night-february-06-2027': '2027-02-06',
  'ufc-fight-night-february-13-2027': '2027-02-13',
  'ufc-337': '2027-02-20',
};

interface ScrapedAthlete {
  slug: string;
  name: string | null;
  nickname: string | null;
  divisionLabel: string | null;
  record: { w: number; l: number; d: number } | null;
  status: string | null;
  placeOfBirth: string | null;
  trainsAt: string | null;
  fightingStyle: string | null;
  age: number | null;
  heightIn: number | null;
  weightLb: number | null;
  reachIn: number | null;
  legReachIn: number | null;
  octagonDebut: string | null;
  isTitleHolder: boolean;
  isInterimHolder: boolean;
  heroRankTag: string | null;
  pfpTag: string | null;
  winStreak: number | null;
  lossStreak: number | null;
  winsByKo: number | null;
  winsBySub: number | null;
  firstRoundFinishes: number | null;
  sigStrLandedPerMin: number | null;
  sigStrAbsorbedPerMin: number | null;
  takedownAvgPer15: number | null;
  submissionAvgPer15: number | null;
  sigStrDefensePct: number | null;
  takedownDefensePct: number | null;
  knockdownAvgPer15: number | null;
  avgFightTime: string | null;
  sigStrLanded: number | null;
  sigStrAttempted: number | null;
  takedownsLanded: number | null;
  takedownsAttempted: number | null;
  strikeTarget: Record<string, number> | null;
  strikePosition: Record<string, { value: number; percent: number }> | null;
  winMethod: Record<string, { value: number; percent: number }> | null;
  imageUrl: string | null;
  sourceUrl: string;
  sources: string[];
  lastResultDateText: string | null;
}

function tokenSortName(name: string): string {
  return normalizeName(name)
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

function parseClock(v: string | null): number | null {
  if (!v) return null;
  const m = v.match(/^(\d+):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function parseDebut(v: string | null): IsoDate | null {
  if (!v) return null;
  const m = v.match(/^([A-Za-z]{3})\.?\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mi = months.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
}

function parseCountry(placeOfBirth: string | null): { country: string; code: string; hometown: string | null } {
  if (!placeOfBirth) return { country: 'Unknown', code: 'ZZ', hometown: null };
  const parts = placeOfBirth.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return { country: 'Unknown', code: 'ZZ', hometown: null };
  const country = canonicalCountry(parts[parts.length - 1]);
  const hometown = parts.length > 1 ? parts.slice(0, -1).join(', ') : null;
  const code = COUNTRY_ISO[country];
  if (!code) throw new Error(`Unmapped country "${country}" from "${placeOfBirth}"`);
  return { country, code, hometown };
}

function nonZeroParts<T extends Record<string, number>>(parts: T | null): T | null {
  if (!parts) return null;
  return Object.values(parts).reduce((s, v) => s + v, 0) > 0 ? parts : null;
}

function estimatePromotionalRecord(a: ScrapedAthlete, debut: IsoDate | null, today: IsoDate) {
  const pro = a.record ? a.record.w + a.record.l + a.record.d : 0;
  if (!debut || !a.record || pro === 0) return { wins: 0, losses: 0, draws: 0, noContests: 0 };
  const years = Math.max(0, (Date.parse(today) - Date.parse(debut)) / (365.25 * 86400000));
  const fights = Math.max(1, Math.min(pro, Math.round(1 + years * 2.2)));
  const winShare = a.record.w / pro;
  const wins = Math.round(fights * winShare);
  return { wins, losses: Math.max(0, fights - wins), draws: 0, noContests: 0 };
}

function prov(_field: string, a: ScrapedAthlete, confidence: Provenance['confidence'] = 'high', transformation?: string): Provenance {
  return {
    source: 'ufc.com official athlete profile',
    sourceId: a.slug,
    sourceUrl: a.sourceUrl,
    fetchedAt: VERIFIED_AT,
    verifiedAt: VERIFIED_AT,
    confidence,
    transformation,
    manuallyOverridden: false,
  };
}

const snapshot = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf8')) as SnapshotFile;
const snapshotDate = snapshot.meta.snapshotDate;
const scraped = JSON.parse(readFileSync('/tmp/ufc_new_detailed.json', 'utf8')) as ScrapedAthlete[];
const allCheck = JSON.parse(readFileSync('/tmp/ufc_candidates_check.json', 'utf8')) as Array<{
  slug: string;
  name: string | null;
  status: string | null;
  duplicateOf?: string | null;
  sources: string[];
}>;
const sitemapRecent = JSON.parse(readFileSync('/tmp/sitemap_recent_detailed.json', 'utf8')) as Array<{
  slug: string;
  name: string | null;
  status: string | null;
  divisionLabel: string | null;
  record: { w: number; l: number; d: number } | null;
  age: number | null;
  placeOfBirth: string | null;
  octagonDebut: string | null;
  imageUrl: string | null;
  sourceUrl: string;
}>;

const existingIds = new Set(snapshot.fighters.map((f) => f.id));
const existingSourceSlugs = new Set(snapshot.fighters.map((f) => f.realSourceIds?.['ufc.com']).filter(Boolean) as string[]);
const existingNormNames = new Set(snapshot.fighters.map((f) => normalizeName(f.name)));
const existingTokenNames = new Set(snapshot.fighters.map((f) => tokenSortName(f.name)));

let maxGymNum = snapshot.gyms.reduce((max, g) => {
  const m = g.id.match(/^gym-real-(\d+)$/);
  return m ? Math.max(max, Number(m[1])) : max;
}, 0);
let maxStaffNum = snapshot.staff.reduce((max, s) => {
  const m = s.id.match(/^staff-(\d+)$/);
  return m ? Math.max(max, Number(m[1])) : max;
}, 0);

const rng = new Rng(`missing-roster-merge-${VERIFIED_DATE}`);

function ensureGym(name: string, memberCountryCode: string, memberCountry: string): string {
  const key = normalizeName(name);
  if (snapshot.gymNameToId[key]) return snapshot.gymNameToId[key];
  const id = `gym-real-${++maxGymNum}`;
  snapshot.gymNameToId[key] = id;
  const located = parseGymLocation(name);
  const countryCode = located?.countryCode ?? memberCountryCode;
  const reputation = clamp(Math.round(rng.normal(62, 12)), 20, 95);
  const g: Gym = {
    id,
    name,
    country: located?.country ?? memberCountry,
    countryCode,
    city: located?.city ?? 'Unknown',
    reputation,
    facilities: clamp(Math.round(rng.normal(reputation, 9)), 15, 98),
    capacity: rng.int(14, 46),
    staffIds: [],
    fighterIds: [],
    trainingPartners: {
      striking: clamp(Math.round(rng.normal(reputation, 11)), 15, 98),
      grappling: clamp(Math.round(rng.normal(reputation, 11)), 15, 98),
      wrestling: clamp(Math.round(rng.normal(reputation, 11)), 15, 98),
      submissions: clamp(Math.round(rng.normal(reputation, 11)), 15, 98),
      cardio: clamp(Math.round(rng.normal(reputation, 9)), 15, 98),
      durability: clamp(Math.round(rng.normal(reputation, 9)), 15, 98),
    },
    balance: Math.round(rng.range(40000, 500000)),
    monthlyCosts: Math.round(rng.range(14000, 90000)),
    revenueSharePct: Math.round(rng.range(4, 12)),
    culture: clamp(Math.round(rng.normal(66, 13)), 15, 98),
    safety: clamp(Math.round(rng.normal(64, 14)), 15, 98),
    hardSparringTendency: clamp(Math.round(rng.normal(50, 18)), 5, 95),
    specializations: rng.shuffle([...RATING_KEYS]).slice(0, rng.int(1, 2)),
    championsProduced: 0,
    rankedProduced: 0,
    founded: `${rng.int(1994, 2018)}-01-01`,
    isPlayerControlled: false,
    isReal: true,
    note: 'Gym name is a sourced fact from the official athlete profile. Every other gym attribute on this record is a simulated game value.',
    recentResults: { wins: 0, losses: 0 },
  };
  snapshot.gyms.push(g);

  const roles: GymStaff['role'][] = [
    'head-coach',
    'striking-coach',
    'grappling-coach',
    'wrestling-coach',
    'strength-conditioning',
    'cutman',
  ];
  const bank = NAME_BANKS.find((b) => b.code === countryCode) ?? NAME_BANKS[0];
  for (const role of roles) {
    const develops =
      role === 'striking-coach'
        ? 'striking'
        : role === 'grappling-coach'
          ? 'grappling'
          : role === 'wrestling-coach'
            ? 'wrestling'
            : role === 'strength-conditioning'
              ? 'cardio'
              : null;
    const s: GymStaff = {
      id: `staff-${++maxStaffNum}`,
      name: `${rng.pick(bank.first)} ${rng.pick(bank.last)}`,
      role,
      quality: clamp(Math.round(rng.normal(reputation, 10)), 15, 97),
      develops: develops as GymStaff['develops'],
      salary: Math.round(rng.range(30000, 180000)),
      loyalty: clamp(Math.round(rng.normal(66, 14)), 10, 98),
      hiredOn: `${rng.int(2012, 2025)}-01-01`,
      reputation: clamp(Math.round(rng.normal(reputation, 12)), 10, 98),
    };
    snapshot.staff.push(s);
    g.staffIds.push(s.id);
  }
  return id;
}

const addedDatasetRecords: unknown[] = [];
const addedFighters: Fighter[] = [];

for (const a of scraped) {
  if (!ACTIVE_NEW_SLUGS.has(a.slug)) continue;
  const id = `ufc-${a.slug}`;
  const name = a.name ?? a.slug;
  if (existingIds.has(id) || existingSourceSlugs.has(a.slug) || existingNormNames.has(normalizeName(name)) || existingTokenNames.has(tokenSortName(name))) {
    throw new Error(`Duplicate guard triggered for ${a.slug} (${name})`);
  }

  const divisionId: DivisionId | null = divisionFromLabel(a.divisionLabel);
  if (!divisionId) throw new Error(`Unsupported division for ${a.slug}: ${a.divisionLabel}`);
  const division = DIVISION_BY_ID[divisionId];
  const geo = parseCountry(a.placeOfBirth);
  const avgFightTimeSeconds = parseClock(a.avgFightTime);

  const stats: SourcedAthleteStats = {
    slug: a.slug,
    divisionId,
    rank: null,
    isChampion: false,
    isInterimChampion: false,
    pfpRank: null,
    age: a.age,
    heightIn: a.heightIn,
    reachIn: a.reachIn,
    record: a.record,
    winsByKo: a.winsByKo,
    winsBySub: a.winsBySub,
    winStreak: a.winStreak,
    lossStreak: a.lossStreak,
    sigStrLandedPerMin: a.sigStrLandedPerMin,
    sigStrAbsorbedPerMin: a.sigStrAbsorbedPerMin,
    sigStrDefensePct: a.sigStrDefensePct,
    takedownAvgPer15: a.takedownAvgPer15,
    takedownDefensePct: a.takedownDefensePct,
    submissionAvgPer15: a.submissionAvgPer15,
    knockdownAvgPer15: a.knockdownAvgPer15,
    avgFightTimeSeconds,
    sigStrLanded: a.sigStrLanded,
    sigStrAttempted: a.sigStrAttempted,
    takedownsLanded: a.takedownsLanded,
    takedownsAttempted: a.takedownsAttempted,
    strikeTarget: a.strikeTarget
      ? { headPct: a.strikeTarget.head_percent ?? 0, bodyPct: a.strikeTarget.body_percent ?? 0, legPct: a.strikeTarget.leg_percent ?? 0 }
      : null,
    strikePosition: a.strikePosition
      ? {
          standingPct: a.strikePosition.standing?.percent ?? 0,
          clinchPct: a.strikePosition.clinch?.percent ?? 0,
          groundPct: a.strikePosition.ground?.percent ?? 0,
        }
      : null,
    winMethod: a.winMethod
      ? {
          koPct: a.winMethod['KO/TKO']?.percent ?? 0,
          decPct: a.winMethod['DEC']?.percent ?? 0,
          subPct: a.winMethod['SUB']?.percent ?? 0,
        }
      : null,
  };

  const derived = deriveRatings(stats);
  const build = inferBuild(a.heightIn, a.reachIn, division.priors.heightIn.mean);
  const buildProfile = BUILDS[build];

  const baseTendencies: Tendencies = makeTendencies(rng, derived.ratings);
  const sourcedTendencies = deriveTendencies(stats, derived.ratings);
  const tendencies: Tendencies = { ...baseTendencies };
  for (const [k, v] of Object.entries(sourcedTendencies)) {
    if (typeof v === 'number' && k in tendencies) (tendencies as unknown as Record<string, number>)[k] = v;
  }

  const nameParts = name.split(' ');
  const firstName = nameParts[0];
  const lastName = nameParts.slice(1).join(' ') || nameParts[0];
  const octagonDebut = parseDebut(a.octagonDebut);

  const candidateDates: IsoDate[] = [];
  const lastResultDate = parseDebut(a.lastResultDateText);
  if (lastResultDate) candidateDates.push(lastResultDate);
  for (const s of a.sources) {
    if (s.startsWith('event:')) {
      const evDate = EVENT_DATES[s.slice(6)];
      if (evDate) candidateDates.push(evDate);
    }
  }
  const uniqueDates = [...new Set(candidateDates)].sort();
  const pastDates = uniqueDates.filter((d) => d <= snapshotDate);
  const futureDates = uniqueDates.filter((d) => d > snapshotDate);
  const lastEventDate = pastDates.length > 0 ? pastDates[pastDates.length - 1] : null;
  const nextEventDate = futureDates.length > 0 ? futureDates[futureDates.length - 1] : null;

  const provenance: Record<string, Provenance> = {};
  if (a.name) provenance.name = prov('name', a);
  if (a.nickname) provenance.nickname = prov('nickname', a);
  if (a.placeOfBirth) provenance.country = prov('country', a, 'high', 'parsed from place of birth');
  if (a.heightIn !== null) provenance.heightIn = prov('heightIn', a);
  if (a.reachIn !== null) provenance.reachIn = prov('reachIn', a);
  if (a.legReachIn !== null) provenance.legReachIn = prov('legReachIn', a);
  if (a.weightLb !== null) provenance.walkingWeightLb = prov('walkingWeightLb', a, 'medium', 'official listed weight, not a walk around weight');
  if (a.age !== null) provenance.age = prov('age', a);
  if (a.record) provenance.record = prov('record', a);
  if (a.status) provenance.activityStatus = prov('activityStatus', a);
  if (a.trainsAt) provenance.gym = prov('gym', a);
  if (a.imageUrl) {
    provenance.image = prov(
      'image',
      a,
      'high',
      'Official athlete profile image URL from ufc.com; third-party rights remain with UFC.'
    );
  }
  if (octagonDebut) {
    provenance.octagonDebut = prov('octagonDebut', a);
    provenance.ufcRecord = prov('octagonDebut', a, 'low', 'promotional record estimated from the debut date at about two fights a year, capped by the professional record');
  }
  provenance.ratings = {
    source: 'derived model',
    sourceId: `ratings-pipeline@${RATING_PIPELINE_VERSION}`,
    fetchedAt: VERIFIED_AT,
    verifiedAt: VERIFIED_AT,
    confidence: derived.ovrConfidence === 'very-high' || derived.ovrConfidence === 'high' ? 'medium' : 'low',
    transformation:
      'Division normalized rate statistics with empirical Bayes shrinkage, blended with the official ranking as the opponent quality channel. A game rating, not an official measurement.',
  };

  const gymId = a.trainsAt ? ensureGym(a.trainsAt, geo.code, geo.country) : null;
  const ufcRecord = estimatePromotionalRecord(a, octagonDebut, snapshotDate);
  const koWins = a.winsByKo ?? a.winMethod?.['KO/TKO']?.value ?? 0;
  const subWins = a.winsBySub ?? a.winMethod?.['SUB']?.value ?? 0;
  const decWins = a.winMethod?.['DEC']?.value ?? Math.max(0, (a.record?.w ?? 0) - koWins - subWins);

  const sigStrAccuracyPct = a.sigStrLanded && a.sigStrAttempted ? Math.round((a.sigStrLanded / a.sigStrAttempted) * 100) : null;
  const takedownAccuracyPct =
    a.takedownsAttempted && a.takedownsLanded != null ? Math.round((a.takedownsLanded / a.takedownsAttempted) * 100) : null;

  const fighter: Fighter = {
    id,
    firstName,
    lastName,
    name,
    nickname: cleanNickname(a.nickname),
    country: geo.country,
    countryCode: geo.code,
    hometown: geo.hometown,
    realSourceIds: { 'ufc.com': a.slug },
    isRealPerson: true,
    provenance,
    birthDate: null,
    ageAtSnapshot: a.age,
    heightIn: a.heightIn,
    reachIn: a.reachIn,
    legReachIn: a.legReachIn,
    stance: 'orthodox' as Stance,
    build,
    walkingWeightLb: Math.round(
      division.limitLb + Math.min(division.typicalWalkAroundOverLb + buildProfile.walkAroundOffset * 0.5, (28 / buildProfile.cutDifficulty) * 0.92)
    ),
    divisionId,
    eligibleDivisions: [divisionId],
    ratings: derived.ratings,
    ratingConfidence: derived.confidence,
    pot: 0,
    potConfidence: derived.ovrConfidence,
    longevity: 0,
    wear: { neurological: 0, facial: 0, joint: 0, body: 0, weightCut: 0, recovery: 0 },
    tendencies,
    styleLabels: deriveStyleLabels(tendencies, derived.ratings),
    development: makeDevelopmentProfile(rng, derived.ratings, a.age ?? 29),
    record: a.record
      ? { wins: a.record.w, losses: a.record.l, draws: a.record.d, noContests: 0 }
      : { wins: 0, losses: 0, draws: 0, noContests: 0 },
    ufcRecord,
    methods: {
      koWins,
      subWins,
      decWins,
      koLosses: 0,
      subLosses: 0,
      decLosses: 0,
    },
    boutIds: [],
    winStreak: a.winStreak ?? 0,
    lossStreak: a.lossStreak ?? 0,
    lastFightDate: lastEventDate,
    officialStats: {
      sigStrLandedPerMin: a.sigStrLandedPerMin,
      sigStrAbsorbedPerMin: a.sigStrAbsorbedPerMin,
      sigStrAccuracyPct,
      sigStrDefensePct: a.sigStrDefensePct,
      takedownAvgPer15: a.takedownAvgPer15,
      takedownAccuracyPct,
      takedownDefensePct: a.takedownDefensePct,
      submissionAvgPer15: a.submissionAvgPer15,
      knockdownAvgPer15: a.knockdownAvgPer15,
      avgFightTime: a.avgFightTime && !/^0+:00$/.test(a.avgFightTime) ? a.avgFightTime : null,
      firstRoundFinishes: a.firstRoundFinishes ?? null,
      strikeTarget: nonZeroParts(
        a.strikeTarget ? { head: a.strikeTarget.head_percent ?? 0, body: a.strikeTarget.body_percent ?? 0, leg: a.strikeTarget.leg_percent ?? 0 } : null
      ),
      strikePosition: nonZeroParts(
        a.strikePosition
          ? { standing: a.strikePosition.standing?.percent ?? 0, clinch: a.strikePosition.clinch?.percent ?? 0, ground: a.strikePosition.ground?.percent ?? 0 }
          : null
      ),
      winMethod: a.winMethod ? { ko: a.winMethod['KO/TKO']?.value ?? 0, sub: a.winMethod['SUB']?.value ?? 0, dec: a.winMethod['DEC']?.value ?? 0 } : null,
      fightingStyle: a.fightingStyle ?? null,
      trainsAt: a.trainsAt ?? null,
      placeOfBirth: a.placeOfBirth ?? null,
      lastEventDate,
      nextEventDate,
      sourceUrl: a.sourceUrl,
      fetchedAt: VERIFIED_AT,
      imageUrl: a.imageUrl ?? null,
      imageSourceUrl: a.imageUrl ? a.sourceUrl : null,
    },
    nextBoutId: null,
    octagonDebut,
    ranking: null,
    previousRanking: null,
    weeksRanked: 0,
    highestRanking: null,
    pfpRanking: null,
    isChampion: false,
    isInterimChampion: false,
    titleReigns: 0,
    titleDefenses: 0,
    gymId,
    managerName: 'Unknown',
    contractId: null,
    popularity: 0,
    regionalPopularity: {},
    momentum: 50,
    morale: 70,
    happiness: 70,
    relationships: { matchmaker: 60, coach: 70, manager: 70, player: 50, team: 70 },
    injuries: [],
    medicalSuspension: null,
    conditioning: 75,
    campSharpness: 0.5,
    careerEarnings: 0,
    lastPurse: null,
    activityStatus: 'active',
    retired: false,
    retirementDate: null,
    hallOfFameYear: null,
    ratingHistory: [],
    peakOvr: ovrDisplayed(derived.ratings),
    peakOvrDate: snapshotDate,
    awards: [],
    weightMisses: 0,
    lastWeightCutQuality: null,
    declinedOffers: 0,
    acceptedShortNotice: 0,
    createdBy: 'real-snapshot',
  };

  const careerFights = fighter.record.wins + fighter.record.losses + fighter.record.draws;
  const ageNow = a.age ?? 29;
  const koLossesEstimate = Math.round(fighter.record.losses * 0.35);
  const wearBase = clamp(careerFights * 1.5 + Math.max(0, ageNow - 24) * 1.7 + koLossesEstimate * 4, 0, 78);
  fighter.wear = {
    neurological: clamp(wearBase * 0.9 + rng.normal(0, 4), 0, 92),
    facial: clamp(wearBase * 0.75 + rng.normal(0, 5), 0, 92),
    joint: clamp(wearBase * 0.85 + rng.normal(0, 5), 0, 92),
    body: clamp(wearBase * 0.6 + rng.normal(0, 4), 0, 92),
    weightCut: clamp(wearBase * 0.5 + buildProfile.cutDifficulty * 8 + rng.normal(0, 4), 0, 92),
    recovery: clamp(wearBase * 0.8 + Math.max(0, ageNow - 30) * 2.2 + rng.normal(0, 5), 0, 92),
  };
  fighter.longevity = longevityFromWear(fighter.wear);

  fighter.popularity = clamp(
    Math.round(66 - 16 * 2.1 + (fighter.methods.koWins + fighter.methods.subWins) * 0.6),
    5,
    100
  );
  const bank = NAME_BANKS.find((b) => b.country === geo.country) ?? NAME_BANKS.find((b) => b.code === geo.code);
  if (bank) fighter.regionalPopularity[bank.region] = clamp(fighter.popularity + 14, 5, 100);

  const identityRng = new Rng(`identity-${a.slug}`);
  fighter.personality = generatePersonality(identityRng);
  fighter.activityProfile = generateActivityProfile(identityRng, fighter.personality, fighter);
  fighter.fame = generateFame(identityRng, fighter);
  fighter.social = generateSocial(identityRng, fighter);
  fighter.publicLabels = [];

  fighter.pot = estimatePot(fighter, snapshotDate, 60, 0.72, new Rng(`pot-${a.slug}`), { stepWeeks: 2 });

  existingIds.add(fighter.id);
  existingSourceSlugs.add(a.slug);
  existingNormNames.add(normalizeName(fighter.name));
  existingTokenNames.add(tokenSortName(fighter.name));

  snapshot.fighters.push(fighter);
  addedFighters.push(fighter);
  if (gymId) {
    const g = snapshot.gyms.find((x) => x.id === gymId);
    if (g && !g.fighterIds.includes(fighter.id)) g.fighterIds.push(fighter.id);
  }

  addedDatasetRecords.push({
    id: fighter.id,
    slug: a.slug,
    name: fighter.name,
    nickname: fighter.nickname,
    country: fighter.country,
    countryCode: fighter.countryCode,
    hometown: fighter.hometown,
    age: fighter.ageAtSnapshot,
    divisionId: fighter.divisionId,
    divisionName: division.name,
    heightIn: a.heightIn,
    weightLb: a.weightLb,
    reachIn: a.reachIn,
    legReachIn: a.legReachIn,
    proRecord: fighter.record,
    ufcRecordEstimated: fighter.ufcRecord,
    methods: { koWins: fighter.methods.koWins, subWins: fighter.methods.subWins, decWins: fighter.methods.decWins },
    octagonDebut: fighter.octagonDebut,
    lastEventDate,
    nextEventDate,
    officialStats: fighter.officialStats,
    derivedModelRatings: {
      note: 'Estimated on a 0 to 100 scale by the game rating pipeline from official UFC stats and style; not official UFC statistics.',
      ovr: ovrDisplayed(fighter.ratings),
      pot: fighter.pot,
      longevity: fighter.longevity,
      ratings: fighter.ratings,
      tendencies: fighter.tendencies,
      styleLabels: fighter.styleLabels,
    },
    imageUrl: a.imageUrl,
    imageCopyrightNote: a.imageUrl ? 'Official ufc.com profile image URL; rights remain with UFC.' : null,
    sourceUrl: a.sourceUrl,
    discoverySources: a.sources,
    verifiedAt: VERIFIED_DATE,
  });
}

// Recompute division counts and metadata without altering existing fighters.
const fighterCountByDivision: Record<string, number> = {};
for (const d of DIVISIONS) fighterCountByDivision[d.name] = snapshot.fighters.filter((f) => f.divisionId === d.id).length;

snapshot.meta.fighterCountByDivision = fighterCountByDivision;
snapshot.meta.validation.totalFighters = snapshot.fighters.length;
snapshot.meta.validation.realFighters = snapshot.fighters.length;
snapshot.meta.generatedAt = VERIFIED_AT;
snapshot.meta.changeLog = [
  ...snapshot.meta.changeLog,
  `${VERIFIED_DATE}: Added ${addedFighters.length} verified active UFC roster fighters from official ufc.com athlete profiles and event cards without modifying existing fighters.`,
];

writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot));

const index = JSON.parse(readFileSync(SNAPSHOTS_INDEX, 'utf8'));
index.generatedAt = VERIFIED_AT;
if (Array.isArray(index.snapshots) && index.snapshots[0]) {
  index.snapshots[0].fighterCount = snapshot.fighters.length;
}
writeFileSync(SNAPSHOTS_INDEX, JSON.stringify(index, null, 2));

const duplicatesExcluded = [
  ...allCheck.filter((x) => x.duplicateOf).map((x) => ({ slug: x.slug, name: x.name, duplicateOf: x.duplicateOf })),
  { slug: 'jonny-parsons', name: 'Jonny Parsons', duplicateOf: 'ufc-norma-dyumont-viana-3', reason: 'Already exists under transliterated slug in snapshot' },
];
const notFightingExcluded = [
  ...allCheck.filter((x) => !x.duplicateOf && x.status !== 'Active').map((x) => ({ slug: x.slug, name: x.name, status: x.status })),
  ...sitemapRecent.filter((x) => x.slug !== 'jonny-parsons' && x.status !== 'Active').map((x) => ({ slug: x.slug, name: x.name, status: x.status })),
];
const inactiveOverTwoYears = scraped
  .filter((x) => !ACTIVE_NEW_SLUGS.has(x.slug))
  .map((x) => ({
    slug: x.slug,
    name: x.name,
    status: x.status,
    lastResultDateText: x.lastResultDateText,
    reason: 'Last recorded UFC bout more than 730 days before snapshot and not ranked or booked on a current UFC card',
    sourceUrl: x.sourceUrl,
  }));
const dwcsUnconfirmed = sitemapRecent
  .filter((x) => x.slug !== 'jonny-parsons' && x.status === 'Active')
  .map((x) => ({
    slug: x.slug,
    name: x.name,
    status: x.status,
    divisionLabel: x.divisionLabel,
    record: x.record,
    placeOfBirth: x.placeOfBirth,
    octagonDebut: x.octagonDebut,
    reason: 'Recently published DWCS / prospect profile on ufc.com sitemap with 0 UFC main-roster fight cards or bookings and incomplete verification data',
    sourceUrl: x.sourceUrl,
  }));

const missingDataset = {
  verifiedAt: VERIFIED_DATE,
  sources: [
    'https://www.ufc.com/athletes/all',
    'https://statleaders.ufc.com/en/career',
    'https://www.ufc.com/rankings',
    'https://www.ufc.com/events',
    'https://www.ufc.com/athlete/<slug>',
  ],
  addedCount: addedDatasetRecords.length,
  fighters: addedDatasetRecords,
  excludedCandidates: {
    duplicatesCount: duplicatesExcluded.length,
    duplicates: duplicatesExcluded,
    notFightingOrInvalidCount: notFightingExcluded.length,
    notFightingOrInvalid: notFightingExcluded,
    inactiveOverTwoYearsCount: inactiveOverTwoYears.length,
    inactiveOverTwoYears,
    unconfirmedDwcsProfilesCount: dwcsUnconfirmed.length,
    unconfirmedDwcsProfiles: dwcsUnconfirmed,
  },
};

writeFileSync(MISSING_DATASET_OUT, JSON.stringify(missingDataset, null, 2));

console.log(`Merged ${addedFighters.length} new fighters -> total snapshot fighters: ${snapshot.fighters.length}`);
console.log(`Gyms: ${snapshot.gyms.length}, Staff: ${snapshot.staff.length}`);
console.log(`Dataset written to data/missing-ufc-fighters.json`);
