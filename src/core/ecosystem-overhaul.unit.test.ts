import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SnapshotFile } from './data/snapshot';
import { PFL_ACTIVE_DIVISIONS, PFL_SEED_ROSTER } from './data/pfl-roster';
import { ICE_CAGE_PROMOTION_ID, PFL_PROMOTION_ID, promotionCardLayout } from './config/regional';
import { Rng } from './rng';
import { addDays, daysBetween } from './types/common';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import {
  AI_DIRECT_CALL_UP_THRESHOLD,
  CALL_UP_THRESHOLD,
  circuitRoster,
  orderRegionalCard,
  promotionConfig,
  regionalStandings,
  transferFighterBetweenPromotions,
} from './world/regional';
import { answerQuestion, createSession } from './world/presser';
import { advance, simulateCardBout } from './world/tick';
import { createDefaultFighterDraft, toCreateFighterInput, updateDraftDivisionOrBuild } from '../ui/CreateFighterForm';
import { evaluateDwcsEligibility, evaluateTufEligibility } from './world/pathways';

const snap = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeIceCageRookie(seed = 9001) {
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({ firstName: 'Olli', lastName: 'Rookie', divisionId: 'lightweight', careerStart: 'regional', age: 21 }),
    { build: 'balanced' }
  );
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snap.meta.snapshotDate);
  f.record = { wins: 0, losses: 0, draws: 0, noContests: 0 };
  f.winStreak = 0;
  f.lossStreak = 0;
  f.popularity = 8;
  f.ratings = { striking: 44, grappling: 44, wrestling: 44, submissions: 44, cardio: 46, durability: 45 };
  const { save } = createNewGame(snap, {
    saveName: 'Ecosystem Test',
    seed,
    mode: 'fighter',
    createdFighter: f,
    regionalPromotionId: ICE_CAGE_PROMOTION_ID,
  });
  const me = save.fighters[save.player.fighterId!];
  return { save, me };
}

