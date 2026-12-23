import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SnapshotFile } from './data/snapshot';
import { ICE_CAGE_PROMOTION_ID, PFL_PROMOTION_ID } from './config/regional';
import { addDays } from './types/common';
import type { Bout } from './types/fight';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import {
  cardSegmentLabel,
  computeBoutCardScore,
  displayEventBouts,
  getCardPlacementLabel,
  nextUnfinishedEventBout,
  openingEventBout,
  orderEventCard,
  orderedEventBouts,
} from './world/card-order';
import { circuitRoster } from './world/regional';
import { advance, resolveEvent, simulateCardBout, simulatePlayerBout } from './world/tick';
import { Rng } from './rng';
import { createDefaultFighterDraft, toCreateFighterInput, updateDraftDivisionOrBuild } from '../ui/CreateFighterForm';

const snap = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeSave(opts?: { promotionId?: string | null; seed?: number; careerStart?: 'regional' | 'main' }) {
  const seed = opts?.seed ?? 7701;
  const careerStart = opts?.careerStart ?? 'regional';
  const draft = updateDraftDivisionOrBuild(
    createDefaultFighterDraft({
      firstName: 'Mikko',
      lastName: 'Testaaja',
      divisionId: 'lightweight',
      careerStart,
      age: 20,
    }),
    { build: 'balanced' }
  );
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snap.meta.snapshotDate);
  f.record = { wins: 0, losses: 0, draws: 0, noContests: 0 };
  f.ufcRecord = { wins: 0, losses: 0, draws: 0, noContests: 0 };
  f.winStreak = 0;
  f.lossStreak = 0;
  f.popularity = 8;
  f.lastFightDate = null;
  f.ratings = { striking: 52, grappling: 50, wrestling: 48, submissions: 49, cardio: 56, durability: 54 };
  const { save } = createNewGame(snap, {
    saveName: 'Card Order Test',
    seed,
    mode: 'fighter',
    createdFighter: f,
    regionalPromotionId: careerStart === 'regional' ? (opts?.promotionId ?? ICE_CAGE_PROMOTION_ID) : undefined,
  });
  const me = save.fighters[save.player.fighterId!];
  // Give the rookie an elite ceiling (`Pot`) to verify card placement ignores ceiling.
  me.pot = 95;
  if (me.fame) {
    me.fame.recognition = 6;
    me.fame.drawingPower = 6;
    me.fame.casualInterest = 6;
    me.fame.favorability = 50;
  }
  return { save, me };
}

function makeTestBout(
  id: string,
  eventId: string,
  date: string,
  fighterAId: string,
  fighterBId: string,
  divisionId: Bout['divisionId'],
  extra?: Partial<Bout>
): Bout {
  return {
    id,
    eventId,
    date,
    divisionId,
    contractedWeightLb: 155,
    isCatchweight: false,
    fighterAId,
    fighterBId,
    isTitleFight: false,
    isInterimTitleFight: false,
    isMainEvent: false,
    isCoMain: false,
    cardSegment: 'prelim',
    boutOrder: 1,
    scheduledRounds: 3,
    status: 'scheduled',
    resultId: null,
    bookedOn: date,
    replacementHistory: [],
    cancelReason: null,
    purseA: { show: 5000, win: 5000 },
    purseB: { show: 5000, win: 5000 },
    weighInA: null,
    weighInB: null,
    titleIneligibleFighterIds: [],
    bookingReason: 'Merit test bout',
    ...extra,
  };
}

