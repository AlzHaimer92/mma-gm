import type { DivisionId } from '../config/divisions';
import { clamp, Rng } from '../rng';
import type { FighterId, GymId, IsoDate } from '../types/common';
import { historyRatings, ovrDisplayed, type Fighter, type RatingKey, type Ratings } from '../types/fighter';
import type { SaveGame } from '../types/save';
import type { Gym, GymStaff } from '../types/world';
import type { FightingStyleProfileKey } from '../world/profiles';
import { generateFighter } from '../world/generator';
import { generateFame, generateSocial } from '../world/identity';
import { potConfidenceFor } from '../world/development';
import { updatePot } from '../world/pot';
import { STAFF_DEVELOPS } from '../world/gyms';

/**
 * Verified real-world Finnish MMA/BJJ gyms, coaches, and ICE CAGE pro MMA fighters.
 *
 * Rules followed strictly:
 * - Only verified active gyms and documented coach affiliations are listed.
 * - Abdul Hussein is intentionally excluded from the active ICE CAGE roster because
 *   he competes in the UFC (his ICE CAGE championship history stays noted on his profile).
 * - Niko Korventaus is included as an early-stage pro MMA debutant (0-0-0 pro MMA):
 *   his kickboxing / Muay Thai titles are reflected in his stand-up skills and note,
 *   never counted as professional MMA wins or experience.
 */

export interface VerifiedFinnishCoachDef {
  name: string;
  role: GymStaff['role'];
  quality: number;
  note?: string;
}

export interface VerifiedFinnishGymDef {
  slug: string;
  name: string;
  city: string;
  reputation: number;
  facilities: number;
  culture: number;
  safety: number;
  hardSparringTendency: number;
  specializations: RatingKey[];
  note: string;
  coaches: VerifiedFinnishCoachDef[];
}

export interface VerifiedIceCageFighterDef {
  id: FighterId;
  firstName: string;
  lastName: string;
  nickname: string | null;
  divisionId: DivisionId;
  birthDate: IsoDate | null;
  ageAtSnapshot: number;
  heightIn: number | null;
  record: { wins: number; losses: number; draws: number; noContests: number };
  ratings: Ratings;
  preferredStyle: FightingStyleProfileKey;
  hometown: string;
  gymSlug: string | null;
  isChampion?: boolean;
  /** Short verified background note distinguishing non-MMA combat credentials. */
  backgroundNote: string;
}

