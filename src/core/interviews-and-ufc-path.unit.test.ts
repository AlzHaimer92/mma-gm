import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import type { SnapshotFile } from './data/snapshot';
import { emptyStatLine, type FightResult } from './types/fight';
import { createNewGame } from './world/newgame';
import { buildCreatedFighter } from './world/newgame';
import {
  answerPostFightInterview,
  buildPostFightInterview,
  extractBoutFacts,
  generateAiPostFightInterview,
  isLoserInterviewEligible,
} from './world/postfight-interview';
import { CALL_UP_THRESHOLD, callUpReadiness, computeResumeQuality, TRYOUT_THRESHOLD } from './world/regional';
import {
  ensurePathwaysState,
  evaluateDanaWhiteDecision,
  evaluateDwcsEligibility,
  evaluateTufEligibility,
} from './world/pathways';
import { createDefaultFighterDraft, toCreateFighterInput, updateDraftDivisionOrBuild } from '../ui/CreateFighterForm';

const snap = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeSave(seed = 505, promoId = 'rp-ice-cage') {
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({ firstName: 'Tino', lastName: 'Prospect', divisionId: 'lightweight', careerStart: 'regional', age: 23 }),
    { build: 'balanced' }
  );
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snap.meta.snapshotDate);
  const { save } = createNewGame(snap, {
    saveName: 'Interview & UFC Path Test',
    seed,
    mode: 'fighter',
    createdFighter: f,
    regionalPromotionId: promoId,
  });
  const me = save.fighters[save.player.fighterId!];
  me.circuit = promoId;
  me.injuries = [];
  if (save.regional) save.regional.turnsProOn = null;
  ensurePathwaysState(save);
  return { save, me };
}

function makeFakeBoutAndResult(
  save: ReturnType<typeof makeSave>['save'],
  boutId: string,
  fighterAId: string,
  fighterBId: string,
  overrides: Partial<FightResult>
): FightResult {
  const eventId = Object.keys(save.events)[0];
  const zeroStats = {
    ...emptyStatLine(),
    sigStrikesAttempted: 20,
    sigStrikesLanded: 12,
    totalStrikesAttempted: 30,
    totalStrikesLanded: 18,
    headLanded: 8,
    bodyLanded: 2,
    legLanded: 2,
    takedownsAttempted: 1,
    takedownsLanded: 1,
    knockdowns: 0,
    submissionAttempts: 0,
    controlSeconds: 30,
    reversals: 0,
  };
  const zeroDmg = { head: 10, body: 4, legLeft: 2, legRight: 2, cut: 0, swelling: 2, balance: 0, joint: 0 };
  const result: FightResult = {
    boutId,
    eventId,
    date: save.date,
    fighterAId,
    fighterBId,
    winnerId: fighterAId,
    loserId: fighterBId,
    method: 'decision-unanimous',
    submissionName: null,
    finishingStrike: null,
    endRound: 3,
    endTimeSeconds: 300,
    scheduledRounds: 3,
    divisionId: 'lightweight',
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 155,
    rounds: [],
    totalsA: { ...zeroStats },
    totalsB: { ...zeroStats },
    scorecards: [
      { judgeName: 'Judge 1', rounds: [], totalA: 29, totalB: 28 },
      { judgeName: 'Judge 2', rounds: [], totalA: 29, totalB: 28 },
      { judgeName: 'Judge 3', rounds: [], totalA: 30, totalB: 27 },
    ],
    pointDeductionsA: 0,
    pointDeductionsB: 0,
    events: [],
    finalDamageA: { ...zeroDmg },
    finalDamageB: { ...zeroDmg },
    finalStaminaA: 65,
    finalStaminaB: 60,
    longevityCostA: 0.2,
    longevityCostB: 0.3,
    injuriesA: [],
    injuriesB: [],
    performanceBonusIds: [],
    fightOfTheNight: false,
    fightQuality: 66,
    narrativeSummary: 'Test bout result.',
    seed: 123,
    ...overrides,
  };
  save.bouts[boutId] = {
    id: boutId,
    eventId,
    date: save.date,
    fighterAId,
    fighterBId,
    divisionId: 'lightweight',
    contractedWeightLb: 155,
    scheduledRounds: result.scheduledRounds,
    isTitleFight: result.isTitleFight,
    isInterimTitleFight: result.isInterimTitleFight,
    titleIneligibleFighterIds: [],
    isMainEvent: false,
    isCoMain: false,
    cardSegment: 'main',
    boutOrder: 1,
    isCatchweight: false,
    status: 'completed',
    resultId: boutId,
    bookedOn: save.date,
    replacementHistory: [],
    cancelReason: null,
    purseA: { show: 2000, win: 2000 },
    purseB: { show: 2000, win: 2000 },
    weighInA: null,
    weighInB: null,
    bookingReason: 'Test bout',
  };
  save.history.results[boutId] = result;
  return result;
}

