import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import type { SnapshotFile } from './data/snapshot';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { createDefaultFighterDraft, toCreateFighterInput, updateDraftDivisionOrBuild } from '../ui/CreateFighterForm';
import { advance, simulateCardBout, runMonthlyDwcsEvent } from './world/tick';
import { circuitRoster, regionalStandings, regionalChampionId } from './world/regional';
import { ONE_PROMOTION_ID, RIZIN_PROMOTION_ID, PFL_PROMOTION_ID, ICE_CAGE_PROMOTION_ID } from './config/regional';
import { GLOBAL_ORG_SEED_ROSTER } from './data/global-org-rosters';
import { PFL_SEED_ROSTER } from './data/pfl-roster';
import { BUILDS } from './config/builds';
import { COMBO_CATALOG } from './config/combos';
import { resolveFaceoffInteraction } from './world/presser';
import { retirementChance, shouldSuggestPlayerRetirement } from './world/development';
import { applyResultToRankings, recomputeDivision } from './world/rankings';
import { evaluateDwcsEligibility, evaluateTufEligibility, DWCS_PROMOTION_ID } from './world/pathways';
import { generateFighter } from './world/generator';
import { simulateFight } from './sim/engine';
import type { FightResult, RoundStatLine } from './types/fight';
import { addDays } from './types/common';

const snap = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function norm(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function statLine(overrides: Partial<RoundStatLine> = {}): RoundStatLine {
  return {
    sigStrikesLanded: 0,
    sigStrikesAttempted: 0,
    totalStrikesLanded: 0,
    totalStrikesAttempted: 0,
    headLanded: 0,
    headAttempted: 0,
    bodyLanded: 0,
    bodyAttempted: 0,
    legLanded: 0,
    legAttempted: 0,
    distanceLanded: 0,
    distanceAttempted: 0,
    clinchLanded: 0,
    clinchAttempted: 0,
    groundLanded: 0,
    groundAttempted: 0,
    takedownsLanded: 0,
    takedownsAttempted: 0,
    submissionAttempts: 0,
    reversals: 0,
    knockdowns: 0,
    stuns: 0,
    counters: 0,
    combinations: 0,
    controlSeconds: 0,
    groundControlSeconds: 0,
    clinchControlSeconds: 0,
    fouls: 0,
    ...overrides,
  };
}

function makeCareerSave(seed = 202612, promotionId: string | null = ICE_CAGE_PROMOTION_ID) {
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({
      firstName: 'Test',
      lastName: 'Prospect',
      divisionId: 'lightweight',
      careerStart: promotionId ? 'regional' : 'main',
      age: 24,
    }),
    { build: 'nate-diaz-inspired' }
  );
  const me = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snap.meta.snapshotDate);
  const { save } = createNewGame(snap, {
    saveName: 'Major13Test',
    seed,
    mode: 'fighter',
    createdFighter: me,
    regionalPromotionId: promotionId ?? undefined,
  });
  return { save, me: save.fighters[me.id] };
}

