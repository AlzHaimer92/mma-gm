import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { addDays } from './types/common';
import type { FightResult } from './types/fight';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { offerBlockReason } from './world/availability';
import { cancelBout } from './world/matchmaking';
import { advance } from './world/tick';
import {
  advanceTufRound,
  applyTufBoutResult,
  ensurePathwaysState,
  handleTufBoutCancellation,
  reconcileActiveTufSeason,
  runTufDay,
  startTufSeason,
} from './world/pathways';
import {
  createDefaultFighterDraft,
  toCreateFighterInput,
  updateDraftDivisionOrBuild,
} from '../ui/CreateFighterForm';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeRegionalCareer(seed = 2026) {
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({ firstName: 'Mikko', lastName: 'Prospect', divisionId: 'lightweight', careerStart: 'regional', age: 23 }),
    { build: 'balanced' }
  );
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snapshot.meta.snapshotDate);
  const { save } = createNewGame(snapshot, {
    saveName: 'TUF Progression Test',
    seed,
    mode: 'fighter',
    createdFighter: f,
    regionalPromotionId: 'rp-ice-cage',
  });
  const me = save.fighters[save.player.fighterId!];
  me.circuit = 'rp-ice-cage';
  me.record = { wins: 6, losses: 1, draws: 0, noContests: 0 };
  me.methods = { koWins: 3, subWins: 2, decWins: 1, koLosses: 0, subLosses: 0, decLosses: 1 };
  me.winStreak = 4;
  me.ratings = { striking: 66, grappling: 64, wrestling: 65, submissions: 63, cardio: 70, durability: 68 };
  me.pot = 82;
  me.popularity = 32;
  me.injuries = [];
  me.personalCoach = {
    id: 'orig-coach-1',
    name: 'Jukka Headcoach',
    specialty: 'striking',
    level: 70,
    experienceYears: 10,
    monthlyFee: 1200,
    affiliatedGymId: null,
    hiredOn: save.date,
    monthsTogether: 4,
    synergy: 62,
    summary: 'Original permanent coach.',
  };
  if (save.regional) save.regional.turnsProOn = null;
  ensurePathwaysState(save);
  return { save, me };
}

function makeFakeFightResult(
  bout: ReturnType<typeof makeRegionalCareer>['save']['bouts'][string],
  date: string,
  winnerId: string | null,
  method: FightResult['method'] = 'decision-unanimous',
  scorecards: FightResult['scorecards'] = []
): FightResult {
  const loserId = winnerId ? (winnerId === bout.fighterAId ? bout.fighterBId : bout.fighterAId) : null;
  const zeroStats: FightResult['totalsA'] = {
    sigStrikesLanded: 30,
    sigStrikesAttempted: 60,
    totalStrikesLanded: 40,
    totalStrikesAttempted: 80,
    headLanded: 18,
    headAttempted: 36,
    bodyLanded: 7,
    bodyAttempted: 14,
    legLanded: 5,
    legAttempted: 10,
    distanceLanded: 20,
    distanceAttempted: 40,
    clinchLanded: 5,
    clinchAttempted: 10,
    groundLanded: 5,
    groundAttempted: 10,
    knockdowns: 0,
    stuns: 0,
    counters: 2,
    combinations: 3,
    takedownsLanded: 1,
    takedownsAttempted: 2,
    submissionAttempts: 0,
    reversals: 0,
    controlSeconds: 45,
    groundControlSeconds: 25,
    clinchControlSeconds: 20,
    fouls: 0,
  };
  const zeroDmg: FightResult['finalDamageA'] = {
    head: 0.1,
    body: 0.08,
    legLeft: 0.03,
    legRight: 0.02,
    cut: 0,
    swelling: 0,
    balance: 0,
    joint: 0,
  };
  return {
    boutId: bout.id,
    eventId: bout.eventId,
    date,
    fighterAId: bout.fighterAId,
    fighterBId: bout.fighterBId,
    winnerId,
    loserId,
    method,
    submissionName: null,
    finishingStrike: null,
    endRound: 3,
    endTimeSeconds: 300,
    scheduledRounds: 3,
    divisionId: bout.divisionId,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: bout.contractedWeightLb,
    rounds: [],
    totalsA: zeroStats,
    totalsB: zeroStats,
    scorecards,
    pointDeductionsA: 0,
    pointDeductionsB: 0,
    events: [],
    finalDamageA: zeroDmg,
    finalDamageB: zeroDmg,
    finalStaminaA: 0.6,
    finalStaminaB: 0.6,
    longevityCostA: 0.02,
    longevityCostB: 0.02,
    injuriesA: [],
    injuriesB: [],
    performanceBonusIds: [],
    fightOfTheNight: false,
    fightQuality: 72,
    narrativeSummary: 'Clean bout.',
    seed: 1,
  };
}