export const VERIFIED_FINNISH_GYMS: VerifiedFinnishGymDef[] = [
  {
    slug: 'sigma-jiu-jitsu',
    name: 'Sigma Jiu-Jitsu',
    city: 'Lahti',
    reputation: 68,
    facilities: 72,
    culture: 88,
    safety: 86,
    hardSparringTendency: 28,
    specializations: ['submissions', 'grappling'],
    note: 'Verified Lahti BJJ academy founded and led by Tommi Pulkkanen. Focused on technical Brazilian jiu-jitsu and competition grappling.',
    coaches: [
      { name: 'Tommi Pulkkanen', role: 'head-coach', quality: 82 },
      { name: 'Tommi Pulkkanen', role: 'submission-coach', quality: 84 },
    ],
  },
  {
    slug: '03-fight-team',
    name: '03 Fight Team',
    city: 'Helsinki',
    reputation: 70,
    facilities: 74,
    culture: 80,
    safety: 74,
    hardSparringTendency: 52,
    specializations: ['grappling', 'wrestling'],
    note: 'Verified Finnish pro MMA team founded in 2021 and led by former UFC fighter Aleksi Toivonen alongside veteran Mikael Silander.',
    coaches: [
      { name: 'Aleksi Toivonen', role: 'head-coach', quality: 79 },
      { name: 'Mikael Silander', role: 'grappling-coach', quality: 76 },
    ],
  },
  {
    slug: 'primus-fight-team',
    name: 'Primus Fight Team',
    city: 'Helsinki',
    reputation: 71,
    facilities: 76,
    culture: 82,
    safety: 78,
    hardSparringTendency: 48,
    specializations: ['striking', 'cardio'],
    note: 'Verified Helsinki MMA team led by UFC veteran Anton Kuivanen since 2020.',
    coaches: [{ name: 'Anton Kuivanen', role: 'head-coach', quality: 80 }],
  },
  {
    slug: 'crest-pfc',
    name: 'Crest Professional Fighting Center',
    city: 'Helsinki',
    reputation: 69,
    facilities: 78,
    culture: 79,
    safety: 76,
    hardSparringTendency: 50,
    specializations: ['striking', 'wrestling'],
    note: 'Verified Helsinki combat sports center associated with Anton Kuivanen and long-time GB Gym fighting roots.',
    coaches: [{ name: 'Anton Kuivanen', role: 'striking-coach', quality: 78 }],
  },
  {
    slug: 'finnfighters-gym',
    name: "Finnfighters' Gym",
    city: 'Turku',
    reputation: 74,
    facilities: 75,
    culture: 84,
    safety: 78,
    hardSparringTendency: 50,
    specializations: ['grappling', 'submissions'],
    note: "Verified Turku club, Finland's oldest submission wrestling and MMA gym. Long-time coaching lineage includes Sauli Heilimo and UFC veteran Teemu Packalen.",
    coaches: [
      { name: 'Sauli Heilimo', role: 'head-coach', quality: 81 },
      { name: 'Teemu Packalen', role: 'grappling-coach', quality: 76 },
    ],
  },
  {
    slug: 'tampereen-kamppailuakatemia',
    name: 'Tampereen Kamppailuakatemia',
    city: 'Tampere',
    reputation: 66,
    facilities: 74,
    culture: 82,
    safety: 79,
    hardSparringTendency: 46,
    specializations: ['striking', 'grappling'],
    note: 'Verified Tampere academy with Joni Salovaara leading MMA and Eero Toiviainen leading Muay Thai and kickboxing.',
    coaches: [
      { name: 'Joni Salovaara', role: 'head-coach', quality: 75 },
      { name: 'Eero Toiviainen', role: 'striking-coach', quality: 77 },
    ],
  },
  {
    slug: 'ahjo-training-center',
    name: 'Ahjo Training Center',
    city: 'Kerava',
    reputation: 64,
    facilities: 76,
    culture: 83,
    safety: 80,
    hardSparringTendency: 44,
    specializations: ['wrestling', 'cardio'],
    note: 'Verified Kerava combat center founded by Tomi Jaakkola, with Toni Rissanen and Tomi Kasper coaching MMA.',
    coaches: [
      { name: 'Tomi Jaakkola', role: 'head-coach', quality: 74 },
      { name: 'Toni Rissanen', role: 'wrestling-coach', quality: 72 },
      { name: 'Tomi Kasper', role: 'grappling-coach', quality: 70 },
    ],
  },
  {
    slug: 'rnc-sport-club',
    name: 'RNC Sport Club',
    city: 'Hyvinkaa',
    reputation: 60,
    facilities: 68,
    culture: 82,
    safety: 80,
    hardSparringTendency: 45,
    specializations: ['striking', 'submissions'],
    note: 'Verified Hyvinkaa club founded in 2011. Tommi Saaristoranta leads Muay Thai and Tatu Verta leads submission grappling.',
    coaches: [
      { name: 'Tommi Saaristoranta', role: 'striking-coach', quality: 73 },
      { name: 'Tatu Verta', role: 'submission-coach', quality: 72 },
    ],
  },
  {
    slug: 'total-center-lahti',
    name: 'Total Center Lahti',
    city: 'Lahti',
    reputation: 61,
    facilities: 70,
    culture: 80,
    safety: 78,
    hardSparringTendency: 45,
    specializations: ['grappling', 'striking'],
    note: 'Verified Lahti multi-discipline gym featuring Ville Saari (MMA/BJJ), Iiro Hiltunen (BJJ), and Sari Nisunen (Muay Thai).',
    coaches: [
      { name: 'Ville Saari', role: 'head-coach', quality: 71 },
      { name: 'Iiro Hiltunen', role: 'submission-coach', quality: 70 },
      { name: 'Sari Nisunen', role: 'striking-coach', quality: 70 },
    ],
  },
  {
    slug: 'jyvaskylan-fight-club',
    name: 'Jyvaskylan Fight Club',
    city: 'Jyvaskyla',
    reputation: 63,
    facilities: 68,
    culture: 84,
    safety: 81,
    hardSparringTendency: 44,
    specializations: ['grappling', 'cardio'],
    note: 'Verified Jyvaskyla club led collectively by experienced instructors including Ville Kotiniemi and Janne Sauvola.',
    coaches: [
      { name: 'Ville Kotiniemi', role: 'grappling-coach', quality: 74 },
      { name: 'Janne Sauvola', role: 'head-coach', quality: 72 },
    ],
  },
  {
    slug: 'art-of-ground-games',
    name: 'Art of Ground Games',
    city: 'Helsinki',
    reputation: 62,
    facilities: 72,
    culture: 86,
    safety: 85,
    hardSparringTendency: 25,
    specializations: ['submissions', 'grappling'],
    note: 'Verified Helsinki/Espoo Brazilian jiu-jitsu academy operating a shared instructor team across Erottaja, Sornainen, and Kivenlahti.',
    coaches: [],
  },
];