function stepEntireCard(save: ReturnType<typeof makeSave>['save'], eventId: string) {
  const ev = save.events[eventId];
  expect(ev).toBeTruthy();
  save.date = ev.date;

  const playback = orderedEventBouts(save, ev);
  expect(playback.length).toBeGreaterThanOrEqual(2);
  // Display order is strictly the reverse of playback order.
  const display = displayEventBouts(save, ev);
  expect(display.map((b) => b.id)).toEqual([...playback].reverse().map((b) => b.id));
  // Playback order is strictly ascending boutOrder.
  for (let i = 1; i < playback.length; i++) {
    expect(playback[i].boutOrder).toBeGreaterThan(playback[i - 1].boutOrder);
  }
  expect(openingEventBout(save, ev)?.id).toBe(playback[0].id);

  for (let i = 0; i < playback.length; i++) {
    const current = nextUnfinishedEventBout(save, ev);
    expect(current?.id).toBe(playback[i].id);
    expect(ev.status).not.toBe('completed');

    simulateCardBout(save, current!.id);
    expect(save.bouts[current!.id].status).toBe('completed');
    expect(save.bouts[current!.id].resultId).toBeTruthy();

    if (i < playback.length - 1) {
      expect(ev.status).not.toBe('completed');
      expect(nextUnfinishedEventBout(save, ev)?.id).toBe(playback[i + 1].id);
    } else {
      expect(ev.status).toBe('completed');
      expect(nextUnfinishedEventBout(save, ev)).toBeNull();
    }
  }
  expect(ev.contestedBoutIds?.length).toBe(playback.length);
  expect(ev.weighInBoutIds?.length).toBe(playback.length);
}