function resolveMatchWithFakeWin(save: ReturnType<typeof makeRegionalCareer>['save'], boutId: string, winnerId: string, rng: Rng): void {
  const bout = save.bouts[boutId];
  const result = makeFakeFightResult(bout, save.date, winnerId, 'decision-unanimous');
  save.history.results[bout.id] = result;
  bout.status = 'completed';
  bout.resultId = bout.id;
  if (save.fighters[bout.fighterAId]?.nextBoutId === bout.id) save.fighters[bout.fighterAId].nextBoutId = null;
  if (save.fighters[bout.fighterBId]?.nextBoutId === bout.id) save.fighters[bout.fighterBId].nextBoutId = null;
  applyTufBoutResult(save, bout, result, rng);
}

describe('TUF progression & cancellation safety', () => {
  it('1. handles player missing weight in the first TUF bout without stalling the season or career', () => {
    const { save, me } = makeRegionalCareer(1101);
    const originalContractId = me.contractId;
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();
    const tufContractId = season!.tufContractId!;

    const playerQf = season!.matches.find((m) => m.fighterAId === me.id || m.fighterBId === me.id)!;
    const oppId = playerQf.fighterAId === me.id ? playerQf.fighterBId : playerQf.fighterAId;
    const qfBout = save.bouts[playerQf.boutId!]!;

    // Record player missed weight and opponent made weight, then cancel through standard cancelBout.
    if (qfBout.fighterAId === me.id) {
      qfBout.weighInA = { madeWeight: false, weightLb: 159.5, cutQuality: 0.25 };
      qfBout.weighInB = { madeWeight: true, weightLb: 155, cutQuality: 0.8 };
    } else {
      qfBout.weighInA = { madeWeight: true, weightLb: 155, cutQuality: 0.8 };
      qfBout.weighInB = { madeWeight: false, weightLb: 159.5, cutQuality: 0.25 };
    }
    cancelBout(save, qfBout, `${me.name} missed weight and the bout was canceled.`);

    // Duplicate cancellation call is safely ignored.
    expect(handleTufBoutCancellation(save, qfBout, 'duplicate')).toBe(false);

    // Bracket and fighter pointers are updated immediately.
    expect(qfBout.status).toBe('canceled');
    expect(playerQf.winnerId).toBe(oppId);
    expect(playerQf.method).toBe('forfeit (missed weight)');
    expect(me.nextBoutId).toBeNull();
    expect(season!.participants.find((p) => p.fighterId === me.id)?.eliminatedRound).toBe(1);

    // Other quarterfinals remain intact and scheduled.
    const otherQfs = season!.matches.filter((m) => m.round === 'quarterfinal' && m.id !== playerQf.id);
    expect(otherQfs.length).toBe(3);
    expect(otherQfs.every((m) => m.boutId && save.bouts[m.boutId]?.status === 'scheduled')).toBe(true);

    // Advance calendar until the real fight engine resolves the rest of the season.
    const targetEnd = addDays(season!.endDate ?? save.date, 20);
    for (let i = 0; i < 90 && save.date < targetEnd && save.pathways!.activeTuf; i++) {
      advance(save, { mode: 'day', maxDays: 1, stopOnDecision: false });
    }

    // Season must finish automatically with no hanging active TUF state.
    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory.length).toBe(1);
    const done = save.pathways!.tufHistory[0];
    expect(done.status).toBe('completed');
    expect(done.championId).toBeTruthy();

    // Player is released cleanly: coach restored, TUF contract expired, regional contract restored, offers allowed.
    expect(me.personalCoach?.id).toBe('orig-coach-1');
    expect(save.contracts[tufContractId]?.status).toBe('expired');
    if (me.circuit) {
      expect(me.contractId).toBe(originalContractId);
    }
    expect(me.nextBoutId).toBeNull();
    expect(offerBlockReason(save, me, { eventDate: addDays(save.date, 30) })).toBeNull();

    // Every participant is free of lingering TUF bout pointers.
    for (const p of done.participants) {
      const f = save.fighters[p.fighterId];
      if (!f?.nextBoutId) continue;
      expect(save.bouts[f.nextBoutId]?.pathwayKind).not.toBe('tuf');
    }
  });

  it('2. handles missed weight in semifinal and finale cleanly', () => {
    const { save, me } = makeRegionalCareer(1102);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();
    const rng = new Rng(1102);

    // Complete all quarterfinals via results (ensure player advances).
    for (const qf of season!.matches.filter((m) => m.round === 'quarterfinal')) {
      const winner = qf.fighterAId === me.id || qf.fighterBId === me.id ? me.id : qf.fighterAId;
      resolveMatchWithFakeWin(save, qf.boutId!, winner, rng);
    }

    const sfs = season!.matches.filter((m) => m.round === 'semifinal');
    expect(sfs.length).toBe(2);

    // Player's opponent misses weight in SF1 -> player advances to finale.
    const playerSf = sfs.find((m) => m.fighterAId === me.id || m.fighterBId === me.id)!;
    const otherSf = sfs.find((m) => m.id !== playerSf.id)!;
    const sfBout = save.bouts[playerSf.boutId!]!;
    const playerIsA = sfBout.fighterAId === me.id;
    sfBout.weighInA = { madeWeight: playerIsA, weightLb: playerIsA ? 155 : 160, cutQuality: 0.7 };
    sfBout.weighInB = { madeWeight: !playerIsA, weightLb: playerIsA ? 160 : 155, cutQuality: 0.7 };
    cancelBout(save, sfBout, 'Opponent missed weight.');
    expect(playerSf.winnerId).toBe(me.id);

    // Resolve SF2 normally -> finale is created with no duplicates.
    resolveMatchWithFakeWin(save, otherSf.boutId!, otherSf.fighterAId, rng);
    const finales = season!.matches.filter((m) => m.round === 'finale');
    expect(finales.length).toBe(1);

    // Player misses weight in the finale -> opponent becomes champion and season concludes immediately.
    const finale = finales[0];
    const oppFinalistId = finale.fighterAId === me.id ? finale.fighterBId : finale.fighterAId;
    const finaleBout = save.bouts[finale.boutId!]!;
    if (finaleBout.fighterAId === me.id) {
      finaleBout.weighInA = { madeWeight: false, weightLb: 161, cutQuality: 0.2 };
      finaleBout.weighInB = { madeWeight: true, weightLb: 155, cutQuality: 0.85 };
    } else {
      finaleBout.weighInA = { madeWeight: true, weightLb: 155, cutQuality: 0.85 };
      finaleBout.weighInB = { madeWeight: false, weightLb: 161, cutQuality: 0.2 };
    }
    cancelBout(save, finaleBout, `${me.name} missed weight for the finale.`);

    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory[0].championId).toBe(oppFinalistId);
    expect(save.pathways!.tufHistory[0].status).toBe('completed');
    expect(me.nextBoutId).toBeNull();
    expect(me.personalCoach?.id).toBe('orig-coach-1');
  });

  it('3. handles injury/withdrawal cancellations and unattributable cancellations', () => {
    const { save, me } = makeRegionalCareer(1103);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();

    const qfs = season!.matches.filter((m) => m.round === 'quarterfinal');
    const qf1 = qfs[0];
    const qf2 = qfs[1];
    const bout1 = save.bouts[qf1.boutId!]!;
    const bout2 = save.bouts[qf2.boutId!]!;
    const fighterA1 = save.fighters[bout1.fighterAId]!;

    // Named injury withdrawal -> fighterB advances by forfeit.
    cancelBout(save, bout1, `${fighterA1.name} withdrew: torn knee ligament.`);
    expect(qf1.winnerId).toBe(bout1.fighterBId);
    expect(qf1.method).toBe('forfeit');
    expect(season!.participants.find((p) => p.fighterId === bout1.fighterAId)?.eliminatedRound).toBe(1);

    // Unattributable cancellation -> canceled with no invalid winner, both eliminated.
    cancelBout(save, bout2, 'Venue issue forced cancellation.');
    expect(qf2.winnerId).toBeNull();
    expect(qf2.canceled).toBe(true);
    expect(season!.participants.find((p) => p.fighterId === bout2.fighterAId)?.eliminatedRound).toBe(1);
    expect(season!.participants.find((p) => p.fighterId === bout2.fighterBId)?.eliminatedRound).toBe(1);

    // Resolve remaining two QFs via advanceTufRound -> 3 total winners -> 1 SF + 1 bye -> season finishes cleanly!
    const step1 = advanceTufRound(save);
    expect(step1.ok).toBe(true);
    const sfs = season!.matches.filter((m) => m.round === 'semifinal');
    expect(sfs.length).toBe(2);
    expect(sfs.some((m) => m.method === 'bye')).toBe(true);

    const step2 = advanceTufRound(save);
    expect(step2.ok).toBe(true);
    expect(season!.matches.filter((m) => m.round === 'finale').length).toBe(1);

    const step3 = advanceTufRound(save);
    expect(step3.ok).toBe(true);
    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory[0].championId).toBeTruthy();
  });

  it('4. handles double weight miss and odd-bracket bye into finale cleanly', () => {
    const { save, me } = makeRegionalCareer(1104);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();
    const rng = new Rng(1104);

    const qfs = season!.matches.filter((m) => m.round === 'quarterfinal');
    const doubleMissBout = save.bouts[qfs[0].boutId!]!;
    doubleMissBout.weighInA = { madeWeight: false, weightLb: 158, cutQuality: 0.3 };
    doubleMissBout.weighInB = { madeWeight: false, weightLb: 159, cutQuality: 0.3 };
    cancelBout(save, doubleMissBout, 'Both fighters missed weight.');

    expect(qfs[0].canceled).toBe(true);
    expect(qfs[0].winnerId).toBeNull();

    for (let i = 1; i < qfs.length; i++) {
      resolveMatchWithFakeWin(save, qfs[i].boutId!, qfs[i].fighterAId, rng);
    }

    const sfs = season!.matches.filter((m) => m.round === 'semifinal');
    expect(sfs.length).toBe(2);
    const liveSf = sfs.find((m) => m.method !== 'bye')!;
    const byeSf = sfs.find((m) => m.method === 'bye')!;
    expect(byeSf.winnerId).toBe(byeSf.fighterAId);

    resolveMatchWithFakeWin(save, liveSf.boutId!, liveSf.fighterAId, rng);
    const finale = season!.matches.find((m) => m.round === 'finale')!;
    expect(finale).toBeDefined();
    expect([finale.fighterAId, finale.fighterBId]).toContain(byeSf.winnerId!);
    expect([finale.fighterAId, finale.fighterBId]).toContain(liveSf.winnerId!);

    resolveMatchWithFakeWin(save, finale.boutId!, byeSf.winnerId!, rng);
    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory[0].championId).toBe(byeSf.winnerId);
  });

  it('5. concludes cleanly when all bouts are canceled (0 survivors) without crashing', () => {
    const { save, me } = makeRegionalCareer(1105);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();

    for (const qf of season!.matches.filter((m) => m.round === 'quarterfinal')) {
      cancelBout(save, save.bouts[qf.boutId!]!, 'Commission shut down the bout.');
    }

    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory.length).toBe(1);
    const done = save.pathways!.tufHistory[0];
    expect(done.status).toBe('completed');
    expect(done.championId).toBeNull();
    expect(done.signedFighterIds.length).toBe(0);
    expect(me.personalCoach?.id).toBe('orig-coach-1');
    expect(offerBlockReason(save, me, { eventDate: addDays(save.date, 30) })).toBeNull();
  });

  it('6. completes a normal TUF season with zero duplicate rounds and resolves draws via tiebreaker', () => {
    const { save, me } = makeRegionalCareer(1106);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();
    const rng = new Rng(1106);

    const qfs = season!.matches.filter((m) => m.round === 'quarterfinal');
    // Force a draw on QF1 to prove draws cannot stall the bracket.
    const drawBout = save.bouts[qfs[0].boutId!]!;
    const drawRes = makeFakeFightResult(drawBout, save.date, null, 'draw-majority', [
      { judgeName: 'Judge 1', rounds: [{ round: 1, a: 10, b: 9 }, { round: 2, a: 9, b: 10 }, { round: 3, a: 9, b: 9 }], totalA: 28, totalB: 28 },
    ]);
    save.history.results[drawBout.id] = drawRes;
    drawBout.status = 'completed';
    drawBout.resultId = drawBout.id;
    applyTufBoutResult(save, drawBout, drawRes, rng);
    expect(qfs[0].winnerId).toBeTruthy();

    // Calling applyTufBoutResult again is a no-op (no duplicate result).
    const firstWinner = qfs[0].winnerId;
    applyTufBoutResult(save, drawBout, drawRes, rng);
    expect(qfs[0].winnerId).toBe(firstWinner);

    for (let i = 1; i < qfs.length; i++) {
      resolveMatchWithFakeWin(save, qfs[i].boutId!, qfs[i].fighterAId, rng);
    }
    expect(season!.matches.filter((m) => m.round === 'semifinal').length).toBe(2);
    // Calling reconcile again never duplicates semifinals.
    reconcileActiveTufSeason(save, rng);
    expect(season!.matches.filter((m) => m.round === 'semifinal').length).toBe(2);

    for (const sf of season!.matches.filter((m) => m.round === 'semifinal')) {
      resolveMatchWithFakeWin(save, sf.boutId!, sf.fighterAId, rng);
    }
    expect(season!.matches.filter((m) => m.round === 'finale').length).toBe(1);

    const finale = season!.matches.find((m) => m.round === 'finale')!;
    resolveMatchWithFakeWin(save, finale.boutId!, finale.fighterAId, rng);

    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory[0].championId).toBe(finale.fighterAId);
  });

  it('7. auto-reconciles an active TUF season whose bouts disappeared or were canceled externally', () => {
    const { save, me } = makeRegionalCareer(1107);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();

    // Simulate a broken state where every bout record vanished or flipped to canceled without notifying TUF.
    for (const qf of season!.matches) {
      if (qf.boutId) {
        delete save.bouts[qf.boutId];
      }
    }

    save.date = addDays(season!.startedOn, 5);
    runTufDay(save, new Rng(1107), []);

    expect(save.pathways!.activeTuf).toBeNull();
    expect(save.pathways!.tufHistory.length).toBe(1);
    expect(save.pathways!.tufHistory[0].status).toBe('completed');
    expect(me.personalCoach?.id).toBe('orig-coach-1');
    expect(me.nextBoutId).toBeNull();
    expect(offerBlockReason(save, me, { eventDate: addDays(save.date, 30) })).toBeNull();
  });

  it('8. handles abandonWeighIn style weighIns state (without bout.weighInA/B written)', () => {
    const { save, me } = makeRegionalCareer(1108);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();

    const playerQf = season!.matches.find((m) => m.fighterAId === me.id || m.fighterBId === me.id)!;
    const oppId = playerQf.fighterAId === me.id ? playerQf.fighterBId : playerQf.fighterAId;
    const qfBout = save.bouts[playerQf.boutId!]!;

    // Simulate weigh-in abandonment before applyRuling writes bout.weighInA/B.
    save.weighIns = save.weighIns ?? {};
    save.weighIns[qfBout.id] = {
      boutId: qfBout.id,
      date: save.date,
      limitLb: 155,
      divisionLimitLb: 155,
      allowanceLb: 1,
      isChampionship: false,
      stage: 'complete',
      secondAttemptOffered: false,
      secondAttemptTaken: false,
      player: {
        fighterId: me.id,
        weightLb: 162,
        madeWeight: false,
        overBy: 7,
        outcome: 'pulled-out',
        attempt: 1,
        cutQuality: 0.15,
        wear: { neurological: 0.1, joint: 0.05, body: 0.2 },
      },
      opponent: null,
      boutStatus: 'canceled',
      catchweightLb: null,
      purseForfeitPct: 0,
      forfeitAmount: 0,
      ineligible: [me.id],
      rulingText: 'Could not complete the cut.',
      mediaLine: null,
      log: ['Pulled out of the weight cut.'],
    };
    cancelBout(save, qfBout, 'Cut abandoned before stepping on the scale.');

    expect(playerQf.winnerId).toBe(oppId);
    expect(playerQf.method).toBe('forfeit (missed weight)');
    expect(me.nextBoutId).toBeNull();
  });
});