export const VERIFIED_ICE_CAGE_FIGHTERS: VerifiedIceCageFighterDef[] = [
  {
    id: 'ic-makwan-amirkhani',
    firstName: 'Makwan',
    lastName: 'Amirkhani',
    nickname: 'Mr. Finland',
    divisionId: 'lightweight',
    birthDate: '1988-11-08',
    ageAtSnapshot: 38,
    heightIn: 70,
    record: { wins: 20, losses: 11, draws: 0, noContests: 0 },
    ratings: { striking: 59, grappling: 70, wrestling: 71, submissions: 72, cardio: 58, durability: 57 },
    preferredStyle: 'bjj-finisher',
    hometown: 'Turku, Finland',
    gymSlug: 'finnfighters-gym',
    isChampion: true,
    backgroundNote: 'Former UFC featherweight veteran and ICE CAGE Lightweight Champion.',
  },
  {
    id: 'ic-brayan-aspegren',
    firstName: 'Brayan',
    lastName: 'Aspegren',
    nickname: null,
    divisionId: 'middleweight',
    birthDate: '1996-06-15',
    ageAtSnapshot: 30,
    heightIn: 71,
    record: { wins: 6, losses: 0, draws: 0, noContests: 0 },
    ratings: { striking: 63, grappling: 61, wrestling: 60, submissions: 58, cardio: 64, durability: 62 },
    preferredStyle: 'well-rounded',
    hometown: 'Finland',
    gymSlug: null,
    isChampion: true,
    backgroundNote: 'Undefeated Finnish prospect and ICE CAGE Middleweight Champion (Sept 2026).',
  },
  {
    id: 'ic-theo-kolehmainen',
    firstName: 'Theo',
    lastName: 'Kolehmainen',
    nickname: 'Ei Leiki',
    divisionId: 'lightweight',
    birthDate: '2000-01-01',
    ageAtSnapshot: 26,
    heightIn: null,
    record: { wins: 6, losses: 1, draws: 0, noContests: 0 },
    ratings: { striking: 62, grappling: 55, wrestling: 56, submissions: 52, cardio: 61, durability: 59 },
    preferredStyle: 'pressure-knockout',
    hometown: 'Espoo, Finland',
    gymSlug: null,
    backgroundNote: 'Active Finnish lightweight representing Espoon Kehahait in ICE CAGE main events.',
  },
  {
    id: 'ic-niko-korventaus',
    firstName: 'Niko',
    lastName: 'Korventaus',
    nickname: 'Steelhammer',
    divisionId: 'lightweight',
    birthDate: '1998-09-10',
    ageAtSnapshot: 28,
    heightIn: 72,
    record: { wins: 0, losses: 0, draws: 0, noContests: 0 },
    ratings: { striking: 67, grappling: 36, wrestling: 38, submissions: 34, cardio: 62, durability: 56 },
    preferredStyle: 'kickboxer',
    hometown: 'Finland',
    gymSlug: null,
    backgroundNote:
      'Early-stage pro MMA debutant (0-0-0 MMA prior to Ice Cage 9 debut). Accomplished kickboxer and Muay Thai striker; stand-up titles are not counted as pro MMA experience.',
  },
  {
    id: 'ic-omar-tugarev',
    firstName: 'Omar',
    lastName: 'Tugarev',
    nickname: null,
    divisionId: 'welterweight',
    birthDate: '2001-11-20',
    ageAtSnapshot: 25,
    heightIn: 72,
    record: { wins: 11, losses: 1, draws: 0, noContests: 0 },
    ratings: { striking: 64, grappling: 63, wrestling: 65, submissions: 60, cardio: 66, durability: 62 },
    preferredStyle: 'cardio-pressure',
    hometown: 'Lappeenranta, Finland',
    gymSlug: null,
    backgroundNote: 'Finnish welterweight/lightweight contender fighting out of MMA Lappeenranta.',
  },
  {
    id: 'ic-niko-aikonen',
    firstName: 'Niko',
    lastName: 'Aikonen',
    nickname: 'Hunter',
    divisionId: 'lightweight',
    birthDate: '1997-09-08',
    ageAtSnapshot: 29,
    heightIn: 72,
    record: { wins: 11, losses: 2, draws: 1, noContests: 0 },
    ratings: { striking: 64, grappling: 62, wrestling: 60, submissions: 59, cardio: 64, durability: 60 },
    preferredStyle: 'muay-thai',
    hometown: 'Finland',
    gymSlug: '03-fight-team',
    backgroundNote: '03 Fight Team lightweight competing across ICE CAGE and ONE Friday Fights.',
  },
  {
    id: 'ic-olli-santalahti',
    firstName: 'Olli',
    lastName: 'Santalahti',
    nickname: 'The Amazing',
    divisionId: 'middleweight',
    birthDate: '1994-01-01',
    ageAtSnapshot: 32,
    heightIn: null,
    record: { wins: 20, losses: 10, draws: 0, noContests: 1 },
    ratings: { striking: 60, grappling: 65, wrestling: 61, submissions: 64, cardio: 62, durability: 60 },
    preferredStyle: 'well-rounded',
    hometown: 'Turku, Finland',
    gymSlug: 'finnfighters-gym',
    backgroundNote: "Veteran Finnish middleweight representing Finnfighters' Gym across Nordic cards and ICE CAGE.",
  },
  {
    id: 'ic-riku-urholin',
    firstName: 'Riku',
    lastName: 'Urholin',
    nickname: null,
    divisionId: 'middleweight',
    birthDate: '1993-01-01',
    ageAtSnapshot: 33,
    heightIn: null,
    record: { wins: 7, losses: 4, draws: 0, noContests: 0 },
    ratings: { striking: 56, grappling: 58, wrestling: 56, submissions: 54, cardio: 56, durability: 57 },
    preferredStyle: 'well-rounded',
    hometown: 'Pori, Finland',
    gymSlug: null,
    backgroundNote: 'Finnish middleweight representing Porin Kamppailu-urheilukeskus on ICE CAGE cards.',
  },
  {
    id: 'ic-hama-dara',
    firstName: 'Hama',
    lastName: 'Dara',
    nickname: 'Mawili',
    divisionId: 'featherweight',
    birthDate: '1991-01-01',
    ageAtSnapshot: 35,
    heightIn: null,
    record: { wins: 11, losses: 14, draws: 1, noContests: 0 },
    ratings: { striking: 56, grappling: 52, wrestling: 50, submissions: 48, cardio: 54, durability: 53 },
    preferredStyle: 'pressure-knockout',
    hometown: 'Turku, Finland',
    gymSlug: 'finnfighters-gym',
    backgroundNote: "Finnfighters' Gym veteran competing on ICE CAGE 4, 5, and 8.",
  },
  {
    id: 'ic-saku-heikkola',
    firstName: 'Saku',
    lastName: 'Heikkola',
    nickname: null,
    divisionId: 'light-heavyweight',
    birthDate: '1988-01-01',
    ageAtSnapshot: 38,
    heightIn: null,
    record: { wins: 7, losses: 9, draws: 0, noContests: 0 },
    ratings: { striking: 54, grappling: 53, wrestling: 52, submissions: 50, cardio: 51, durability: 55 },
    preferredStyle: 'well-rounded',
    hometown: 'Valkeakoski, Finland',
    gymSlug: null,
    backgroundNote: 'Veteran Finnish light heavyweight representing Valkeakosken Heracles.',
  },
  {
    id: 'ic-janne-elonen-kulmala',
    firstName: 'Janne',
    lastName: 'Elonen-Kulmala',
    nickname: 'Jamba',
    divisionId: 'bantamweight',
    birthDate: '1989-01-01',
    ageAtSnapshot: 37,
    heightIn: null,
    record: { wins: 18, losses: 13, draws: 1, noContests: 0 },
    ratings: { striking: 59, grappling: 60, wrestling: 58, submissions: 58, cardio: 57, durability: 56 },
    preferredStyle: 'well-rounded',
    hometown: 'Espoo, Finland',
    gymSlug: null,
    backgroundNote: 'Experienced Espoon Kehahait bantamweight veteran with CAGE, Cage Warriors, and Oktagon history.',
  },
];