describe('PFL and multi-org ecosystem overhaul', () => {
  it('seeds PFL with zero snapshot duplicates across men and women divisions', () => {
    const snapNames = new Set(snap.fighters.map((f) => f.name.trim().toLowerCase()));
    const dupes = PFL_SEED_ROSTER.filter((p) => snapNames.has(p.name.trim().toLowerCase()));
    expect(dupes).toEqual([]);

    const { save } = makeIceCageRookie(9101);
    expect(save.regional?.circuits[PFL_PROMOTION_ID]).toBeTruthy();
    for (const divId of PFL_ACTIVE_DIVISIONS) {
      const roster = circuitRoster(save, PFL_PROMOTION_ID, divId);
      expect(roster.length).toBeGreaterThanOrEqual(10);
      const standings = regionalStandings(save, PFL_PROMOTION_ID, divId);
      expect(standings.championId).toBeTruthy();
      expect(standings.entries.length).toBeGreaterThan(0);
    }
    const pflEvents = Object.values(save.events).filter((e) => e.promotionId === PFL_PROMOTION_ID && e.status === 'announced');
    expect(pflEvents.length).toBeGreaterThanOrEqual(2);
  });

  it('builds Ice Cage cards up to 16 bouts (8 prelim + 8 main) ordered strictly by merit', () => {
    const layout = promotionCardLayout(promotionConfig(ICE_CAGE_PROMOTION_ID));
    expect(layout).toEqual({ total: 16, main: 8, prelim: 8 });

    const { save, me } = makeIceCageRookie(9102);
    // Advance until an Ice Cage card is booked inside the booking window.
    advance(save, { mode: 'month', stopOnDecision: false });
    const icEvents = Object.values(save.events)
      .filter((e) => e.promotionId === ICE_CAGE_PROMOTION_ID && e.boutIds.length >= 12)
      .sort((a, b) => b.boutIds.length - a.boutIds.length);
    expect(icEvents.length).toBeGreaterThan(0);
    const ev = icEvents[0];
    expect(ev.plannedBouts).toBe(16);
    expect(ev.plannedMain).toBe(8);
    expect(ev.plannedPrelim).toBe(8);
    expect(ev.boutIds.length).toBeLessThanOrEqual(16);

    const uniqueFighters = new Set<string>();
    for (const bid of ev.boutIds) {
      const b = save.bouts[bid];
      expect(uniqueFighters.has(b.fighterAId)).toBe(false);
      expect(uniqueFighters.has(b.fighterBId)).toBe(false);
      uniqueFighters.add(b.fighterAId);
      uniqueFighters.add(b.fighterBId);
    }

    // Re-order with rookie player vs another rookie added to verify no forced Main Event bias.
    const rookieOpp = circuitRoster(save, ICE_CAGE_PROMOTION_ID, 'lightweight').find((f) => f.id !== me.id)!;
    const rookieBoutId = 'bout-rookie-merit-check';
    save.bouts[rookieBoutId] = {
      id: rookieBoutId,
      eventId: ev.id,
      date: ev.date,
      fighterAId: me.id,
      fighterBId: rookieOpp.id,
      divisionId: 'lightweight',
      contractedWeightLb: 155,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      isMainEvent: false,
      isCoMain: false,
      cardSegment: 'main',
      boutOrder: 1,
      isCatchweight: false,
      status: 'scheduled',
      resultId: null,
      bookedOn: save.date,
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 1500, win: 1500 },
      purseB: { show: 1500, win: 1500 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'merit test',
      bookingKind: 'regional',
      regionalTitle: false,
    };
    rookieOpp.record = { wins: 0, losses: 0, draws: 0, noContests: 0 };
    rookieOpp.ratings = { striking: 44, grappling: 44, wrestling: 44, submissions: 44, cardio: 44, durability: 44 };
    if (rookieOpp.fame) rookieOpp.fame.recognition = 4;
    if (me.fame) me.fame.recognition = 4;
    ev.boutIds.push(rookieBoutId);
    orderRegionalCard(save, ev);
    expect(save.bouts[rookieBoutId].isMainEvent).toBe(false);
    expect(save.bouts[rookieBoutId].cardSegment).toBe('prelim');
  });

  it('steps through an entire event card bout by bout without skipping ahead', () => {
    const { save } = makeIceCageRookie(9103);
    advance(save, { mode: 'month', stopOnDecision: false });
    const ev = Object.values(save.events).find(
      (e) => e.promotionId && e.status === 'announced' && e.boutIds.filter((id) => save.bouts[id]?.status === 'scheduled').length >= 3
    )!;
    expect(ev).toBeTruthy();
    const ordered = ev.boutIds
      .map((id) => save.bouts[id])
      .filter((b) => b && b.status === 'scheduled')
      .sort((a, b) => a.boutOrder - b.boutOrder);
    expect(ordered.length).toBeGreaterThanOrEqual(3);

    // Advance save date to fight night before stepping the card.
    save.date = ev.date;

    // Step opening bout only.
    const first = simulateCardBout(save, ordered[0].id);
    expect(first).toBeTruthy();
    expect(save.bouts[ordered[0].id].status).toBe('completed');
    expect(save.bouts[ordered[1].id].status).toBe('scheduled');
    expect(ev.status).not.toBe('completed');

    // Step remaining bouts through to main event.
    for (let i = 1; i < ordered.length - 1; i++) {
      simulateCardBout(save, ordered[i].id);
      expect(ev.status).not.toBe('completed');
    }
    simulateCardBout(save, ordered[ordered.length - 1].id);
    expect(ev.status).toBe('completed');
  });

  it('never asks debut questions for title fights and supports arrogant and provocative tones', () => {
    const { save, me } = makeIceCageRookie(9104);
    const opp = circuitRoster(save, ICE_CAGE_PROMOTION_ID, 'lightweight').find((f) => f.id !== me.id)!;
    const ev = Object.values(save.events).find((e) => e.promotionId === ICE_CAGE_PROMOTION_ID)!;
    const boutId = 'bout-title-presser';
    save.bouts[boutId] = {
      id: boutId,
      eventId: ev.id,
      date: addDays(save.date, 3),
      fighterAId: me.id,
      fighterBId: opp.id,
      divisionId: 'lightweight',
      contractedWeightLb: 155,
      scheduledRounds: 5,
      isTitleFight: true,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      isMainEvent: true,
      isCoMain: false,
      cardSegment: 'main',
      boutOrder: 10,
      isCatchweight: false,
      status: 'scheduled',
      resultId: null,
      bookedOn: save.date,
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 5000, win: 5000 },
      purseB: { show: 5000, win: 5000 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'title test',
      regionalTitle: true,
    };
    const presser = createSession(save, boutId, 'press-conference', new Rng(9104))!;
    expect(presser).toBeTruthy();
    expect(presser.questions.length).toBeGreaterThanOrEqual(3);
    expect(presser.questions.some((q) => q.id === 'q-pro-debut-nerves')).toBe(false);
    expect(presser.questions.some((item) => item.answers.some((o) => o.tone === 'arrogant' || o.tone === 'provocative'))).toBe(true);
    const q = presser.questions[0];
    const chosen = q.answers[0];
    const note = answerQuestion(save, presser.id, q.id, chosen.key, new Rng(9105));
    expect(note).toBeTruthy();
    expect(presser.questions[0].selectedKey).toBe(chosen.key);
  });

  it('tracks promotionHistory and removes departed fighters from old rankings cleanly', () => {
    const { save } = makeIceCageRookie(9106);
    const fighter = circuitRoster(save, PFL_PROMOTION_ID, 'lightweight').find(
      (f) => regionalStandings(save, PFL_PROMOTION_ID, 'lightweight').championId !== f.id
    )!;
    const oldHistoryLen = fighter.promotionHistory?.length ?? 0;
    const cw = promotionConfig('rp-cage-warriors')!;
    const ok = transferFighterBetweenPromotions(save, fighter, cw, 'test transfer', new Rng(9106));
    expect(ok).toBe(true);
    expect(fighter.circuit).toBe('rp-cage-warriors');
    expect(fighter.promotionHistory?.length).toBe(oldHistoryLen + 1);
    expect(regionalStandings(save, PFL_PROMOTION_ID, 'lightweight').entries.some((e) => e.fighterId === fighter.id)).toBe(false);
    expect(regionalStandings(save, 'rp-cage-warriors', 'lightweight').entries.some((e) => e.fighterId === fighter.id) || circuitRoster(save, 'rp-cage-warriors', 'lightweight').some((f) => f.id === fighter.id)).toBe(true);
  });

  it('keeps direct UFC signing harder than TUF and DWCS entry', () => {
    const { save, me } = makeIceCageRookie(9107);
    expect(CALL_UP_THRESHOLD).toBeGreaterThanOrEqual(90);
    expect(AI_DIRECT_CALL_UP_THRESHOLD).toBeLessThan(CALL_UP_THRESHOLD);
    me.circuit = 'rp-cage-warriors';
    me.record = { wins: 8, losses: 1, draws: 0, noContests: 0 };
    me.methods = { koWins: 5, subWins: 1, decWins: 2, koLosses: 0, subLosses: 0, decLosses: 1 };
    me.winStreak = 4;
    me.ratings = { striking: 66, grappling: 63, wrestling: 63, submissions: 60, cardio: 68, durability: 66 };
    me.pot = 82;
    expect(evaluateDwcsEligibility(save, me).eligible || evaluateTufEligibility(save, me).eligible).toBe(true);
  });

  it('simulates 3 game years keeping all orgs active with AI call-ups, cuts, and transfers', () => {
    const { save } = makeIceCageRookie(9108);
    const startDate = save.date;
    for (let i = 0; i < 36; i++) {
      advance(save, { mode: 'month', stopOnDecision: false });
    }
    expect(daysBetween(startDate, save.date)).toBeGreaterThanOrEqual(1000);

    // Every featured org stays populated and scheduled.
    for (const promoId of [PFL_PROMOTION_ID, ICE_CAGE_PROMOTION_ID, 'rp-cage-warriors', 'rp-lfa', 'rp-ksw']) {
      const divs = save.regional?.circuits[promoId]?.divisions ?? [];
      expect(divs.length).toBeGreaterThan(0);
      for (const divId of divs) {
        expect(circuitRoster(save, promoId, divId).length).toBeGreaterThanOrEqual(8);
      }
      const completed = Object.values(save.events).filter((e) => e.promotionId === promoId && e.status === 'completed');
      expect(completed.length).toBeGreaterThan(0);
    }

    // AI promotions reached the UFC across the world.
    expect((save.regional?.graduates.length ?? 0)).toBeGreaterThan(0);

    // Transfers and releases recorded promotionHistory without dual-org membership.
    const moved = Object.values(save.fighters).filter((f) => (f.promotionHistory?.length ?? 0) >= 2);
    expect(moved.length).toBeGreaterThan(0);

    // Verify no fighter appears in two organizations' active rankings simultaneously.
    for (const [promoId, circuit] of Object.entries(save.regional?.circuits ?? {})) {
      for (const divId of circuit.divisions) {
        const st = regionalStandings(save, promoId, divId);
        for (const e of st.entries) {
          const f = save.fighters[e.fighterId];
          expect(f.circuit).toBe(promoId);
        }
      }
    }
  }, 180000);
});
