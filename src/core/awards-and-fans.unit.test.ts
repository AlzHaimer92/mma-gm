import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computeSeasonAwards, AWARD_LABEL } from './world/history';
import {
  applyPopularity,
  decayPopularity,
  fanFavorites,
  popularityFromResult,
  recordAnnualPopularitySnapshot,
} from './world/economy';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { emptyStatLine, type FightResult } from './types/fight';
import type { SnapshotFile } from './data/snapshot';

const snap: SnapshotFile = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeResult(overrides: Partial<FightResult>): FightResult {
  const base: FightResult = {
    boutId: 'b-1',
    eventId: 'ev-1',
    date: '2026-08-15',
    fighterAId: 'a',
    fighterBId: 'b',
    winnerId: 'a',
    loserId: 'b',
    method: 'ko',
    submissionName: null,
    finishingStrike: 'head-kick',
    endRound: 1,
    endTimeSeconds: 95,
    scheduledRounds: 3,
    divisionId: 'lightweight',
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 155,
    rounds: [],
    totalsA: { ...emptyStatLine(), sigStrikesLanded: 28, sigStrikesAttempted: 42, knockdowns: 2 },
    totalsB: { ...emptyStatLine(), sigStrikesLanded: 22, sigStrikesAttempted: 38, knockdowns: 1 },
    scorecards: [],
    pointDeductionsA: 0,
    pointDeductionsB: 0,
    events: [],
    finalDamageA: { head: 20, body: 10, legLeft: 5, legRight: 5, balance: 0, cut: 0, swelling: 0, joint: 0 },
    finalDamageB: { head: 65, body: 20, legLeft: 10, legRight: 5, balance: 20, cut: 1, swelling: 0, joint: 0 },
    finalStaminaA: 82,
    finalStaminaB: 60,
    longevityCostA: 1,
    longevityCostB: 3,
    injuriesA: [],
    injuriesB: [],
    performanceBonusIds: [],
    fightOfTheNight: false,
    fightQuality: 84,
    narrativeSummary: 'Test bout',
    seed: 1,
    rankA: 12,
    rankB: 2,
  };
  return { ...base, ...overrides };
}