describe('Org-agnostic full-card watching and dynamic merit card placement', () => {
  it('steps full cards bout-by-bout for UFC, PFL, Ice Cage and Cage Warriors', () => {
    const { save } = makeSave({ promotionId: ICE_CAGE_PROMOTION_ID, seed: 7711 });
    advance(save, { mode: 'month', stopOnDecision: false });
    advance(save, { mode: 'month', stopOnDecision: false });

    const ufc = Object.values(save.events).find((e) => !e.promotionId && e.status === 'announced' && e.boutIds.length >= 6);
    const pfl = Object.values(save.events).find((e) => e.promotionId === PFL_PROMOTION_ID && e.status === 'announced' && e.boutIds.length >= 4);
    const iceCage = Object.values(save.events).find((e) => e.promotionId === ICE_CAGE_PROMOTION_ID && e.status === 'announced' && e.boutIds.length >= 8);
    const cw = Object.values(save.events).find((e) => e.promotionId === 'rp-cage-warriors' && e.status === 'announced' && e.boutIds.length >= 4);

    expect(ufc, 'UFC event booked').toBeTruthy();
    expect(pfl, 'PFL event booked').toBeTruthy();
    expect(iceCage, 'Ice Cage event booked').toBeTruthy();
    expect(cw, 'Cage Warriors event booked').toBeTruthy();

    // Ice Cage keeps its 16-bout max layout rule.
    expect(iceCage!.plannedBouts).toBe(16);
    expect(iceCage!.plannedMain).toBe(8);
    expect(iceCage!.plannedPrelim).toBe(8);
    expect(iceCage!.boutIds.length).toBeLessThanOrEqual(16);

    for (const ev of [ufc!, pfl!, iceCage!, cw!]) {
      stepEntireCard(save, ev.id);
    }
  });

  it('places the player bout at its real slot, pauses after it with remaining bouts scheduled, and finishes cleanly', () => {
    const { save, me } = makeSave({ promotionId: PFL_PROMOTION_ID, seed: 7722 });
    advance(save, { mode: 'month', stopOnDecision: false });
    advance(save, { mode: 'month', stopOnDecision: false });
    const ev = Object.values(save.events).find(
      (e) => e.promotionId === PFL_PROMOTION_ID && e.status === 'announced' && e.boutIds.length >= 6
    );
    expect(ev).toBeTruthy();

    const opp = circuitRoster(save, PFL_PROMOTION_ID, 'lightweight').find(
      (f) => f.id !== me.id && !ev!.boutIds.some((bid) => save.bouts[bid].fighterAId === f.id || save.bouts[bid].fighterBId === f.id)
    )!;
    expect(opp).toBeTruthy();
    opp.ratings = { striking: 52, grappling: 50, wrestling: 49, submissions: 48, cardio: 55, durability: 53 };
    opp.record = { wins: 0, losses: 0, draws: 0, noContests: 0 };
    opp.popularity = 8;
    if (opp.fame) {
      opp.fame.recognition = 6;
      opp.fame.drawingPower = 6;
      opp.fame.casualInterest = 6;
    }

    const playerBoutId = 'bout-player-pfl-slot';
    save.bouts[playerBoutId] = makeTestBout(playerBoutId, ev!.id, ev!.date, me.id, opp.id, 'lightweight');
    ev!.boutIds.push(playerBoutId);
    orderEventCard(save, ev!);

    const ordered = orderedEventBouts(save, ev!);
    const playerIdx = ordered.findIndex((b) => b.id === playerBoutId);
    expect(playerIdx).toBeGreaterThanOrEqual(0);
    // Rookie debutant starts on the preliminary card, never forced main event.
    expect(ordered[playerIdx].cardSegment).toBe('prelim');
    expect(ordered[playerIdx].isMainEvent).toBe(false);
    expect(ordered[playerIdx].isCoMain).toBe(false);
    expect(getCardPlacementLabel(save, ordered[playerIdx])).toContain('Preliminary Card');

    // Step up to the player's bout.
    save.date = ev!.date;
    for (let i = 0; i < playerIdx; i++) {
      simulateCardBout(save, ordered[i].id);
      expect(ev!.status).not.toBe('completed');
    }

    // Resolve the player's bout with resolveRemaining: false (exact FightPage multi-bout behavior).
    expect(nextUnfinishedEventBout(save, ev!)?.id).toBe(playerBoutId);
    simulatePlayerBout(save, playerBoutId, [], { resolveRemaining: false });
    expect(save.bouts[playerBoutId].status).toBe('completed');
    // Remaining bouts MUST stay scheduled and event MUST remain incomplete!
    expect(ev!.status).not.toBe('completed');
    const remainingAfterPlayer = ordered.slice(playerIdx + 1);
    expect(remainingAfterPlayer.length).toBeGreaterThan(0);
    for (const rem of remainingAfterPlayer) {
      expect(save.bouts[rem.id].status).toBe('scheduled');
    }
    expect(nextUnfinishedEventBout(save, ev!)?.id).toBe(remainingAfterPlayer[0].id);

    // Finish the rest of the card via resolveEvent (simulates leaving mid-event & advancing time)
    // and verify previously completed bouts are preserved in contestedBoutIds.
    resolveEvent(save, ev!.id, new Rng(1234));
    expect(ev!.status).toBe('completed');
    expect(ev!.contestedBoutIds?.length).toBe(ordered.length);
    expect(ev!.contestedBoutIds).toContain(playerBoutId);
  });

  it('places high-Pot young debutants on Prelims / Early Prelims in UFC and lifts them with real career merit', () => {
    const { save, me } = makeSave({ careerStart: 'main', seed: 7733 });
    advance(save, { mode: 'month', stopOnDecision: false });
    const ufc = Object.values(save.events).find(
      (e) => !e.promotionId && e.status === 'announced' && e.boutIds.length >= 10
    );
    expect(ufc).toBeTruthy();

    const bookedIds = new Set(ufc!.boutIds.flatMap((bid) => [save.bouts[bid].fighterAId, save.bouts[bid].fighterBId]));
    const opp = Object.values(save.fighters).find(
      (f) => !f.circuit && !f.retired && f.id !== me.id && f.divisionId === 'lightweight' && !bookedIds.has(f.id) && f.ranking === null
    )!;
    expect(opp).toBeTruthy();
    opp.ufcRecord = { wins: 0, losses: 0, draws: 0, noContests: 0 };
    opp.record = { wins: 1, losses: 0, draws: 0, noContests: 0 };
    opp.winStreak = 1;
    opp.popularity = 10;
    opp.ratings = { striking: 55, grappling: 54, wrestling: 52, submissions: 53, cardio: 58, durability: 56 };
    if (opp.fame) {
      opp.fame.recognition = 8;
      opp.fame.drawingPower = 8;
      opp.fame.casualInterest = 8;
    }

    const bid = 'bout-ufc-rookie-progression';
    save.bouts[bid] = makeTestBout(bid, ufc!.id, ufc!.date, me.id, opp.id, 'lightweight');
    ufc!.boutIds.push(bid);
    orderEventCard(save, ufc!);

    // Phase 1: High-Pot (95) rookie with low Ovr starts on early-prelim or prelim.
    const debutScore = computeBoutCardScore(save, ufc!, save.bouts[bid]);
    expect(['early-prelim', 'prelim']).toContain(save.bouts[bid].cardSegment);
    expect(save.bouts[bid].isMainEvent).toBe(false);
    expect(save.bouts[bid].isCoMain).toBe(false);
    if (save.bouts[bid].cardSegment === 'early-prelim') {
      expect(cardSegmentLabel(save.bouts[bid])).toBe('Early Prelims');
    }

    // Phase 2: Rising contender (higher Ovr, 5-fight win streak, finishes, top-12 rank, fame) climbs to main card!
    me.ratings = { striking: 82, grappling: 79, wrestling: 78, submissions: 78, cardio: 84, durability: 82 };
    me.record = { wins: 10, losses: 1, draws: 0, noContests: 0 };
    me.ufcRecord = { wins: 5, losses: 0, draws: 0, noContests: 0 };
    me.winStreak = 5;
    me.lossStreak = 0;
    me.methods.koWins = 6;
    me.methods.subWins = 2;
    me.ranking = 9;
    me.popularity = 62;
    if (me.fame) {
      me.fame.recognition = 64;
      me.fame.drawingPower = 60;
      me.fame.casualInterest = 58;
    }
    me.lastFightDate = addDays(ufc!.date, -90);
    opp.ranking = 8;
    opp.ratings = { striking: 81, grappling: 80, wrestling: 79, submissions: 78, cardio: 82, durability: 80 };
    opp.winStreak = 3;
    opp.popularity = 55;
    if (opp.fame) {
      opp.fame.recognition = 58;
      opp.fame.drawingPower = 54;
      opp.fame.casualInterest = 52;
    }
    orderEventCard(save, ufc!);
    const contenderScore = computeBoutCardScore(save, ufc!, save.bouts[bid]);
    expect(contenderScore).toBeGreaterThan(debutScore + 180);
    // Top-10 surging contender breaks above unranked prelims; pushing to elite Top-4 star locks onto Main Card / Co-Main.
    me.ranking = 3;
    me.ratings = { striking: 88, grappling: 84, wrestling: 83, submissions: 82, cardio: 88, durability: 86 };
    me.winStreak = 7;
    me.popularity = 82;
    if (me.fame) {
      me.fame.recognition = 84;
      me.fame.drawingPower = 82;
      me.fame.casualInterest = 80;
    }
    opp.ranking = 4;
    opp.ratings = { striking: 86, grappling: 83, wrestling: 82, submissions: 81, cardio: 85, durability: 84 };
    opp.popularity = 76;
    if (opp.fame) {
      opp.fame.recognition = 78;
      opp.fame.drawingPower = 74;
      opp.fame.casualInterest = 72;
    }
    orderEventCard(save, ufc!);
    expect(save.bouts[bid].cardSegment).toBe('main');
    const starScore = computeBoutCardScore(save, ufc!, save.bouts[bid]);
    expect(starScore).toBeGreaterThan(contenderScore);

    // Phase 3: Loss streak + long layoff (> 1 year) pushes placement down significantly.
    me.winStreak = 0;
    me.lossStreak = 4;
    me.lastFightDate = addDays(ufc!.date, -450);
    me.ranking = null;
    me.popularity = 25;
    if (me.fame) {
      me.fame.recognition = 26;
      me.fame.drawingPower = 22;
      me.fame.casualInterest = 20;
    }
    const slumpedScore = computeBoutCardScore(save, ufc!, save.bouts[bid]);
    expect(slumpedScore).toBeLessThan(starScore - 150);

    // Phase 4: Title fight lands in Main Event / Co-Main (5 rounds) ahead of all non-title bouts.
    me.isChampion = true;
    me.ranking = null;
    me.winStreak = 8;
    me.lossStreak = 0;
    me.lastFightDate = addDays(ufc!.date, -90);
    me.popularity = 85;
    if (me.fame) {
      me.fame.recognition = 88;
      me.fame.drawingPower = 85;
      me.fame.casualInterest = 82;
    }
    save.bouts[bid].isTitleFight = true;
    orderEventCard(save, ufc!);
    expect(save.bouts[bid].cardSegment).toBe('main');
    expect(save.bouts[bid].isMainEvent || save.bouts[bid].isCoMain).toBe(true);
    expect(save.bouts[bid].scheduledRounds).toBe(5);
  });

  it('gives identical score to player and an identical AI twin and varies borderline slots across events', () => {
    const { save, me } = makeSave({ promotionId: ICE_CAGE_PROMOTION_ID, seed: 7744 });
    const ev = Object.values(save.events).find((e) => e.promotionId === ICE_CAGE_PROMOTION_ID && e.status === 'announced')!;
    const roster = circuitRoster(save, ICE_CAGE_PROMOTION_ID, 'lightweight');
    const opp = roster.find((f) => f.id !== me.id)!;
    const twinId = 'ai-identical-twin';
    save.fighters[twinId] = structuredClone(me);
    save.fighters[twinId].id = twinId;
    save.regional!.points[twinId] = save.regional!.points[me.id] ?? 0;

    // Match bout IDs and verify zero bias from player fighter id.
    const scorePlayer = computeBoutCardScore(save, ev, makeTestBout('same-bout-id', ev.id, ev.date, me.id, opp.id, 'lightweight'));
    const scoreTwin = computeBoutCardScore(save, ev, makeTestBout('same-bout-id', ev.id, ev.date, twinId, opp.id, 'lightweight'));
    expect(scorePlayer).toBe(scoreTwin);

    // Same matchup on distinct events gets deterministic event-based slot variance.
    const scores = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const fakeEv = { ...ev, id: `ev-var-${i}`, date: addDays(ev.date, i * 21) };
      const s = computeBoutCardScore(save, fakeEv, makeTestBout(`bout-var-${i}`, fakeEv.id, fakeEv.date, me.id, opp.id, 'lightweight'));
      scores.add(Math.round(s * 100));
    }
    expect(scores.size).toBeGreaterThanOrEqual(4);
  });

  it('maintains card-order integrity, zero double bookings and no stuck past events over multi-year sim', () => {
    const { save } = makeSave({ promotionId: ICE_CAGE_PROMOTION_ID, seed: 7755 });
    for (let m = 0; m < 18; m++) {
      advance(save, { mode: 'month', stopOnDecision: false });
    }

    const events = Object.values(save.events);
    expect(events.length).toBeGreaterThan(20);

    for (const ev of events) {
      const liveBouts = ev.boutIds.map((id) => save.bouts[id]).filter((b): b is Bout => Boolean(b) && b.status !== 'canceled');
      const seenFighters = new Set<string>();
      for (const b of liveBouts) {
        expect(seenFighters.has(b.fighterAId), `Duplicate fighter ${b.fighterAId} in ${ev.id}`).toBe(false);
        expect(seenFighters.has(b.fighterBId), `Duplicate fighter ${b.fighterBId} in ${ev.id}`).toBe(false);
        seenFighters.add(b.fighterAId);
        seenFighters.add(b.fighterBId);
      }

      if (ev.status === 'announced' && liveBouts.length > 0) {
        const orders = liveBouts.map((b) => b.boutOrder).sort((a, b) => a - b);
        expect(orders[0]).toBe(1);
        expect(orders[orders.length - 1]).toBe(liveBouts.length);
        // event.boutIds matches descending boutOrder strictly.
        for (let i = 1; i < liveBouts.length; i++) {
          expect(liveBouts[i - 1].boutOrder).toBeGreaterThanOrEqual(liveBouts[i].boutOrder);
        }
      }

      // No stuck past events left announced with zero scheduled bouts.
      if (ev.date < save.date && ev.status === 'announced') {
        const stillScheduled = liveBouts.filter((b) => b.status === 'scheduled').length;
        expect(stillScheduled, `Stuck past event ${ev.id} (${ev.name})`).toBeGreaterThan(0);
      }
    }
  });
});
