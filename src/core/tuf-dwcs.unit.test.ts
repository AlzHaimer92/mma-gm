import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { addDays } from './types/common';
import { SAVE_SCHEMA_VERSION } from './types/save';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { offerBlockReason } from './world/availability';
import { resolvePlayerDecision } from './world/decisions';
import './world/decision-handlers';
import { migrateSave } from './save/migrate';
import { advance, simulatePlayerBout } from './world/tick';
import {
  acceptDwcsInvite,
  assignSparringPartners,
  buildCoachWeeklyPlan,
  concludeTufSeason,
  declineDwcsInvite,
  ensurePathwaysState,
  evaluateDanaWhiteDecision,
  evaluateDwcsEligibility,
  evaluateTufEligibility,
  pickTufCoaches,
  runTufDay,
  sendDwcsInvite,
  sendTufInvite,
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

function makeRegionalCareer(seed = 1337) {
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({ firstName: 'Mikko', lastName: 'Prospect', divisionId: 'lightweight', careerStart: 'regional', age: 23 }),
    { build: 'balanced' }
  );
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snapshot.meta.snapshotDate);
  const { save } = createNewGame(snapshot, {
    saveName: 'TUF/DWCS Test',
    seed,
    mode: 'fighter',
    createdFighter: f,
    regionalPromotionId: 'rp-ice-cage',
  });
  const me = save.fighters[save.player.fighterId!];
  // Set regional pro state (not amateur).
  me.circuit = 'rp-ice-cage';
  me.record = { wins: 6, losses: 1, draws: 0, noContests: 0 };
  me.methods = { koWins: 3, subWins: 2, decWins: 1, koLosses: 0, subLosses: 0, decLosses: 1 };
  me.winStreak = 4;
  me.ratings = { striking: 66, grappling: 64, wrestling: 65, submissions: 63, cardio: 70, durability: 68 };
  me.pot = 82;
  me.popularity = 32;
  me.injuries = [];
  if (save.regional) save.regional.turnsProOn = null;
  ensurePathwaysState(save);
  return { save, me };
}