function normName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Seeds verified real Finnish gyms and coaches into a save without duplicates.
 * Safe to run on both new saves and existing saves (idempotent by normalized gym name).
 */
export function seedFinnishGyms(save: SaveGame, rng: Rng): Record<string, GymId> {
  const slugToId: Record<string, GymId> = {};
  const byNorm = new Map<string, Gym>();
  for (const g of Object.values(save.gyms)) byNorm.set(normName(g.name), g);

  for (const def of VERIFIED_FINNISH_GYMS) {
    const existing = byNorm.get(normName(def.name));
    if (existing) {
      slugToId[def.slug] = existing.id;
      continue;
    }

    const id: GymId = `gym-${++save.counters.gym}`;
    const partners = {} as Gym['trainingPartners'];
    for (const k of ['striking', 'grappling', 'wrestling', 'submissions', 'cardio', 'durability'] as RatingKey[]) {
      const specBoost = def.specializations.includes(k) ? 10 : 0;
      partners[k] = clamp(Math.round(def.reputation - 4 + specBoost + rng.normal(0, 4)), 25, 92);
    }

    const gym: Gym = {
      id,
      name: def.name,
      country: 'Finland',
      countryCode: 'FI',
      city: def.city,
      reputation: def.reputation,
      facilities: def.facilities,
      capacity: 28,
      staffIds: [],
      fighterIds: [],
      trainingPartners: partners,
      balance: Math.round(45000 + def.reputation * 900),
      monthlyCosts: Math.round(12000 + def.facilities * 160),
      revenueSharePct: 7,
      culture: def.culture,
      safety: def.safety,
      hardSparringTendency: def.hardSparringTendency,
      specializations: [...def.specializations],
      championsProduced: 0,
      rankedProduced: 0,
      founded: save.date,
      isPlayerControlled: false,
      isReal: true,
      note: def.note,
      recentResults: { wins: 0, losses: 0 },
    };

    for (const c of def.coaches) {
      const staffId = `staff-${++save.counters.staff}`;
      const staff: GymStaff = {
        id: staffId,
        name: c.name,
        role: c.role,
        quality: c.quality,
        develops: STAFF_DEVELOPS[c.role],
        salary: Math.round(4500 + c.quality * c.quality * 16),
        loyalty: clamp(Math.round(78 + rng.normal(0, 6)), 60, 96),
        hiredOn: save.date,
        reputation: c.quality,
      };
      save.staff[staffId] = staff;
      gym.staffIds.push(staffId);
    }

    save.gyms[id] = gym;
    byNorm.set(normName(gym.name), gym);
    slugToId[def.slug] = id;
  }

  return slugToId;
}