describe('Annual awards across all organizations & fan popularity evolution', () => {
  it('1. Computes all 7 requested annual award categories from real results across UFC and regional orgs', () => {
    const f1 = buildCreatedFighter(
      {
        firstName: 'Alex',
        lastName: 'Star',
        nickname: null,
        country: 'Finland',
        hometown: 'Helsinki',
        age: 23,
        heightIn: 70,
        walkingWeightLb: 155,
        divisionId: 'lightweight',
        build: 'explosive',
        reachIn: 72,
        stance: 'orthodox',
        gymId: null,
        presetKey: 'balanced-prospect',
        allocation: { striking: 76, grappling: 62, wrestling: 62, submissions: 60, cardio: 74, durability: 70 },
        startingRecord: { wins: 5, losses: 0 },
        fightingBackground: 'kickboxing',
        personalityTraits: ['showman', 'charismatic'],
        signatureTechniques: [],
      },
      11,
      '2026-01-01'
    );
    const created = createNewGame(snap, { saveName: 'Awards Test', seed: 11, mode: 'fighter', createdFighter: f1 });
    const save = created.save;

    const allIds = Object.keys(save.fighters).filter((id) => !save.fighters[id].circuit && !save.fighters[id].retired);
    const fighterA = save.fighters[allIds[0]];
    const fighterB = save.fighters[allIds[1]];
    const fighterC = save.fighters[allIds[2]];
    const fighterD = save.fighters[allIds[3]];
    const regional = Object.values(save.fighters).find((f) => f.circuit && !f.retired);

    // Ensure distinct, valid test conditions for KO, Sub, Upset, Comeback, FOTY, Prospect, FOY
    fighterA.ratings = { ...fighterA.ratings, striking: 82, grappling: 74, wrestling: 74, submissions: 72, cardio: 80, durability: 78 };
    fighterA.ranking = 1;
    fighterB.ratings = { ...fighterB.ratings, striking: 84, grappling: 72, wrestling: 70, submissions: 68, cardio: 78, durability: 76 };
    fighterB.ranking = 2;
    fighterB.isChampion = false;

    fighterC.birthDate = '2003-04-12';
    fighterC.ufcRecord = { wins: 2, losses: 0, draws: 0, noContests: 0 };
    fighterC.record = { wins: 6, losses: 0, draws: 0, noContests: 0 };
    fighterC.ranking = 12;

    fighterD.ratings = { ...fighterD.ratings, striking: 68, grappling: 66, wrestling: 64, submissions: 78, cardio: 72, durability: 68 };
    fighterD.ranking = null;

    // Seed two prior losses for comeback candidate
    const prevL1 = makeResult({ boutId: 'l1', date: '2025-04-01', fighterAId: fighterD.id, fighterBId: fighterB.id, winnerId: fighterB.id, loserId: fighterD.id, method: 'decision-unanimous', finishingStrike: null });
    const prevL2 = makeResult({ boutId: 'l2', date: '2025-09-01', fighterAId: fighterD.id, fighterBId: fighterB.id, winnerId: fighterB.id, loserId: fighterD.id, method: 'decision-unanimous', finishingStrike: null });
    save.history.results.l1 = prevL1;
    save.history.results.l2 = prevL2;
    fighterD.boutIds.push('l1', 'l2');

    // Main UFC event
    save.events['ev-ufc-test'] = {
      id: 'ev-ufc-test',
      name: 'UFC Test Night',
      date: '2026-08-15',
      city: 'Las Vegas',
      country: 'United States',
      venue: 'T-Mobile Arena',
      tier: 'numbered-ppv',
      boutIds: ['b-ko', 'b-sub', 'b-upset'],
      status: 'completed',
      attendance: 18000,
      gate: 8000000,
      ppvBuys: 500000,
      fightOfTheNightBoutId: 'b-ko',
      performanceBonusFighterIds: [],
    } as any;

    const rKo = makeResult({
      boutId: 'b-ko',
      eventId: 'ev-ufc-test',
      date: '2026-08-15',
      fighterAId: fighterA.id,
      fighterBId: fighterB.id,
      winnerId: fighterA.id,
      loserId: fighterB.id,
      method: 'ko',
      finishingStrike: 'head-kick',
      isTitleFight: true,
      endRound: 1,
      endTimeSeconds: 75,
      fightQuality: 92,
      rankA: 1,
      rankB: 0,
    });
    const rSub = makeResult({
      boutId: 'b-sub',
      eventId: 'ev-ufc-test',
      date: '2026-09-10',
      fighterAId: fighterD.id,
      fighterBId: fighterB.id,
      winnerId: fighterD.id,
      loserId: fighterB.id,
      method: 'submission',
      submissionName: 'darce-choke',
      finishingStrike: null,
      endRound: 2,
      endTimeSeconds: 180,
      fightQuality: 85,
      rankA: null,
      rankB: 2,
    });
    save.history.results['b-ko'] = rKo;
    save.history.results['b-sub'] = rSub;
    fighterA.boutIds.push('b-ko');
    fighterB.boutIds.push('b-ko', 'b-sub');
    fighterD.boutIds.push('b-sub');

    // Give prospect fighterC a real regional win so regional orgs & Prospect of the Year are always exercised.
    const regOpp = regional ?? save.fighters[allIds[4]];
    const regPromoId = regOpp.circuit ?? 'ksw';
    save.events['ev-reg-test'] = {
      id: 'ev-reg-test',
      name: 'Regional Test',
      date: '2026-10-05',
      city: 'Helsinki',
      country: 'Finland',
      venue: 'Ice Hall',
      tier: 'regional',
      promotionId: regPromoId,
      boutIds: ['b-reg'],
      status: 'completed',
      attendance: 3500,
      gate: 200000,
      ppvBuys: 0,
      fightOfTheNightBoutId: null,
      performanceBonusFighterIds: [],
    } as any;
    save.history.results['b-reg'] = makeResult({
      boutId: 'b-reg',
      eventId: 'ev-reg-test',
      date: '2026-10-05',
      fighterAId: regOpp.id,
      fighterBId: fighterC.id,
      winnerId: fighterC.id,
      loserId: regOpp.id,
      method: 'tko-strikes',
      finishingStrike: 'elbow',
      endRound: 1,
      endTimeSeconds: 120,
      fightQuality: 80,
      rankA: null,
      rankB: null,
    });
    fighterC.boutIds.push('b-reg');

    const awards = computeSeasonAwards(save, 2026);
    const keys = new Set(awards.map((a) => a.key));
    expect(keys.has('fighter-of-the-year')).toBe(true);
    expect(keys.has('knockout-of-the-year')).toBe(true);
    expect(keys.has('submission-of-the-year')).toBe(true);
    expect(keys.has('fight-of-the-year')).toBe(true);
    expect(keys.has('prospect-of-the-year')).toBe(true);
    expect(keys.has('comeback-of-the-year')).toBe(true);
    expect(keys.has('upset-of-the-year')).toBe(true);

    for (const a of awards) {
      expect(AWARD_LABEL[a.key]).toBeTruthy();
      expect(a.organizationName).toBeTruthy();
      expect(a.reason ?? a.note).toBeTruthy();
    }

    // Winner awards persist permanently onto fighter.awards
    expect(fighterA.awards.some((x) => x.includes('Knockout of the Year 2026'))).toBe(true);
    expect(fighterD.awards.some((x) => x.includes('Submission of the Year 2026'))).toBe(true);
    expect(fighterD.awards.some((x) => x.includes('Comeback of the Year 2026'))).toBe(true);
  });

  it('2. Popularity grows from rivalry/upset/charisma, preserves veteran legacy floor, snapshots annually, and powers fanFavorites', () => {
    const f1 = buildCreatedFighter(
      {
        firstName: 'Show',
        lastName: 'Man',
        nickname: null,
        country: 'United States',
        hometown: 'Miami',
        age: 25,
        heightIn: 71,
        walkingWeightLb: 170,
        divisionId: 'welterweight',
        build: 'explosive',
        reachIn: 73,
        stance: 'orthodox',
        gymId: null,
        presetKey: 'balanced-prospect',
        allocation: { striking: 72, grappling: 62, wrestling: 62, submissions: 60, cardio: 72, durability: 70 },
        startingRecord: { wins: 6, losses: 1 },
        fightingBackground: 'boxing',
        personalityTraits: ['showman', 'charismatic'],
        signatureTechniques: [],
      },
      22,
      '2026-01-01'
    );
    const created = createNewGame(snap, { saveName: 'Fans Test', seed: 22, mode: 'fighter', createdFighter: f1 });
    const save = created.save;
    const star = save.fighters[save.player.fighterId!];
    const opp = Object.values(save.fighters).find((f) => f.id !== star.id && !f.circuit)!;
    opp.popularity = 80;

    star.popularity = 28;
    star.popularityStartOfYear = 28;
    const res = makeResult({
      fighterAId: star.id,
      fighterBId: opp.id,
      winnerId: star.id,
      loserId: opp.id,
      method: 'ko',
      fightQuality: 88,
      fightOfTheNight: true,
    });
    const bigGain = popularityFromResult(star, res, save, {
      isMainEvent: true,
      eventRegion: 'north-america',
      homeRegion: 'north-america',
      opponent: opp,
      isRivalry: true,
      isUpset: true,
    });
    const plainGain = popularityFromResult(star, { ...res, fightOfTheNight: false, fightQuality: 55 }, save, {
      isMainEvent: false,
      eventRegion: 'north-america',
      homeRegion: 'north-america',
    });
    expect(bigGain.delta).toBeGreaterThan(plainGain.delta * 1.5);

    applyPopularity(star, bigGain);
    expect(star.popularity).toBeGreaterThan(40);
    expect(star.popularityDelta12m).toBeGreaterThan(10);

    // Record annual snapshot
    recordAnnualPopularitySnapshot(star, 2026);
    expect(star.popularityHistory?.some((h) => h.year === 2026)).toBe(true);
    expect(star.popularityStartYear).toBe(2027);

    // Legacy cushion keeps faded former champion popular after decline
    const vet = Object.values(save.fighters).find((f) => f.id !== star.id && f.id !== opp.id && !f.circuit)!;
    vet.titleReigns = 2;
    vet.awards = ['Fighter of the Year 2022', 'Knockout of the Year 2021'];
    vet.peakOvr = 86;
    vet.popularity = 62;
    vet.popularityPeak = 88;
    vet.ranking = null;
    decayPopularity(vet, save);
    expect(vet.popularity).toBeGreaterThan(55);

    // fanFavorites supports global, org, division, and fastest-rising filters
    const topGlobal = fanFavorites(save, { sortBy: 'popularity', limit: 15 });
    expect(topGlobal.length).toBeGreaterThan(0);
    const byDiv = fanFavorites(save, { divisionId: 'welterweight', limit: 15 });
    expect(byDiv.every((r) => r.divisionId === 'welterweight')).toBe(true);
    const ufcOnly = fanFavorites(save, { organizationId: 'ufc', limit: 15 });
    expect(ufcOnly.every((r) => r.organizationId === 'ufc')).toBe(true);
    const rising = fanFavorites(save, { sortBy: 'growth', limit: 10 });
    expect(rising[0].delta12m).toBeGreaterThanOrEqual(rising[rising.length - 1].delta12m);
  });
});