describe('Cage interview overhaul', () => {
  it('detects real fight events strictly without fabricating cuts, upsets, or quick finishes', () => {
    const { save, me } = makeSave(601);
    const opp = Object.values(save.fighters).find((f) => f.id !== me.id && f.divisionId === 'lightweight')!;
    me.ratings = { striking: 70, grappling: 70, wrestling: 70, submissions: 70, cardio: 70, durability: 70 };
    opp.ratings = { striking: 62, grappling: 62, wrestling: 62, submissions: 62, cardio: 62, durability: 62 };

    const plainDec = makeFakeBoutAndResult(save, 'b-plain', me.id, opp.id, {
      method: 'decision-unanimous',
      endRound: 3,
      scorecards: [
        { judgeName: 'J1', rounds: [], totalA: 30, totalB: 27 },
        { judgeName: 'J2', rounds: [], totalA: 30, totalB: 27 },
        { judgeName: 'J3', rounds: [], totalA: 30, totalB: 27 },
      ],
    });
    const plainFacts = extractBoutFacts(save, save.bouts['b-plain'], plainDec, me.id)!;
    expect(plainFacts.isQuickFinish).toBe(false);
    expect(plainFacts.isBloodyGrueling).toBe(false);
    expect(plainFacts.isUnderdogUpset).toBe(false);
    expect(plainFacts.scenarios).toContain('decision-win');
    expect(plainFacts.scenarios).not.toContain('ko-quick-win');
    expect(plainFacts.scenarios).not.toContain('bloody-grueling-win');
    expect(plainFacts.scenarios).not.toContain('underdog-upset-win');

    // Quick KO finish + underdog + bloody fight
    me.ratings = { striking: 60, grappling: 60, wrestling: 60, submissions: 60, cardio: 60, durability: 60 };
    opp.ratings = { striking: 72, grappling: 72, wrestling: 72, submissions: 72, cardio: 72, durability: 72 };
    const wildKo = makeFakeBoutAndResult(save, 'b-wild', me.id, opp.id, {
      method: 'ko',
      finishingStrike: 'head-kick',
      endRound: 1,
      endTimeSeconds: 52,
      finalDamageB: { head: 40, body: 5, legLeft: 0, legRight: 0, cut: 14, swelling: 10, balance: 0, joint: 0 },
    });
    const wildFacts = extractBoutFacts(save, save.bouts['b-wild'], wildKo, me.id)!;
    expect(wildFacts.isQuickFinish).toBe(true);
    expect(wildFacts.isUnderdogUpset).toBe(true);
    expect(wildFacts.isBloodyGrueling).toBe(true);
    expect(wildFacts.scenarios).toContain('ko-quick-win');
    expect(wildFacts.scenarios).toContain('underdog-upset-win');
    expect(wildFacts.scenarios).toContain('bloody-grueling-win');

    // Submission win & close war loser eligibility
    const subWin = makeFakeBoutAndResult(save, 'b-sub', me.id, opp.id, {
      method: 'submission',
      submissionName: 'rear-naked-choke',
      endRound: 2,
      endTimeSeconds: 185,
    });
    const subPrompt = buildPostFightInterview(save, save.bouts['b-sub'], subWin, me.id)!;
    expect(subPrompt.scenarios).toContain('sub-win');
    expect(subPrompt.question.toLowerCase()).toMatch(/rear naked choke|tap|submission|grappling/);

    const warLoss = makeFakeBoutAndResult(save, 'b-war', opp.id, me.id, {
      method: 'decision-split',
      endRound: 3,
      fightQuality: 82,
      finalDamageA: { head: 34, body: 14, legLeft: 4, legRight: 4, cut: 9, swelling: 12, balance: 0, joint: 0 },
      finalDamageB: { head: 32, body: 12, legLeft: 5, legRight: 5, cut: 8, swelling: 14, balance: 0, joint: 0 },
    });
    expect(isLoserInterviewEligible(save.bouts['b-war'], warLoss, save)).toBe(true);
  });

  it('avoids repeating questions across consecutive fights and applies media/sponsor/rivalry consequences', () => {
    const { save, me } = makeSave(602);
    const opp = Object.values(save.fighters).find((f) => f.id !== me.id && f.divisionId === 'lightweight')!;
    me.personality!.traits = ['showman', 'charismatic'];
    me.personality!.charisma = 82;

    const seenQuestions = new Set<string>();
    for (let i = 1; i <= 4; i++) {
      const id = `b-ko-${i}`;
      const res = makeFakeBoutAndResult(save, id, me.id, opp.id, {
        method: 'ko',
        finishingStrike: 'cross',
        endRound: 2,
        endTimeSeconds: 140,
      });
      const prompt = buildPostFightInterview(save, save.bouts[id], res, me.id)!;
      expect(prompt.personalityNote).toBeTruthy();
      expect(seenQuestions.has(prompt.questionId)).toBe(false);
      seenQuestions.add(prompt.questionId);
      const rec = answerPostFightInterview(save, id, me.id, i % 2 === 0 ? 'provocative' : 'showman');
      expect(rec).not.toBeNull();
      expect(typeof rec!.mediaDelta).toBe('number');
      expect(typeof rec!.sponsorAppealDelta).toBe('number');
      expect(rec!.opponentResponse).toBeTruthy();
    }

    // AI fighter post-fight interviews work and produce distinct stored records
    const aiOpp = Object.values(save.fighters).find((f) => f.id !== me.id && f.id !== opp.id && f.divisionId === 'lightweight')!;
    const aiBout = makeFakeBoutAndResult(save, 'b-ai-1', opp.id, aiOpp.id, {
      method: 'tko-strikes',
      endRound: 2,
      endTimeSeconds: 200,
    });
    const aiRec = generateAiPostFightInterview(save, save.bouts['b-ai-1'], aiBout, opp.id, new Rng(99));
    expect(aiRec).not.toBeNull();
    expect(aiRec!.isAi).toBe(true);
    expect(aiRec!.quote.length).toBeGreaterThan(15);
  });
});