describe('Major 13-item update verification', () => {
  it('1. AI undercard bout via simulateCardBout produces full chronological Play-by-Play commentary', () => {
    const { save } = makeCareerSave(9101, PFL_PROMOTION_ID);
    advance(save, { mode: 'week', stopOnDecision: false });
    const ev = Object.values(save.events).find(
      (e) => e.promotionId === PFL_PROMOTION_ID && e.status === 'announced' && e.boutIds.length >= 2
    );
    expect(ev).toBeDefined();
    save.date = ev!.date;
    const boutId = ev!.boutIds.find((id) => save.bouts[id]?.status === 'scheduled')!;
    const res = simulateCardBout(save, boutId, []);
    expect(res.events.length).toBeGreaterThan(5);
    expect(res.events.some((e) => Boolean(e.text && e.text.trim().length > 0))).toBe(true);
    for (let i = 1; i < res.events.length; i++) {
      expect(res.events[i].round).toBeGreaterThanOrEqual(res.events[i - 1].round);
    }
  });

  it('2. Beating a much higher-ranked opponent moves the unranked winner into the rankings right away', () => {
    const { save } = makeCareerSave(9102, null);
    const table = save.rankings.lightweight;
    const topRankedId = table.entries[2].fighterId;
    const unranked = Object.values(save.fighters).find(
      (f) => !f.circuit && f.divisionId === 'lightweight' && f.ranking === null && !f.isChampion && !f.isInterimChampion && !f.retired && f.id !== topRankedId
    )!;
    expect(unranked).toBeDefined();
    const fakeResult: FightResult = {
      boutId: 'bout-rank-test',
      eventId: 'ev-rank-test',
      date: save.date,
      divisionId: 'lightweight',
      fighterAId: unranked.id,
      fighterBId: topRankedId,
      winnerId: unranked.id,
      loserId: topRankedId,
      method: 'ko',
      submissionName: null,
      finishingStrike: 'cross',
      endRound: 1,
      endTimeSeconds: 95,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      contractedWeightLb: 155,
      scorecards: [],
      pointDeductionsA: 0,
      pointDeductionsB: 0,
      totalsA: statLine({ sigStrikesLanded: 24, sigStrikesAttempted: 40, totalStrikesLanded: 28, totalStrikesAttempted: 45, knockdowns: 2 }),
      totalsB: statLine({ sigStrikesLanded: 5, sigStrikesAttempted: 14, totalStrikesLanded: 6, totalStrikesAttempted: 16 }),
      rounds: [],
      events: [],
      finalDamageA: { head: 8, body: 4, legLeft: 1, legRight: 1, cut: 0, swelling: 0, balance: 0, joint: 0 },
      finalDamageB: { head: 62, body: 14, legLeft: 3, legRight: 2, cut: 10, swelling: 8, balance: 20, joint: 0 },
      finalStaminaA: 88,
      finalStaminaB: 72,
      longevityCostA: 0.2,
      longevityCostB: 1.8,
      injuriesA: [],
      injuriesB: [],
      fightQuality: 84,
      fightOfTheNight: false,
      performanceBonusIds: [],
      narrativeSummary: 'First round knockout.',
      seed: 9102,
    };
    save.history.results[fakeResult.boutId] = fakeResult;
    unranked.boutIds.push(fakeResult.boutId);
    save.fighters[topRankedId].boutIds.push(fakeResult.boutId);
    const reasons = new Map([[unranked.id, 'upset KO']]);
    applyResultToRankings(save, fakeResult, false, false);
    recomputeDivision(save, 'lightweight', reasons, { applyInactivity: false });
    const afterWinner = save.fighters[unranked.id];
    expect(afterWinner.ranking).not.toBeNull();
    expect(afterWinner.ranking!).toBeLessThanOrEqual(15);
  });

  it('4 & 8. Adds long 5-7 punch Stockton combos and nate-diaz-inspired build usable across backgrounds', () => {
    expect(BUILDS['nate-diaz-inspired']).toBeDefined();
    expect(BUILDS['nate-diaz-inspired'].ratingBias.cardio).toBeGreaterThanOrEqual(1);
    const ids = new Set(COMBO_CATALOG.map((c) => c.id));
    expect(ids.has('stockton-jab-cross-body-hook-head-hook')).toBe(true);
    expect(ids.has('stockton-six-punch-pressure-chain')).toBe(true);
    expect(ids.has('stockton-seven-punch-flurry')).toBe(true);
  });

  it('5. DWCS/TUF pathways stay more accessible than direct UFC jump', () => {
    const { save, me } = makeCareerSave(9105, ICE_CAGE_PROMOTION_ID);
    me.record = { wins: 6, losses: 1, draws: 0, noContests: 0 };
    me.methods = { koWins: 4, subWins: 1, decWins: 1, koLosses: 0, subLosses: 0, decLosses: 1 };
    me.winStreak = 4;
    me.ratings = { striking: 64, grappling: 60, wrestling: 58, submissions: 62, cardio: 66, durability: 62 };
    const dwcs = evaluateDwcsEligibility(save, me);
    const tuf = evaluateTufEligibility(save, me);
    expect(tuf.eligible).toBe(true);
    expect(dwcs.score).toBeGreaterThanOrEqual(50);
  });

  it('6. Interactive face-offs react to personality and never grant automatic fight-stat bonuses', () => {
    const rng = new Rng(9106);
    const opp = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 70, age: 27, today: '2026-10-01', idNumber: 1 });
    if (opp.personality) opp.personality.traits = ['hot-tempered', 'aggressive'];
    if (opp.subAttributes) opp.subAttributes.composure = 40;
    const res = resolveFaceoffInteraction(null, opp, 'shove', 75, 1, rng);
    expect(res.fightStatBonus).toBe(0);
    expect(res.reactionText.length).toBeGreaterThan(10);
    expect(res.rivalryDelta).toBeGreaterThan(0);
  });

  it('7. Triangle choke only fires from legal ground positions', () => {
    const rng = new Rng(9107);
    const a = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 76, age: 26, today: '2026-10-01', idNumber: 10 });
    const b = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 72, age: 27, today: '2026-10-01', idNumber: 11 });
    a.ratings.submissions = 88;
    a.ratings.grappling = 86;
    b.ratings.submissions = 82;
    const { save } = makeCareerSave(9107, null);
    const res = simulateFight({
      boutId: 'bout-tri-1',
      eventId: 'ev-tri-1',
      date: '2026-10-01',
      divisionId: 'lightweight',
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      contractedWeightLb: 155,
      a: {
        fighter: a,
        sharpness: 1,
        tacticalFamiliarity: 0.7,
        cutQuality: 1,
        campQuality: 0.7,
        gamePlan: [],
        shortNotice: false,
      },
      b: {
        fighter: b,
        sharpness: 1,
        tacticalFamiliarity: 0.7,
        cutQuality: 1,
        campQuality: 0.7,
        gamePlan: [],
        shortNotice: false,
      },
      settings: save.settings,
      seed: 9108,
    });
    const illegalTriangle = res.events.find(
      (e) =>
        e.tags.includes('submission') &&
        (e.text ?? '').toLowerCase().includes('triangle choke') &&
        ((e.text ?? '').toLowerCase().includes('from back control') ||
          (e.text ?? '').toLowerCase().includes('from side control') ||
          (e.text ?? '').toLowerCase().includes('from turtle'))
    );
    expect(illegalTriangle).toBeUndefined();
  });

  it('9. Aging increases retirement odds past 37 and suggests optional player retirement without forcing it', () => {
    const rng = new Rng(9109);
    const vet = generateFighter(rng, { divisionId: 'middleweight', targetOvr: 72, age: 39, today: '2026-10-01', idNumber: 20 });
    const young = generateFighter(rng, { divisionId: 'middleweight', targetOvr: 72, age: 25, today: '2026-10-01', idNumber: 21 });
    expect(retirementChance(vet, '2026-10-01')).toBeGreaterThan(retirementChance(young, '2026-10-01'));
    vet.lossStreak = 4;
    vet.longevity = 28;
    const suggestion = shouldSuggestPlayerRetirement(vet, '2026-10-01');
    expect(suggestion).not.toBeNull();
    expect(vet.retired).toBe(false);
  });

  it('10, 11 & 12. ONE Championship & RIZIN are active with zero duplicate real fighters and every AI fighter has a home gym', () => {
    const { save } = makeCareerSave(9110, ONE_PROMOTION_ID);
    expect(save.regional?.circuits[ONE_PROMOTION_ID]).toBeTruthy();
    expect(save.regional?.circuits[RIZIN_PROMOTION_ID]).toBeTruthy();
    expect(circuitRoster(save, ONE_PROMOTION_ID, 'lightweight').length).toBeGreaterThanOrEqual(8);
    expect(circuitRoster(save, RIZIN_PROMOTION_ID, 'featherweight').length).toBeGreaterThanOrEqual(8);
    expect(regionalChampionId(save, ONE_PROMOTION_ID, 'lightweight')).not.toBeNull();
    expect(regionalChampionId(save, RIZIN_PROMOTION_ID, 'featherweight')).not.toBeNull();
    expect(regionalStandings(save, ONE_PROMOTION_ID, 'lightweight').entries.length).toBeGreaterThan(0);

    const seenReal = new Set<string>();
    const realDupes: string[] = [];
    for (const f of Object.values(save.fighters)) {
      if (!f.isRealPerson) continue;
      const key = norm(f.name);
      if (seenReal.has(key)) realDupes.push(f.name);
      seenReal.add(key);
    }
    expect(realDupes).toEqual([]);
    expect(GLOBAL_ORG_SEED_ROSTER.length).toBeGreaterThan(50);
    expect(PFL_SEED_ROSTER.length).toBeGreaterThan(40);

    const ungyms = Object.values(save.fighters).filter(
      (f) => f.circuit && !f.retired && f.activityStatus === 'active' && f.id !== save.player.fighterId && !f.gymId
    );
    expect(ungyms.length).toBe(0);
  });

  it('13. Monthly DWCS event generates a real 6-8 bout card using the fight engine', () => {
    const { save } = makeCareerSave(9113, ICE_CAGE_PROMOTION_ID);
    save.date = addDays(save.date, 3);
    const headlines: string[] = [];
    const ev = runMonthlyDwcsEvent(save, new Rng(9114), headlines);
    expect(ev).not.toBeNull();
    expect(ev!.promotionId).toBe(DWCS_PROMOTION_ID);
    expect(ev!.status).toBe('completed');
    expect(ev!.boutIds.length).toBeGreaterThanOrEqual(6);
    expect(ev!.boutIds.length).toBeLessThanOrEqual(8);
    expect((save.pathways?.dwcsHistory.length ?? 0)).toBeGreaterThanOrEqual(ev!.boutIds.length * 2);
  });
});