/**
 * Seeds verified Finnish ICE CAGE pro MMA fighters into the `rp-ice-cage` regional circuit.
 * Skips any fighter whose normalized name already exists anywhere in the save (e.g. Abdul Hussein in UFC).
 */
export function seedIceCageFighters(save: SaveGame, rng: Rng, gymSlugToId: Record<string, GymId> = {}): Fighter[] {
  const existingNames = new Set(Object.values(save.fighters).map((f) => normName(f.name)));
  const created: Fighter[] = [];
  if (!save.regional) return created;

  const promoId = 'rp-ice-cage';
  if (!save.regional.circuits[promoId]) {
    save.regional.circuits[promoId] = { divisions: [], eventNumber: 0 };
  }
  const circuit = save.regional.circuits[promoId];

  for (const def of VERIFIED_ICE_CAGE_FIGHTERS) {
    const fullName = `${def.firstName} ${def.lastName}`;
    if (save.fighters[def.id] || existingNames.has(normName(fullName))) continue;

    const avgOvr =
      (def.ratings.striking +
        def.ratings.grappling +
        def.ratings.wrestling +
        def.ratings.submissions +
        def.ratings.cardio +
        def.ratings.durability) /
      6;

    const base = generateFighter(rng, {
      divisionId: def.divisionId,
      targetOvr: avgOvr,
      age: def.ageAtSnapshot,
      today: save.date,
      idPrefix: 'ic',
      idNumber: ++save.counters.fighter,
    });

    const f: Fighter = {
      ...base,
      id: def.id,
      firstName: def.firstName,
      lastName: def.lastName,
      name: fullName,
      nickname: def.nickname,
      country: 'Finland',
      countryCode: 'FI',
      hometown: def.hometown,
      isRealPerson: true,
      realSourceIds: { iceCage: def.id },
      birthDate: def.birthDate,
      birthDateEstimated: def.birthDate?.endsWith('-01-01') ?? false,
      ageAtSnapshot: def.ageAtSnapshot,
      heightIn: def.heightIn ?? base.heightIn,
      ratings: { ...def.ratings },
      preferredStyle: def.preferredStyle,
      record: { ...def.record },
      ufcRecord: { wins: 0, losses: 0, draws: 0, noContests: 0 },
      circuit: promoId,
      contractId: null,
      gymId: null,
      popularity: clamp(def.record.wins >= 15 ? 28 : def.id === 'ic-niko-korventaus' ? 24 : 16, 8, 35),
      regionalPopularity: { europe: clamp(def.record.wins >= 15 ? 46 : def.id === 'ic-niko-korventaus' ? 38 : 26, 15, 60) },
      officialStats: {
        sigStrLandedPerMin: null,
        sigStrAbsorbedPerMin: null,
        sigStrAccuracyPct: null,
        sigStrDefensePct: null,
        takedownAvgPer15: null,
        takedownAccuracyPct: null,
        takedownDefensePct: null,
        submissionAvgPer15: null,
        knockdownAvgPer15: null,
        avgFightTime: null,
        firstRoundFinishes: null,
        strikeTarget: null,
        strikePosition: null,
        winMethod: null,
        fightingStyle: def.backgroundNote,
        trainsAt: def.gymSlug ? VERIFIED_FINNISH_GYMS.find((g) => g.slug === def.gymSlug)?.name ?? null : null,
        placeOfBirth: def.hometown,
        lastEventDate: null,
        sourceUrl: 'https://www.sherdog.com/',
        fetchedAt: '2026-12-19',
      },
    };

    f.fame = generateFame(rng, f);
    f.social = generateSocial(rng, f);
    if (def.gymSlug && gymSlugToId[def.gymSlug]) {
      const gym = save.gyms[gymSlugToId[def.gymSlug]];
      if (gym && gym.fighterIds.length < gym.capacity) {
        f.gymId = gym.id;
        gym.fighterIds.push(f.id);
      }
    }

    updatePot(save, f);
    f.potConfidence = potConfidenceFor(f, save.date);
    f.ratingHistory = [
      {
        date: save.date,
        ratings: historyRatings(f.ratings),
        ovr: ovrDisplayed(historyRatings(f.ratings)),
        pot: f.pot,
        longevity: f.longevity,
        reason: 'verified ICE CAGE roster import',
      },
    ];

    save.fighters[f.id] = f;
    existingNames.add(normName(fullName));
    if (!circuit.divisions.includes(def.divisionId)) circuit.divisions.push(def.divisionId);
    save.regional.points[f.id] = clamp(def.record.wins * 4 + (def.isChampion ? 40 : 0), 0, 120);
    if (def.isChampion) {
      const key = `${promoId}|${def.divisionId}`;
      if (!save.regional.champions[key]) save.regional.champions[key] = f.id;
    }
    created.push(f);
  }

  return created;
}