describe('Harder, merit-based UFC entry criteria', () => {
  it('blocks early 4-0 / 5-0 regional fighters and penalizes easy wins against weak opponents', () => {
    const { save, me } = makeSave(701, 'rp-ice-cage');
    me.record = { wins: 5, losses: 0, draws: 0, noContests: 0 };
    me.methods = { koWins: 3, subWins: 1, decWins: 1, koLosses: 0, subLosses: 0, decLosses: 0 };
    me.winStreak = 5;
    me.ratings = { striking: 62, grappling: 60, wrestling: 60, submissions: 58, cardio: 64, durability: 62 };

    const earlyReadiness = callUpReadiness(save, me);
    expect(earlyReadiness.blockers.length).toBeGreaterThan(0);
    expect(earlyReadiness.score).toBeLessThan(CALL_UP_THRESHOLD);
    expect(evaluateDwcsEligibility(save, me).eligible).toBe(false);

    // Log 4 wins against weak ~44 Ovr opponents (padded record)
    const weakTemplate = Object.values(save.fighters).find((f) => f.id !== me.id)!;
    const strongTemplate = Object.values(save.fighters).find((f) => f.id !== me.id && f.id !== weakTemplate.id)!;
    weakTemplate.ratings = { striking: 44, grappling: 44, wrestling: 44, submissions: 44, cardio: 44, durability: 44 };
    weakTemplate.record = { wins: 1, losses: 5, draws: 0, noContests: 0 };
    weakTemplate.isChampion = false;
    weakTemplate.ratingHistory = [];
    strongTemplate.ratings = { striking: 66, grappling: 66, wrestling: 66, submissions: 66, cardio: 66, durability: 66 };
    strongTemplate.record = { wins: 8, losses: 1, draws: 0, noContests: 0 };
    strongTemplate.isChampion = false;
    strongTemplate.ratingHistory = [];

    me.record = { wins: 8, losses: 0, draws: 0, noContests: 0 };
    me.winStreak = 8;
    me.boutIds = [];
    for (let i = 1; i <= 4; i++) {
      makeFakeBoutAndResult(save, `weak-${i}`, me.id, weakTemplate.id, { method: 'ko', endRound: 1, endTimeSeconds: 90 });
      me.boutIds.push(`weak-${i}`);
    }
    const paddedResume = computeResumeQuality(save, me);
    const paddedReadiness = callUpReadiness(save, me);
    expect(paddedResume.easyWins).toBe(4);
    expect(paddedReadiness.blockers.some((b) => b.toLowerCase().includes('stronger'))).toBe(true);

    // Now replace with wins against strong 66 Ovr opponents on a Level 3 feeder (LFA)
    me.circuit = 'rp-lfa';
    me.boutIds = [];
    for (let i = 1; i <= 4; i++) {
      makeFakeBoutAndResult(save, `strong-${i}`, me.id, strongTemplate.id, { method: 'ko', endRound: 1, endTimeSeconds: 120 });
      me.boutIds.push(`strong-${i}`);
    }
    const strongResume = computeResumeQuality(save, me);
    const strongReadiness = callUpReadiness(save, me);
    expect(strongResume.strongWins).toBe(4);
    expect(strongReadiness.score).toBeGreaterThan(paddedReadiness.score);
    expect(evaluateTufEligibility(save, me).eligible).toBe(true);
    expect(TRYOUT_THRESHOLD).toBeGreaterThanOrEqual(72);
    expect(CALL_UP_THRESHOLD).toBeGreaterThanOrEqual(86);
  });

  it('requires convincing DWCS performances and does not auto-sign mediocre wins', () => {
    const { me } = makeSave(702, 'rp-lfa');
    me.record = { wins: 8, losses: 1, draws: 0, noContests: 0 };
    me.methods = { koWins: 5, subWins: 1, decWins: 2, koLosses: 0, subLosses: 0, decLosses: 1 };
    me.winStreak = 5;
    me.ratings = { striking: 66, grappling: 65, wrestling: 64, submissions: 62, cardio: 68, durability: 66 };

    const sluggishFinish = evaluateDanaWhiteDecision(
      me,
      null,
      { won: true, finished: true, endRound: 3, excitementScore: 52, activityScore: 48 },
      new Rng(11)
    );
    expect(sluggishFinish.contractEarned).toBe(false);

    const dominantFinish = evaluateDanaWhiteDecision(
      me,
      null,
      { won: true, finished: true, endRound: 1, excitementScore: 88, activityScore: 85 },
      new Rng(11)
    );
    expect(dominantFinish.contractEarned).toBe(true);
  });
});
