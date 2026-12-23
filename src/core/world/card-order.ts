import { promotionCardLayout, REGIONAL_PROMOTION_BY_ID, type RegionalPromotionConfig } from '../config/regional';
import { clamp, hashString } from '../rng';
import { daysBetween, type IsoDate } from '../types/common';
import { isChampionshipBout, type Bout } from '../types/fight';
import { ovrDisplayed, type Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import type { FightCardEvent } from '../types/world';

/**
 * Shared, org-agnostic card ordering and event playback helpers.
 *
 * Every promotion (UFC, PFL, Ice Cage, LFA, Cage Warriors, CFFC, KSW, Ares FC,
 * UAE Warriors and all smaller regional circuits) uses this single source of truth
 * for bout placement, segment assignment, corner rotation, display order and
 * full-event progression. Players and AI fighters are scored identically using
 * current merit (Ovr, standing, win/loss streak, finish rate, fame, fan interest,
 * layoff, rivalry/intrigue, title stakes and org/event tier), never upside/ceiling
 * (`Pot`) and never player-favored overrides.
 */

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function promoConfigForId(promotionId: string | null | undefined): RegionalPromotionConfig | null {
  if (!promotionId) return null;
  return REGIONAL_PROMOTION_BY_ID[promotionId.replace(/:am$/, '')] ?? null;
}

/**
 * Card segment shape for any event. Respects stored `plannedMain` / `plannedPrelim` /
 * `plannedEarly` counts, preserving each organization's own card size (including
 * Ice Cage's 16-bout 8+8 layout and PFL's 10-bout 5+5 layout).
 */
export function eventCardLayout(event: FightCardEvent): { main: number; prelim: number; early: number } {
  if (event.plannedMain > 0) {
    return { main: event.plannedMain, prelim: event.plannedPrelim, early: event.plannedEarly };
  }
  if (!event.promotionId) {
    return event.tier === 'numbered-ppv' ? { main: 5, prelim: 4, early: 3 } : { main: 6, prelim: 6, early: 0 };
  }
  const layout = promotionCardLayout(promoConfigForId(event.promotionId));
  return { main: layout.main, prelim: layout.prelim, early: 0 };
}

/** Scheduled and completed bouts in ascending playback order (opening bout -> main event). */
export function orderedEventBouts(save: SaveGame, event: FightCardEvent): Bout[] {
  return event.boutIds
    .map((id) => save.bouts[id])
    .filter((b): b is Bout => Boolean(b) && b.status !== 'canceled')
    .sort((a, b) => a.boutOrder - b.boutOrder || (a.id < b.id ? -1 : 1));
}

/** Scheduled and completed bouts in descending display order (main event -> opening bout). */
export function displayEventBouts(save: SaveGame, event: FightCardEvent): Bout[] {
  return orderedEventBouts(save, event).reverse();
}

/** First non-canceled bout of the event (the opening bout). */
export function openingEventBout(save: SaveGame, event: FightCardEvent): Bout | null {
  return orderedEventBouts(save, event)[0] ?? null;
}

/** First scheduled, unresolved bout in ascending playback order. */
export function nextUnfinishedEventBout(save: SaveGame, event: FightCardEvent): Bout | null {
  return orderedEventBouts(save, event).find((b) => b.status === 'scheduled' && !b.resultId) ?? null;
}

/** Human-readable slot label for a bout segment. */
export function cardSegmentLabel(bout: Pick<Bout, 'isMainEvent' | 'isCoMain' | 'cardSegment'>): string {
  if (bout.isMainEvent) return 'Main Event';
  if (bout.isCoMain) return 'Co-Main Event';
  if (bout.cardSegment === 'main') return 'Main Card';
  if (bout.cardSegment === 'prelim') return 'Preliminary Card';
  return 'Early Prelims';
}

/** Short human-readable label including exact position on the event card. */
export function getCardPlacementLabel(save: SaveGame, bout: Bout): string {
  const seg = cardSegmentLabel(bout);
  const event = save.events[bout.eventId];
  if (!event) return seg;
  const card = orderedEventBouts(save, event);
  const idx = card.findIndex((b) => b.id === bout.id);
  if (idx < 0 || card.length <= 1) return seg;
  if (bout.isMainEvent || bout.isCoMain) return `${seg} (Bout ${idx + 1} of ${card.length})`;
  return `${seg} (Bout ${idx + 1} of ${card.length})`;
}

/** Org-level prestige factor for subtle tier scaling without distorting fair placement. */
function orgPrestigeScale(event: FightCardEvent): number {
  if (!event.promotionId) {
    return event.tier === 'numbered-ppv' ? 1.15 : 1.05;
  }
  const promo = promoConfigForId(event.promotionId);
  if (!promo) return 0.9;
  const rep = promo.reputation ?? (promo.level === 3 ? 75 : promo.level === 2 ? 52 : 34);
  return 0.78 + (clamp(rep, 20, 95) / 100) * 0.34;
}

function fighterOrgExperience(f: Fighter, isMainOrg: boolean): number {
  const proTotal = f.record.wins + f.record.losses + f.record.draws;
  if (!isMainOrg) return proTotal;
  const ufcTotal = (f.ufcRecord?.wins ?? 0) + (f.ufcRecord?.losses ?? 0) + (f.ufcRecord?.draws ?? 0);
  return ufcTotal;
}

function fighterFinishScore(f: Fighter): number {
  const wins = f.record.wins;
  if (wins <= 0) return 0;
  const finishes = (f.methods?.koWins ?? 0) + (f.methods?.subWins ?? 0);
  const rate = wins >= 2 ? clamp(finishes / wins, 0, 1) : 0;
  // Blend meaningful finish rate with a capped volume credit so young finishers
  // stay competitive without letting high-loss veterans swamp rising contenders.
  return rate * 18 + Math.min(6, finishes) * 1.4;
}

function layoffPenalty(lastFightDate: IsoDate | null, eventDate: IsoDate): number {
  if (!lastFightDate) return 0;
  const idleDays = daysBetween(lastFightDate, eventDate);
  if (idleDays <= 270) return 0;
  // Gradual ring-rust / inactivity drop beyond 9 months, capped so legends aren't erased.
  return -clamp((idleDays - 270) / 18, 0, 26);
}

function matchupIntrigueBonus(save: SaveGame, bout: Bout): number {
  const key = pairKey(bout.fighterAId, bout.fighterBId);
  let bonus = 0;

  const rel = save.relationships?.[key];
  if (rel) {
    const heat = (rel.rivalry ?? 0) * 0.25 + (rel.publicHostility ?? 0) * 0.2;
    bonus += clamp(heat, 0, 28);
  }

  const anySave = save as unknown as {
    rivalries?: Record<string, { intensity?: number }>;
    hype?: Record<string, { total?: number }>;
  };
  const riv = anySave.rivalries?.[key];
  if (riv?.intensity) {
    bonus += clamp(riv.intensity * 0.24, 0, 22);
  }
  const hype = anySave.hype?.[bout.id];
  if (hype?.total) {
    bonus += clamp((hype.total - 35) * 0.35, 0, 20);
  }
  return bonus;
}

function fighterMeritScore(
  save: SaveGame,
  event: FightCardEvent,
  f: Fighter,
  isMainOrg: boolean,
  divisionId: Bout['divisionId']
): number {
  const ovr = ovrDisplayed(f.ratings);
  const fame = f.fame?.recognition ?? f.popularity ?? 0;
  const draw = f.fame?.drawingPower ?? fame;
  const casual = f.fame?.casualInterest ?? f.popularity ?? 0;
  const pop = f.popularity ?? 0;
  const proTotal = f.record.wins + f.record.losses + f.record.draws;
  const orgFights = fighterOrgExperience(f, isMainOrg);

  // Win/loss form. Recent streaks move placement significantly between events.
  const streakDelta = Math.min(10, Math.max(0, f.winStreak)) * 6.5 - Math.min(6, Math.max(0, f.lossStreak)) * 10.5;
  // Proven finishes (rate + capped count).
  const finishScore = fighterFinishScore(f);
  // Inactivity / long layoff drop.
  const inactivity = layoffPenalty(f.lastFightDate, event.date);

  // Org standing (UFC rank / regional points & champion status).
  let standing = 0;
  if (isMainOrg) {
    if (f.isChampion) standing += 55;
    if (f.ranking !== null) {
      standing += (16 - Math.min(16, f.ranking)) * 5.0;
    }
  } else {
    const pts = save.regional?.points[f.id] ?? 0;
    standing += clamp(pts, 0, 120) * 0.72;
    const champKey = `${event.promotionId}:${divisionId}`;
    if (save.regional?.champions[champKey] === f.id) standing += 48;
  }

  // Debutants / unproven newcomers naturally start on Early Prelims or Prelims,
  // regardless of high ceiling (`Pot`). Strong current Ovr or real fame overrides gradually.
  let rookiePenalty = 0;
  if (isMainOrg) {
    if (orgFights <= 1 && fame < 60 && ovr < 84) rookiePenalty = -60;
    else if (orgFights <= 2 && fame < 45 && ovr < 80) rookiePenalty = -30;
  } else {
    if (proTotal <= 1 && fame < 32 && ovr < 72) rookiePenalty = -55;
    else if (proTotal <= 2 && fame < 38 && ovr < 74) rookiePenalty = -32;
    else if (proTotal <= 3 && fame < 30 && ovr < 68) rookiePenalty = -18;
  }

  // Small experience curve for established pros without burying young hot finishers.
  const experienceBonus = Math.min(8, proTotal) * 1.1;

  return (
    ovr * 1.45 +
    fame * 0.75 +
    draw * 0.45 +
    casual * 0.25 +
    pop * 0.55 +
    standing +
    streakDelta +
    finishScore +
    experienceBonus +
    inactivity +
    rookiePenalty
  );
}

/**
 * Deterministic, card-to-card variance centered around 0 so borderline bouts can
 * realistically move between adjacent slots (e.g. featured prelim <-> main card opener)
 * across different events without ever displacing clear title fights or headliners.
 */
function eventSlotVariance(event: FightCardEvent, bout: Bout): number {
  const h = hashString(`card-slot|${event.id}|${event.date}|${bout.id}`);
  // Map hash to [-16, +16] deterministically for this event/bout pair.
  const norm = ((h % 10001) / 10000) * 2 - 1;
  return norm * 16;
}

/**
 * Computes the merit-based card placement score for a bout on an event.
 * Player and AI fighters are evaluated by the exact same logic.
 */
export function computeBoutCardScore(save: SaveGame, event: FightCardEvent, bout: Bout): number {
  const a = save.fighters[bout.fighterAId];
  const b = save.fighters[bout.fighterBId];
  if (!a || !b) return 0;

  const isMainOrg = !event.promotionId;
  const prestige = orgPrestigeScale(event);
  const titleBonus = isMainOrg
    ? bout.isTitleFight
      ? 1000 * prestige
      : bout.isInterimTitleFight
        ? 900 * prestige
        : 0
    : bout.regionalTitle
      ? 1000 * prestige
      : 0;

  const scoreA = fighterMeritScore(save, event, a, isMainOrg, bout.divisionId);
  const scoreB = fighterMeritScore(save, event, b, isMainOrg, bout.divisionId);
  const intrigue = matchupIntrigueBonus(save, bout);
  const variance = eventSlotVariance(event, bout);

  // Subtle event-tier weighting: marquee PPV / Level 3 events amplify star/standing pull.
  return titleBonus + (scoreA + scoreB) * (0.9 + (prestige - 0.78) * 0.35) + intrigue + variance;
}

/**
 * Orders every scheduled bout on an event card from opening bout (`boutOrder = 1`)
 * up to Main Event (`boutOrder = N`), assigning `isMainEvent`, `isCoMain`, `cardSegment`,
 * `scheduledRounds`, Red/Blue corner rotation and keeping `event.boutIds` strictly in sync.
 *
 * If an event already has completed bouts (mid-event), completed bouts retain their resolved
 * positions and only remaining scheduled bouts are placed cleanly into open ordering slots.
 */
export function orderEventCard(save: SaveGame, event: FightCardEvent): void {
  const scheduled = event.boutIds
    .map((id) => save.bouts[id])
    .filter((b): b is Bout => Boolean(b) && b.status === 'scheduled');
  if (scheduled.length === 0) return;

  const isMainOrg = !event.promotionId;
  const completed = event.boutIds
    .map((id) => save.bouts[id])
    .filter((b): b is Bout => Boolean(b) && b.status === 'completed');

  // If the event is already partially resolved, do not disturb resolved bouts' flags/history.
  if (completed.length > 0) {
    const allLive = event.boutIds
      .map((id) => save.bouts[id])
      .filter((b): b is Bout => Boolean(b) && b.status !== 'canceled')
      .sort((a, b) => b.boutOrder - a.boutOrder || (a.id < b.id ? -1 : 1));
    event.boutIds = allLive.map((b) => b.id);
    return;
  }

  const ranked = scheduled
    .map((b) => ({ b, weight: computeBoutCardScore(save, event, b) }))
    .sort((x, y) => y.weight - x.weight || (x.b.id < y.b.id ? -1 : 1))
    .map((x) => x.b);

  const layout = eventCardLayout(event);
  const mainCount = isMainOrg
    ? layout.main
    : ranked.length <= 1
      ? ranked.length
      : Math.min(layout.main, Math.max(1, Math.ceil(ranked.length / 2)));
  const prelimCount = layout.prelim;

  ranked.forEach((b, i) => {
    b.isMainEvent = i === 0;
    b.isCoMain = i === 1 && ranked.length >= 2;
    if (i < mainCount) b.cardSegment = 'main';
    else if (layout.early > 0 && i >= mainCount + prelimCount) b.cardSegment = 'early-prelim';
    else b.cardSegment = 'prelim';
    b.boutOrder = ranked.length - i;

    // Red/Blue corner rotation for non-title bouts (champions defend from red).
    const a = save.fighters[b.fighterAId];
    const bb = save.fighters[b.fighterBId];
    const isTitle = isMainOrg ? isChampionshipBout(b) : Boolean(b.regionalTitle);
    if (a && bb && !isTitle) {
      const rankScoreA = isMainOrg ? (a.ranking !== null ? 20 - a.ranking : 0) : (save.regional?.points[a.id] ?? 0) * 0.25;
      const rankScoreB = isMainOrg ? (bb.ranking !== null ? 20 - bb.ranking : 0) : (save.regional?.points[bb.id] ?? 0) * 0.25;
      const strengthA = isMainOrg
        ? rankScoreA + (a.fame?.recognition ?? 0) * 0.25
        : ovrDisplayed(a.ratings) * 0.6 + (a.fame?.recognition ?? 0) * 0.4;
      const strengthB = isMainOrg
        ? rankScoreB + (bb.fame?.recognition ?? 0) * 0.25
        : ovrDisplayed(bb.ratings) * 0.6 + (bb.fame?.recognition ?? 0) * 0.4;
      const diff = strengthB - strengthA;
      const threshold = isMainOrg ? 6 : 4;
      if (diff > threshold || (Math.abs(diff) <= threshold && (i + (hashString(b.id) % 2)) % 2 === 1)) {
        const tmpId = b.fighterAId;
        b.fighterAId = b.fighterBId;
        b.fighterBId = tmpId;
        const tmpPurse = b.purseA;
        b.purseA = b.purseB;
        b.purseB = tmpPurse;
      }
    }

    // Round counts: title bouts, main events (for main org) and negotiated 5-rounders stay 5 rounds.
    if (isMainOrg) {
      if (isChampionshipBout(b) || b.isMainEvent || b.roundsAgreed) b.scheduledRounds = 5;
      else b.scheduledRounds = 3;
    } else {
      b.scheduledRounds = b.regionalTitle ? 5 : b.roundsAgreed ? 5 : b.scheduledRounds === 5 ? 5 : 3;
    }
  });

  event.boutIds = ranked.map((b) => b.id);
}