describe('TUF & DWCS comprehensive overhaul', () => {
  it('1. enforces TUF invite eligibility and supports inbox accept/decline', () => {
    const { save, me } = makeRegionalCareer(101);
    const rng = new Rng(101);

    // Amateur cannot be invited.
    me.circuit = 'rp-ice-cage:am';
    expect(evaluateTufEligibility(save, me).eligible).toBe(false);
    expect(sendTufInvite(save, me, rng)).toBeNull();

    // Green prospect with 1 win cannot be invited.
    me.circuit = 'rp-ice-cage';
    me.record = { wins: 1, losses: 0, draws: 0, noContests: 0 };
    me.winStreak = 1;
    expect(evaluateTufEligibility(save, me).eligible).toBe(false);

    // Strong regional pro qualifies and receives an inbox invite.
    me.record = { wins: 6, losses: 1, draws: 0, noContests: 0 };
    me.winStreak = 4;
    expect(evaluateTufEligibility(save, me).eligible).toBe(true);
    const inv = sendTufInvite(save, me, rng, { durationWeeks: 8 });
    expect(inv).not.toBeNull();
    expect(save.pathways!.pendingTufInvite?.status).toBe('pending');
    expect(inv!.messageId).toBeTruthy();

    // Decline via inbox decision handler sets cooldown cleanly.
    const declined = resolvePlayerDecision(save, { messageId: inv!.messageId!, choiceKey: 'tuf-decline' }, rng);
    expect(declined.ok).toBe(true);
    expect(save.pathways!.pendingTufInvite).toBeNull();
    expect(save.pathways!.tufCooldownUntil).toBeTruthy();

    // Reset cooldown and accept via inbox decision handler.
    save.pathways!.tufCooldownUntil = null;
    const inv2 = sendTufInvite(save, me, rng, { durationWeeks: 8 });
    expect(inv2).not.toBeNull();
    const accepted = resolvePlayerDecision(save, { messageId: inv2!.messageId!, choiceKey: 'tuf-accept' }, rng);
    expect(accepted.ok).toBe(true);
    expect(save.pathways!.activeTuf).not.toBeNull();
    expect(save.pathways!.activeTuf!.durationWeeks).toBe(8);
  });

  it('2. enforces DWCS invite eligibility and supports inbox accept/decline', () => {
    const { save, me } = makeRegionalCareer(202);
    const rng = new Rng(202);

    // Already on UFC roster cannot be invited.
    me.circuit = null;
    expect(evaluateDwcsEligibility(save, me).eligible).toBe(false);

    // Back to regional with low streak -> ineligible.
    me.circuit = 'rp-ice-cage';
    me.record = { wins: 6, losses: 1, draws: 0, noContests: 0 };
    me.winStreak = 1;
    expect(evaluateDwcsEligibility(save, me).eligible).toBe(false);

    // Proven regional run (9-1, 5-fight streak) earns DWCS consideration & accepts via inbox.
    me.record = { wins: 9, losses: 1, draws: 0, noContests: 0 };
    me.winStreak = 5;
    me.methods.koWins = 5;
    me.methods.subWins = 2;
    expect(evaluateDwcsEligibility(save, me).eligible).toBe(true);
    const inv = sendDwcsInvite(save, me, rng, { daysOut: 28 });
    expect(inv).not.toBeNull();
    expect(inv!.opponentId).not.toBe(me.id);

    const declined = declineDwcsInvite(save, me.id);
    expect(declined.ok).toBe(true);
    expect(save.pathways!.dwcsCooldownUntil).toBeTruthy();

    save.pathways!.dwcsCooldownUntil = null;
    const inv2 = sendDwcsInvite(save, me, rng, { daysOut: 28 });
    expect(inv2).not.toBeNull();
    const accepted = resolvePlayerDecision(save, { messageId: inv2!.messageId!, choiceKey: 'dwcs-accept' }, rng);
    expect(accepted.ok).toBe(true);
    expect(save.pathways!.activeDwcs).not.toBeNull();
    expect(save.contracts[me.contractId!]?.contractKind).toBe('dwcs');
  });

  it('3. progresses TUF across multiple calendar weeks (never in one day)', () => {
    const { save, me } = makeRegionalCareer(303);
    const season = startTufSeason(save, me, { durationWeeks: 8 });
    expect(season).not.toBeNull();
    expect(season!.durationWeeks).toBe(8);
    expect(season!.endDate).toBe(addDays(season!.startedOn, 56));
    expect(season!.matches.every((m) => Boolean(m.date && m.date > season!.startedOn))).toBe(true);

    const rng = new Rng(303);
    const headlines: string[] = [];
    // Advance 10 real days: season must still be active and accumulating house life/training.
    for (let d = 1; d <= 10; d++) {
      save.date = addDays(season!.startedOn, d);
      runTufDay(save, rng, headlines);
    }
    expect(save.pathways!.activeTuf).not.toBeNull();
    expect(season!.status).toBe('active');
    expect(season!.currentWeek).toBe(2);
    expect((season!.houseLog?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect((season!.coachFeedback?.length ?? 0)).toBeGreaterThanOrEqual(2);
  });

  it('4. blocks external offers under TUF and DWCS exclusivity contracts', () => {
    const { save, me } = makeRegionalCareer(404);
    const regionalContractId = me.contractId;
    const season = startTufSeason(save, me, { durationWeeks: 8 });
    expect(season).not.toBeNull();

    const blockTuf = offerBlockReason(save, me, { eventDate: addDays(save.date, 30) });
    expect(blockTuf).toBe('tuf-contract');
    expect(save.contracts[me.contractId!]?.contractKind).toBe('tuf');
    expect(season!.savedPreviousContractId).toBe(regionalContractId);

    // DWCS contract also blocks external offers.
    const { save: save2, me: me2 } = makeRegionalCareer(405);
    const inv = sendDwcsInvite(save2, me2, new Rng(405), { daysOut: 28, force: true });
    expect(inv).not.toBeNull();
    acceptDwcsInvite(save2, me2.id);
    expect(offerBlockReason(save2, me2, { eventDate: addDays(save2.date, 40) })).toBe('dwcs-contract');
  });

  it('5. picks real UFC fighters as coaches without duplicates and restores permanent coach afterward', () => {
    const { save, me } = makeRegionalCareer(505);
    const fighterCountBefore = Object.keys(save.fighters).length;
    const originalCoach = {
      id: 'perm-coach-1',
      name: 'Permanent Coach',
      specialty: 'striking' as const,
      level: 72,
      experienceYears: 12,
      monthlyFee: 1500,
      affiliatedGymId: null,
      hiredOn: save.date,
      monthsTogether: 6,
      synergy: 64,
      summary: 'Original permanent head coach.',
    };
    me.personalCoach = { ...originalCoach };

    const coaches = pickTufCoaches(save, me.divisionId, new Rng(505));
    expect(coaches.teamACoachId).toBeTruthy();
    expect(coaches.teamBCoachId).toBeTruthy();
    expect(coaches.teamACoachId).not.toBe(coaches.teamBCoachId);
    expect(save.fighters[coaches.teamACoachId!].circuit ?? null).toBeNull();
    expect(save.fighters[coaches.teamBCoachId!].circuit ?? null).toBeNull();
    // Zero duplicated fighters created!
    expect(Object.keys(save.fighters).length).toBe(fighterCountBefore);

    const season = startTufSeason(save, me, { durationWeeks: 8, coaches, playerTeam: 'A' });
    expect(season).not.toBeNull();
    expect(me.personalCoach?.name).toBe(coaches.teamACoach);
    expect(me.personalCoach?.id).not.toBe(originalCoach.id);

    concludeTufSeason(save, season!, new Rng(505));
    expect(me.personalCoach?.id).toBe(originalCoach.id);
    expect(me.personalCoach?.name).toBe(originalCoach.name);
    expect(me.personalCoach?.synergy).toBe(originalCoach.synergy);
  });

  it('6. generates coach-planned weekly training schedules and rotates same-team sparring partners', () => {
    const { save, me } = makeRegionalCareer(606);
    const season = startTufSeason(save, me, { durationWeeks: 8 });
    expect(season).not.toBeNull();

    const team = season!.playerTeam ?? 'A';
    const plan = buildCoachWeeklyPlan(season!, team, 1, save.date, addDays(save.date, 6), false);
    expect(plan).toHaveLength(7);
    expect(plan.find((s) => s.date === addDays(save.date, 5))?.category).toBe('weigh-in');
    expect(plan.find((s) => s.date === addDays(save.date, 6))?.category).toBe('fight-day');

    assignSparringPartners(save, season!, 1);
    const p1 = season!.participants.find((p) => p.fighterId === me.id)!;
    const partner1 = p1.sparringPartnerId;
    expect(partner1).toBeTruthy();
    expect(season!.participants.find((p) => p.fighterId === partner1)?.team).toBe(team);

    assignSparringPartners(save, season!, 2);
    const partner2 = p1.sparringPartnerId;
    expect(partner2).toBeTruthy();
    expect(partner2).not.toBe(partner1);
  });

  it('7. & 8. runs real fight-engine TUF bouts and evaluates finale contracts selectively', () => {
    const { save, me } = makeRegionalCareer(707);
    const season = startTufSeason(save, me, { durationWeeks: 4 });
    expect(season).not.toBeNull();

    const playerQf = season!.matches.find((m) => m.fighterAId === me.id || m.fighterBId === me.id)!;
    expect(playerQf.boutId).toBeTruthy();
    save.date = playerQf.date!;

    // Simulate using the REAL fight engine!
    const result = simulatePlayerBout(save, playerQf.boutId!, []);
    expect(result.events.length).toBeGreaterThan(0);
    expect(result.boutId).toBe(playerQf.boutId);
    expect(playerQf.winnerId).toBeTruthy();
    expect(playerQf.summary).toBeTruthy();

    // Advance calendar to resolve remaining rounds and finish the season.
    const report = advance(save, { mode: 'to-fight', maxDays: 60, stopOnDecision: false });
    void report;
    // Complete any remaining active season cleanly so finale evaluation runs.
    if (save.pathways!.activeTuf) {
      concludeTufSeason(save, save.pathways!.activeTuf, new Rng(707));
    }
    expect(save.pathways!.tufHistory.length).toBe(1);
    const completed = save.pathways!.tufHistory[0];
    expect(completed.contractDecisions?.length).toBe(completed.participants.length);
    // Not every participant receives a UFC contract!
    expect(completed.signedFighterIds.length).toBeLessThan(completed.participants.length);
  });

  it('9. runs DWCS bout on the real engine and enforces non-guaranteed Dana White decisions', () => {
    const { save, me } = makeRegionalCareer(808);
    const rng = new Rng(808);

    // Safe point win does NOT guarantee a contract.
    const safeWin = evaluateDanaWhiteDecision(
      me,
      null,
      { won: true, finished: false, excitementScore: 44, activityScore: 42 },
      rng
    );
    expect(safeWin.contractEarned).toBe(false);
    expect(safeWin.breakdown.length).toBe(7);
    expect(safeWin.danaQuote.length).toBeGreaterThan(10);

    // Emphatic early finish earns a contract.
    const finishWin = evaluateDanaWhiteDecision(
      me,
      null,
      { won: true, finished: true, endRound: 1, excitementScore: 86, activityScore: 84 },
      rng
    );
    expect(finishWin.contractEarned).toBe(true);

    // Real DWCS bout resolves through simulatePlayerBout & produces history entry.
    me.record = { wins: 9, losses: 1, draws: 0, noContests: 0 };
    me.methods = { koWins: 5, subWins: 2, decWins: 2, koLosses: 0, subLosses: 0, decLosses: 1 };
    me.winStreak = 5;
    const prevContractId = me.contractId;
    const inv = sendDwcsInvite(save, me, rng, { daysOut: 21 });
    expect(inv).not.toBeNull();
    acceptDwcsInvite(save, me.id);
    const booking = save.pathways!.activeDwcs!;
    save.date = booking.date;
    const boutRes = simulatePlayerBout(save, booking.boutId, []);
    expect(boutRes.events.length).toBeGreaterThan(0);
    expect(save.pathways!.activeDwcs).toBeNull();
    expect(save.pathways!.dwcsHistory.length).toBe(1);
    const hist = save.pathways!.dwcsHistory[0];
    expect(hist.decisionBreakdown?.length).toBe(7);
    if (!hist.contractEarned) {
      // Regional contract restored cleanly when passed over!
      expect(me.circuit).toBe('rp-ice-cage');
      expect(me.contractId).toBe(prevContractId);
    } else {
      expect(me.circuit).toBeNull();
    }
  });

  it('10. migrates older saves cleanly to schema v27 and preserves TUF/DWCS state on round-trip', () => {
    const { save, me } = makeRegionalCareer(909);
    const legacy = JSON.parse(JSON.stringify(save)) as typeof save;
    legacy.schemaVersion = 26;
    delete legacy.pathways;
    const migrated = migrateSave(legacy);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.pathways).toBeDefined();
    expect(migrated.pathways!.pendingTufInvite).toBeNull();
    expect(migrated.pathways!.pendingDwcsInvite).toBeNull();

    // Active TUF season survives JSON save/load round-trip.
    startTufSeason(save, me, { durationWeeks: 8 });
    const roundTrip = JSON.parse(JSON.stringify(save)) as typeof save;
    expect(roundTrip.pathways?.activeTuf?.durationWeeks).toBe(8);
    expect(roundTrip.pathways?.activeTuf?.originalCoachBackup).toBeTruthy();
    expect(roundTrip.pathways?.activeTuf?.matches.length).toBe(4);
  });
});
