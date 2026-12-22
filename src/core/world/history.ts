import { clamp, Rng } from '../rng';
import { isMainResult, mainRosterFighters } from './circuit';
import { ageOn, daysBetween, formatClock, formatDate, yearOf, type FighterId, type IsoDate } from '../types/common';
import { isChampionshipBout, isFinish, METHOD_LABEL, METHOD_PHRASE, type FightResult } from '../types/fight';
import { ovrDisplayed, type Fighter } from '../types/fighter';
import type { HallOfFameEntry, NewsItem, SeasonAward } from '../types/world';
import type { SaveGame } from '../types/save';
import { DIVISION_BY_ID, DIVISIONS } from '../config/divisions';
import { PROMOTION_ABBREVIATION } from '../config/branding';
import { REGIONAL_PROMOTION_BY_ID } from '../config/regional';

/**
 * World history: news, records, seasonal awards and the Hall of Fame.
 *
 * Everything here reads from the stored results rather than from any parallel bookkeeping,
 * so a record page can never disagree with the fight it came from.
 */

export function pushNews(save: SaveGame, item: Omit<NewsItem, 'id'>): NewsItem {
  const news: NewsItem = { ...item, id: `news-${++save.counters.news}` };
  save.history.news.unshift(news);
  // A very long save would otherwise grow the news list without bound.
  if (save.history.news.length > 4000) save.history.news.length = 4000;
  return news;
}

/**
 * The result headline.
 *
 * `before` is who held the undisputed and interim belts when the bout began. The caller reads it
 * before applying the result, because by the time this runs a new champion is already in the
 * table and every change of hands would read as a defence. Without it the live table is used.
 */
export function newsForResult(
  save: SaveGame,
  result: FightResult,
  eventName: string,
  before?: { championId: FighterId | null; interimChampionId: FighterId | null }
): void {
  const a = save.fighters[result.fighterAId];
  const b = save.fighters[result.fighterBId];
  if (!a || !b) return;
  const winner = result.winnerId ? save.fighters[result.winnerId] : null;
  const loser = result.loserId ? save.fighters[result.loserId] : null;

  const bout = save.bouts[result.boutId];
  let importance: NewsItem['importance'] = 1;
  if (isChampionshipBout(result)) importance = 5;
  else if (bout?.isMainEvent) importance = 4;
  else if (isFinish(result.method)) importance = 2;

  const divisionName = DIVISIONS.find((d) => d.id === result.divisionId)!.name;
  const table = save.rankings[result.divisionId];
  const championBefore = before ? before.championId : table?.championId ?? null;
  const interimBefore = before ? before.interimChampionId : table?.interimChampionId ?? null;
  // A championship bout where somebody missed weight does not necessarily move the belt,
  // so applyTitleOutcome owns that headline and this one stays factual about the fight.
  const beltSettled = isChampionshipBout(result) && (result.titleIneligibleFighterIds ?? []).length === 0;
  const headline = winner
    ? beltSettled && result.isTitleFight
      ? `${winner.name} ${result.winnerId === championBefore ? 'defends' : 'takes'} the ${divisionName} title`
      : beltSettled && result.isInterimTitleFight
        ? `${winner.name} ${result.winnerId === interimBefore ? 'defends' : 'takes'} the interim ${divisionName} title`
        : `${winner.name} beats ${loser?.name ?? 'the opponent'} by ${METHOD_PHRASE[result.method]}`
    : result.method === 'no-contest'
      ? `${a.name} against ${b.name} ends in a no contest`
      : `${a.name} and ${b.name} fight to a draw`;

  pushNews(save, {
    date: result.date,
    headline,
    body: `${result.narrativeSummary} At ${eventName}.`,
    tags: ['result', result.divisionId, ...(isChampionshipBout(result) ? ['title'] : [])],
    fighterIds: [a.id, b.id],
    importance,
  });
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export interface RecordRow {
  fighterId: FighterId | null;
  name: string;
  value: number;
  detail: string;
}

export interface RecordBook {
  key: string;
  label: string;
  unit: string;
  rows: RecordRow[];
}

function topBy(
  save: SaveGame,
  score: (f: Fighter) => number,
  detail: (f: Fighter) => string,
  limit = 25,
  minimum = 1
): RecordRow[] {
  return mainRosterFighters(save)
    .map((f) => ({ fighterId: f.id, name: f.name, value: score(f), detail: detail(f) }))
    .filter((r) => r.value >= minimum)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export function buildRecordBooks(save: SaveGame): RecordBook[] {
  // The promotion's record books, so regional and amateur fights stay out of them.
  const results = Object.values(save.history.results).filter((r) => isMainResult(save, r));

  const perFighterStats = new Map<
    FighterId,
    { sigStrikes: number; knockdowns: number; controlSeconds: number; mainEvents: number; fastestFinish: number | null; latestFinish: number | null }
  >();
  const get = (id: FighterId) => {
    let s = perFighterStats.get(id);
    if (!s) {
      s = { sigStrikes: 0, knockdowns: 0, controlSeconds: 0, mainEvents: 0, fastestFinish: null, latestFinish: null };
      perFighterStats.set(id, s);
    }
    return s;
  };

  for (const r of results) {
    const sa = get(r.fighterAId);
    const sb = get(r.fighterBId);
    sa.sigStrikes += r.totalsA.sigStrikesLanded;
    sb.sigStrikes += r.totalsB.sigStrikesLanded;
    sa.knockdowns += r.totalsA.knockdowns;
    sb.knockdowns += r.totalsB.knockdowns;
    sa.controlSeconds += r.totalsA.controlSeconds;
    sb.controlSeconds += r.totalsB.controlSeconds;
    const bout = save.bouts[r.boutId];
    if (bout?.isMainEvent) {
      sa.mainEvents++;
      sb.mainEvents++;
    }
    if (isFinish(r.method) && r.winnerId) {
      const totalSeconds = (r.endRound - 1) * 300 + r.endTimeSeconds;
      const w = get(r.winnerId);
      if (w.fastestFinish === null || totalSeconds < w.fastestFinish) w.fastestFinish = totalSeconds;
      if (w.latestFinish === null || totalSeconds > w.latestFinish) w.latestFinish = totalSeconds;
    }
  }

  const nameOf = (id: FighterId) => save.fighters[id]?.name ?? 'Unknown';

  const reigns = save.history.reigns;
  const reignRows: RecordRow[] = reigns
    .map((r) => {
      const end = r.lostOn ?? save.date;
      return {
        fighterId: r.fighterId,
        name: nameOf(r.fighterId),
        value: daysBetween(r.wonOn, end),
        detail: `${DIVISIONS.find((d) => d.id === r.divisionId)?.name ?? r.divisionId}, ${formatDate(r.wonOn)} to ${r.lostOn ? formatDate(r.lostOn) : 'present'}`,
      };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 25);

  const defenseRows: RecordRow[] = reigns
    .map((r) => ({
      fighterId: r.fighterId,
      name: nameOf(r.fighterId),
      value: r.defenses,
      detail: `${DIVISIONS.find((d) => d.id === r.divisionId)?.name ?? r.divisionId}, from ${formatDate(r.wonOn)}`,
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 25);

  const statRow = (pick: (s: NonNullable<ReturnType<typeof perFighterStats.get>>) => number, unit: string): RecordRow[] =>
    [...perFighterStats.entries()]
      .map(([id, s]) => ({ fighterId: id, name: nameOf(id), value: pick(s), detail: unit }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 25);

  const fastest = [...perFighterStats.entries()]
    .filter(([, s]) => s.fastestFinish !== null)
    .map(([id, s]) => ({ fighterId: id, name: nameOf(id), value: s.fastestFinish!, detail: formatClock(s.fastestFinish!) }))
    .sort((a, b) => a.value - b.value)
    .slice(0, 25);

  const latest = [...perFighterStats.entries()]
    .filter(([, s]) => s.latestFinish !== null)
    .map(([id, s]) => ({ fighterId: id, name: nameOf(id), value: s.latestFinish!, detail: formatClock(s.latestFinish!) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 25);

  const upsets: RecordRow[] = [];
  for (const r of results) {
    if (!r.winnerId || !r.loserId) continue;
    const w = save.fighters[r.winnerId];
    const l = save.fighters[r.loserId];
    if (!w || !l) continue;
    // The ranks both held that night, stored on the result, with an unranked fighter counted as
    // sixteenth. A result from before ranks were stored falls back to the best rank each fighter
    // ever reached, which is only an approximation.
    const stored = r.rankA !== undefined || r.rankB !== undefined;
    const winnerIsA = r.winnerId === r.fighterAId;
    const rankW = stored ? (winnerIsA ? r.rankA : r.rankB) ?? null : w.highestRanking ?? null;
    const rankL = stored ? (winnerIsA ? r.rankB : r.rankA) ?? null : l.highestRanking ?? null;
    const gap = (rankL ?? 16) - (rankW ?? 16);
    // Only a lower ranked winner is an upset. A favourite winning, or two unranked fighters, is not.
    if (gap >= 0) continue;
    const place = (rank: number | null) => (rank === null ? 'unranked' : rank === 0 ? 'the champion' : `#${rank}`);
    upsets.push({
      fighterId: w.id,
      name: `${w.name} beat ${l.name}`,
      value: -gap,
      detail: stored
        ? `${formatDate(r.date)}, ${place(rankW)} beat ${place(rankL)}, ${METHOD_LABEL[r.method]}`
        : `${formatDate(r.date)}, ${METHOD_LABEL[r.method]}`,
    });
  }
  upsets.sort((a, b) => b.value - a.value);
  upsets.length = Math.min(upsets.length, 25);

  return [
    { key: 'wins', label: 'Most wins', unit: 'wins', rows: topBy(save, (f) => f.record.wins, (f) => `${f.record.wins}-${f.record.losses}-${f.record.draws}`) },
    { key: 'ufc-wins', label: 'Most promotional wins', unit: 'wins', rows: topBy(save, (f) => f.ufcRecord.wins, (f) => `${f.ufcRecord.wins}-${f.ufcRecord.losses}-${f.ufcRecord.draws}`) },
    { key: 'finishes', label: 'Most finishes', unit: 'finishes', rows: topBy(save, (f) => f.methods.koWins + f.methods.subWins, (f) => `${f.methods.koWins} by strikes, ${f.methods.subWins} by submission`) },
    { key: 'ko', label: 'Most knockouts', unit: 'knockouts', rows: topBy(save, (f) => f.methods.koWins, (f) => `${f.methods.koWins} knockout wins`) },
    { key: 'sub', label: 'Most submissions', unit: 'submissions', rows: topBy(save, (f) => f.methods.subWins, (f) => `${f.methods.subWins} submission wins`) },
    { key: 'streak', label: 'Longest current win streak', unit: 'fights', rows: topBy(save, (f) => f.winStreak, (f) => `${f.winStreak} straight`) },
    { key: 'reign', label: 'Longest title reigns', unit: 'days', rows: reignRows },
    { key: 'defenses', label: 'Most title defenses', unit: 'defenses', rows: defenseRows },
    { key: 'earnings', label: 'Highest career earnings', unit: 'dollars', rows: topBy(save, (f) => Math.round(f.careerEarnings), () => 'simulated career earnings') },
    { key: 'main-events', label: 'Most main events', unit: 'main events', rows: statRow((s) => s.mainEvents, 'main event bouts') },
    { key: 'sig-strikes', label: 'Most significant strikes landed', unit: 'strikes', rows: statRow((s) => s.sigStrikes, 'career significant strikes') },
    { key: 'knockdowns', label: 'Most knockdowns landed', unit: 'knockdowns', rows: statRow((s) => s.knockdowns, 'career knockdowns') },
    { key: 'control', label: 'Most control time', unit: 'seconds', rows: statRow((s) => Math.round(s.controlSeconds), 'career control seconds') },
    { key: 'fastest', label: 'Fastest finish', unit: 'time', rows: fastest },
    { key: 'latest', label: 'Latest finish', unit: 'time', rows: latest },
    { key: 'upsets', label: 'Greatest upsets', unit: 'ranking places', rows: upsets },
  ];
}

// ---------------------------------------------------------------------------
// Seasonal awards
// ---------------------------------------------------------------------------

/** How each award reads as a title. */
export const AWARD_LABEL: Record<SeasonAward['key'], string> = {
  'fighter-of-the-year': 'Fighter of the Year',
  'knockout-of-the-year': 'Knockout of the Year',
  'submission-of-the-year': 'Submission of the Year',
  'fight-of-the-year': 'Fight of the Year',
  'prospect-of-the-year': 'Prospect of the Year',
  'comeback-of-the-year': 'Comeback of the Year',
  'upset-of-the-year': 'Upset of the Year',
  'gym-of-the-year': 'Gym of the Year',
  'coach-of-the-year': 'Coach of the Year',
};

/** Resolves the organization ID and short label for a stored bout result. */
export function resolveOrganizationForResult(
  save: SaveGame,
  r: FightResult
): { id: string; name: string; prestige: number } {
  const ev = save.events[r.eventId];
  if (!ev?.promotionId) {
    return { id: 'ufc', name: PROMOTION_ABBREVIATION, prestige: 1 };
  }
  const promo = REGIONAL_PROMOTION_BY_ID[ev.promotionId];
  if (!promo) return { id: ev.promotionId, name: ev.promotionId.toUpperCase(), prestige: 0.78 };
  const prestige = promo.level === 3 ? 0.9 : promo.level === 2 ? 0.84 : 0.76;
  return { id: promo.id, name: promo.abbreviation, prestige };
}

function recordFighterAward(f: Fighter | undefined, label: string, popBoost: number): void {
  if (!f) return;
  if (!f.awards.includes(label)) f.awards.push(label);
  f.popularity = clamp(f.popularity + popBoost, 1, 100);
  f.popularityPeak = Math.max(f.popularityPeak ?? f.popularity, f.popularity);
}

export function computeSeasonAwards(save: SaveGame, year: number): SeasonAward[] {
  // Judge across every non-amateur organization in the save (UFC and all regional promotions).
  const yearResults = Object.values(save.history.results).filter(
    (r) => yearOf(r.date) === year && !save.bouts[r.boutId]?.isAmateur
  );
  if (yearResults.length === 0) return [];
  const awards: SeasonAward[] = [];

  // Track each fighter's best win result for linking org/division metadata cleanly.
  const scores = new Map<FighterId, number>();
  const winsByFighter = new Map<FighterId, FightResult[]>();
  for (const r of yearResults) {
    if (!r.winnerId) continue;
    const winner = save.fighters[r.winnerId];
    const loser = r.loserId ? save.fighters[r.loserId] : null;
    if (!winner) continue;
    const org = resolveOrganizationForResult(save, r);
    let s = 10;
    if (isChampionshipBout(r)) s += r.isTitleFight ? 30 : 22;
    if (isFinish(r.method)) s += 12;
    if (loser) {
      const oppOvr = ovrDisplayed(loser.ratings);
      s += clamp((oppOvr - 58) * 0.45, 0, 14);
      if (loser.ranking !== null && loser.ranking !== undefined) s += clamp(18 - loser.ranking, 2, 17);
      if (loser.isChampion) s += 18;
    }
    s += r.fightQuality * 0.12;
    s *= org.prestige;
    scores.set(winner.id, (scores.get(winner.id) ?? 0) + s);
    const list = winsByFighter.get(winner.id) ?? [];
    list.push(r);
    winsByFighter.set(winner.id, list);
  }

  // 1. Fighter of the Year
  const foy = [...scores.entries()].sort((a, b) => b[1] - a[1])[0];
  if (foy) {
    const f = save.fighters[foy[0]];
    const myWins = winsByFighter.get(foy[0]) ?? [];
    const finishes = myWins.filter((r) => isFinish(r.method)).length;
    const titleWins = myWins.filter((r) => isChampionshipBout(r)).length;
    const bestWin = myWins.slice().sort((a, b) => b.fightQuality - a.fightQuality)[0] ?? null;
    const org = bestWin ? resolveOrganizationForResult(save, bestWin) : { id: 'ufc', name: PROMOTION_ABBREVIATION, prestige: 1 };
    const reason = `${myWins.length} win${myWins.length === 1 ? '' : 's'}${finishes ? `, ${finishes} finish${finishes === 1 ? '' : 'es'}` : ''}${titleWins ? `, ${titleWins} title win${titleWins === 1 ? '' : 's'}` : ''} in ${org.name}.`;
    awards.push({
      year,
      key: 'fighter-of-the-year',
      fighterId: foy[0],
      boutId: bestWin?.boutId ?? null,
      gymId: f?.gymId ?? null,
      staffId: null,
      organizationId: org.id,
      organizationName: org.name,
      divisionId: f?.divisionId ?? bestWin?.divisionId ?? null,
      reason,
      note: `${f?.name ?? 'Unknown'}: ${reason}`,
    });
    recordFighterAward(f, `Fighter of the Year ${year}`, 5.5);
  }

  // 2. Knockout of the Year
  const isKoMethod = (m: FightResult['method']) =>
    m === 'ko' || m === 'tko-strikes' || m === 'tko-ground-strikes';
  const koBest = yearResults
    .filter((r) => isKoMethod(r.method) && Boolean(r.winnerId))
    .map((r) => {
      const loser = r.loserId ? save.fighters[r.loserId] : null;
      const org = resolveOrganizationForResult(save, r);
      const isCleanKo = r.method === 'ko';
      const totalSec = (r.endRound - 1) * 300 + r.endTimeSeconds;
      const speedBonus = clamp(18 - totalSec / 65, 0, 16);
      const oppOvr = loser ? ovrDisplayed(loser.ratings) : 60;
      const rankScore = loser?.ranking !== null && loser?.ranking !== undefined ? clamp(16 - loser.ranking, 1, 15) : 0;
      const kdCount = (r.winnerId === r.fighterAId ? r.totalsA.knockdowns : r.totalsB.knockdowns) ?? 0;
      const score =
        ((isCleanKo ? 34 : 20) +
          speedBonus +
          r.fightQuality * 0.28 +
          oppOvr * 0.25 +
          rankScore +
          kdCount * 4 +
          (isChampionshipBout(r) ? 14 : 0)) *
        org.prestige;
      return { r, score, org };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (koBest && koBest.r.winnerId) {
    const r = koBest.r;
    const wid = r.winnerId!;
    const w = save.fighters[wid];
    const l = r.loserId ? save.fighters[r.loserId] : null;
    const strikeLabel = r.finishingStrike ? ` with ${r.finishingStrike.replace(/-/g, ' ')}` : '';
    const reason = `${METHOD_LABEL[r.method]}${strikeLabel} vs ${l?.name ?? 'opponent'} (R${r.endRound} ${formatClock(r.endTimeSeconds)}) in ${koBest.org.name}.`;
    awards.push({
      year,
      key: 'knockout-of-the-year',
      fighterId: wid,
      boutId: r.boutId,
      gymId: w?.gymId ?? null,
      staffId: null,
      organizationId: koBest.org.id,
      organizationName: koBest.org.name,
      divisionId: r.divisionId,
      reason,
      note: `${w?.name ?? 'Unknown'}: ${reason}`,
    });
    recordFighterAward(w, `Knockout of the Year ${year}`, 4.2);
  }

  // 3. Submission of the Year
  const subBest = yearResults
    .filter((r) => (r.method === 'submission' || r.method === 'technical-submission') && Boolean(r.winnerId))
    .map((r) => {
      const loser = r.loserId ? save.fighters[r.loserId] : null;
      const org = resolveOrganizationForResult(save, r);
      const subDef = loser ? (loser.ratings.submissions * 0.55 + loser.ratings.grappling * 0.45) : 60;
      const rankScore = loser?.ranking !== null && loser?.ranking !== undefined ? clamp(16 - loser.ranking, 1, 15) : 0;
      const subBonus = r.submissionName && !['rear-naked-choke', 'guillotine'].includes(r.submissionName) ? 9 : 4;
      const score =
        (26 +
          subBonus +
          subDef * 0.3 +
          r.fightQuality * 0.25 +
          rankScore +
          (isChampionshipBout(r) ? 14 : 0) +
          (r.endRound === 1 ? 6 : 0)) *
        org.prestige;
      return { r, score, org };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (subBest && subBest.r.winnerId) {
    const r = subBest.r;
    const wid = r.winnerId!;
    const w = save.fighters[wid];
    const l = r.loserId ? save.fighters[r.loserId] : null;
    const subLabel = r.submissionName ? r.submissionName.replace(/-/g, ' ') : 'submission';
    const reason = `${subLabel} finish vs ${l?.name ?? 'opponent'} (R${r.endRound} ${formatClock(r.endTimeSeconds)}) in ${subBest.org.name}.`;
    awards.push({
      year,
      key: 'submission-of-the-year',
      fighterId: wid,
      boutId: r.boutId,
      gymId: w?.gymId ?? null,
      staffId: null,
      organizationId: subBest.org.id,
      organizationName: subBest.org.name,
      divisionId: r.divisionId,
      reason,
      note: `${w?.name ?? 'Unknown'}: ${reason}`,
    });
    recordFighterAward(w, `Submission of the Year ${year}`, 4.0);
  }

  // 4. Fight of the Year
  const fotyBest = yearResults
    .map((r) => {
      const org = resolveOrganizationForResult(save, r);
      const totalSig = r.totalsA.sigStrikesLanded + r.totalsB.sigStrikesLanded;
      const closeness = 1 - Math.abs(r.totalsA.sigStrikesLanded - r.totalsB.sigStrikesLanded) / Math.max(20, totalSig);
      const drama =
        r.totalsA.knockdowns * 8 +
        r.totalsB.knockdowns * 8 +
        (r.totalsA.submissionAttempts + r.totalsB.submissionAttempts) * 3.5;
      const score = (r.fightQuality + closeness * 16 + drama + (isChampionshipBout(r) ? 10 : 0)) * (0.9 + org.prestige * 0.1);
      return { r, score, org };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (fotyBest) {
    const r = fotyBest.r;
    const a = save.fighters[r.fighterAId];
    const b = save.fighters[r.fighterBId];
    const reason = `${a?.name ?? '?'} vs ${b?.name ?? '?'} (${Math.round(r.fightQuality)} quality, R${r.endRound} ${METHOD_LABEL[r.method]}) in ${fotyBest.org.name}.`;
    awards.push({
      year,
      key: 'fight-of-the-year',
      fighterId: r.winnerId,
      boutId: r.boutId,
      gymId: null,
      staffId: null,
      organizationId: fotyBest.org.id,
      organizationName: fotyBest.org.name,
      divisionId: r.divisionId,
      reason,
      note: reason,
    });
    recordFighterAward(a, `Fight of the Year ${year}`, 3.2);
    recordFighterAward(b, `Fight of the Year ${year}`, 3.2);
  }

  // 5. Prospect of the Year (under 27 on Dec 31, early career across any organization)
  const prospects = [...scores.entries()]
    .map(([id, s]) => ({ f: save.fighters[id], s }))
    .filter((x) => {
      if (!x.f) return false;
      const age = ageOn(x.f.birthDate, `${year}-12-31`) ?? x.f.ageAtSnapshot ?? 30;
      const mainBouts = x.f.ufcRecord.wins + x.f.ufcRecord.losses;
      const proBouts = x.f.record.wins + x.f.record.losses;
      return age < 27 && (mainBouts <= 6 && proBouts <= 14);
    })
    .sort((a, b) => b.s - a.s)[0];
  if (prospects) {
    const myWins = winsByFighter.get(prospects.f.id) ?? [];
    const bestWin = myWins.slice().sort((a, b) => b.fightQuality - a.fightQuality)[0] ?? null;
    const org = bestWin ? resolveOrganizationForResult(save, bestWin) : { id: prospects.f.circuit ?? 'ufc', name: (prospects.f.circuit ?? PROMOTION_ABBREVIATION).toUpperCase(), prestige: 1 };
    const reason = `${myWins.length} win${myWins.length === 1 ? '' : 's'} at age ${ageOn(prospects.f.birthDate, `${year}-12-31`) ?? prospects.f.ageAtSnapshot ?? 25} in ${org.name}.`;
    awards.push({
      year,
      key: 'prospect-of-the-year',
      fighterId: prospects.f.id,
      boutId: bestWin?.boutId ?? null,
      gymId: prospects.f.gymId,
      staffId: null,
      organizationId: org.id,
      organizationName: org.name,
      divisionId: prospects.f.divisionId,
      reason,
      note: `${prospects.f.name}: ${reason}`,
    });
    recordFighterAward(prospects.f, `Prospect of the Year ${year}`, 3.5);
  }

  // 6. Comeback of the Year: biggest turnaround inside this year after 2+ straight losses.
  const lastYearWinner = save.history.awards.find((a) => a.key === 'comeback-of-the-year' && a.year === year - 1)?.fighterId ?? null;
  const yearFighterIds = new Set<FighterId>();
  for (const r of yearResults) {
    if (r.winnerId) yearFighterIds.add(r.winnerId);
  }
  let comeback: { f: Fighter; skid: number; wins: number; lastWin: FightResult | null } | null = null;
  for (const id of yearFighterIds) {
    const f = save.fighters[id];
    if (!f || f.retired || id === lastYearWinner) continue;
    const history = f.boutIds
      .map((bid) => save.history.results[bid])
      .filter((r): r is FightResult => Boolean(r) && !save.bouts[r.boutId]?.isAmateur)
      .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const firstWin = history.findIndex((r) => yearOf(r.date) === year && r.winnerId === id);
    if (firstWin < 0) continue;
    let skid = 0;
    for (let i = firstWin - 1; i >= 0 && history[i].loserId === id; i--) skid++;
    if (skid < 2) continue;
    const yearWins = history.slice(firstWin).filter((r) => yearOf(r.date) === year && r.winnerId === id);
    const wins = yearWins.length;
    if (!comeback || wins > comeback.wins || (wins === comeback.wins && skid > comeback.skid)) {
      comeback = { f, skid, wins, lastWin: yearWins[yearWins.length - 1] ?? null };
    }
  }
  if (comeback) {
    const { f, skid, wins, lastWin } = comeback;
    const org = lastWin ? resolveOrganizationForResult(save, lastWin) : { id: f.circuit ?? 'ufc', name: (f.circuit ?? PROMOTION_ABBREVIATION).toUpperCase(), prestige: 1 };
    const reason = `Rebounded from ${skid} straight losses to win ${wins} fight${wins === 1 ? '' : 's'} in ${year} (${org.name}).`;
    awards.push({
      year,
      key: 'comeback-of-the-year',
      fighterId: f.id,
      boutId: lastWin?.boutId ?? null,
      gymId: f.gymId,
      staffId: null,
      organizationId: org.id,
      organizationName: org.name,
      divisionId: f.divisionId,
      reason,
      note: `${f.name}: ${reason}`,
    });
    recordFighterAward(f, `Comeback of the Year ${year}`, 3.0);
  }

  // 7. Upset of the Year: biggest real underdog win by ranking gap, OVR deficit, and finish bonus.
  const upsetBest = yearResults
    .filter((r) => r.winnerId && r.loserId)
    .map((r) => {
      const w = save.fighters[r.winnerId!];
      const l = save.fighters[r.loserId!];
      if (!w || !l) return null;
      const org = resolveOrganizationForResult(save, r);
      const rankW = r.winnerId === r.fighterAId ? r.rankA : r.rankB;
      const rankL = r.winnerId === r.fighterAId ? r.rankB : r.rankA;
      const effRankW = rankW === undefined || rankW === null ? 20 : rankW;
      const effRankL = rankL === undefined || rankL === null ? 20 : rankL;
      const rankGap = effRankW - effRankL; // positive means winner ranked worse than loser
      const ovrGap = ovrDisplayed(l.ratings) - ovrDisplayed(w.ratings);
      if (rankGap <= 0 && ovrGap < 4) return null;
      const score =
        (Math.max(0, rankGap) * 2.6 +
          Math.max(0, ovrGap) * 3.1 +
          (isFinish(r.method) ? 8 : 0) +
          (isChampionshipBout(r) ? 14 : 0) +
          (rankL === 0 ? 12 : 0)) *
        org.prestige;
      return { r, w, l, rankGap, ovrGap, score, org };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.score - a.score)[0];
  if (upsetBest) {
    const { r, w, l, rankGap, ovrGap, org } = upsetBest;
    const gapText = rankGap > 0 ? `${rankGap}-place ranking upset` : `${ovrGap} OVR underdog win`;
    const reason = `${w.name} pulled a ${gapText} over ${l.name} (${METHOD_LABEL[r.method]}, R${r.endRound}) in ${org.name}.`;
    awards.push({
      year,
      key: 'upset-of-the-year',
      fighterId: w.id,
      boutId: r.boutId,
      gymId: w.gymId,
      staffId: null,
      organizationId: org.id,
      organizationName: org.name,
      divisionId: r.divisionId,
      reason,
      note: reason,
    });
    recordFighterAward(w, `Upset of the Year ${year}`, 4.5);
  }

  // 8. Gym of the Year & 9. Coach of the Year (main promotion focus preserved, with full org attribution)
  const mainResults = yearResults.filter((r) => isMainResult(save, r));
  const gymPool = mainResults.length > 0 ? mainResults : yearResults;
  const gymScores = new Map<string, number>();
  for (const r of gymPool) {
    if (!r.winnerId) continue;
    const w = save.fighters[r.winnerId];
    if (!w?.gymId) continue;
    gymScores.set(w.gymId, (gymScores.get(w.gymId) ?? 0) + (r.isTitleFight ? 25 : r.isInterimTitleFight ? 18 : isFinish(r.method) ? 6 : 4));
  }
  const goy = [...gymScores.entries()].sort((a, b) => b[1] - a[1])[0];
  if (goy) {
    const gym = save.gyms[goy[0]];
    const reason = `${gym?.name ?? 'Unknown gym'} produced the year's best combined team results.`;
    awards.push({
      year,
      key: 'gym-of-the-year',
      fighterId: null,
      boutId: null,
      gymId: goy[0],
      staffId: null,
      organizationId: 'all',
      organizationName: 'All Organizations',
      divisionId: null,
      reason,
      note: reason,
    });
    const head = gym?.staffIds.map((id) => save.staff[id]).find((s) => s && s.role === 'head-coach');
    if (head) {
      const coachReason = `${head.name} led ${gym?.name ?? 'the gym'} to Gym of the Year.`;
      awards.push({
        year,
        key: 'coach-of-the-year',
        fighterId: null,
        boutId: null,
        gymId: goy[0],
        staffId: head.id,
        organizationId: 'all',
        organizationName: 'All Organizations',
        divisionId: null,
        reason: coachReason,
        note: coachReason,
      });
    }
  }

  save.history.awards.push(...awards);
  for (const a of awards) {
    const divLabel = a.divisionId ? ` (${DIVISION_BY_ID[a.divisionId]?.name ?? a.divisionId})` : '';
    pushNews(save, {
      date: save.date,
      headline: `${AWARD_LABEL[a.key]} ${year}${divLabel}`,
      body: a.note,
      tags: ['award', String(year), ...(a.organizationId ? [a.organizationId] : [])],
      fighterIds: a.fighterId ? [a.fighterId] : [],
      importance: 3,
    });
  }
  return awards;
}

// ---------------------------------------------------------------------------
// Hall of Fame
// ---------------------------------------------------------------------------

export function hallOfFameScore(save: SaveGame, f: Fighter): number {
  const reigns = save.history.reigns.filter((r) => r.fighterId === f.id && !r.isInterim);
  const totalDefenses = reigns.reduce((s, r) => s + r.defenses, 0);
  const reignDays = reigns.reduce((s, r) => s + daysBetween(r.wonOn, r.lostOn ?? save.date), 0);
  let score = 0;
  score += reigns.length * 26;
  score += totalDefenses * 13;
  score += reignDays / 55;
  score += f.ufcRecord.wins * 3.4;
  score -= f.ufcRecord.losses * 1.1;
  score += (f.methods.koWins + f.methods.subWins) * 1.9;
  score += (f.awards.length) * 9;
  score += clamp(f.popularity - 40, -10, 40) * 0.5;
  score += new Set(reigns.map((r) => r.divisionId)).size > 1 ? 30 : 0;
  return score;
}

export function runHallOfFameVote(save: SaveGame, year: number, rng: Rng): HallOfFameEntry[] {
  const eligible = mainRosterFighters(save).filter(
    (f) => f.retired && f.hallOfFameYear === null && f.retirementDate && yearOf(f.retirementDate) <= year - 2
  );
  const inducted: HallOfFameEntry[] = [];
  for (const f of eligible) {
    const score = hallOfFameScore(save, f);
    const votePct = clamp(score * 0.9 + rng.normal(0, 7), 0, 100);
    if (votePct >= 72) {
      f.hallOfFameYear = year;
      const reigns = save.history.reigns.filter((r) => r.fighterId === f.id);
      const entry: HallOfFameEntry = {
        fighterId: f.id,
        year,
        votePct: Math.round(votePct),
        summary: `${f.name} retired ${f.retirementDate ? `on ${formatDate(f.retirementDate)} ` : ''}with a record of ${f.record.wins}-${f.record.losses}-${f.record.draws}, ${reigns.length} title reign${reigns.length === 1 ? '' : 's'} and ${reigns.reduce((s, r) => s + r.defenses, 0)} defenses.`,
      };
      save.history.hallOfFame.push(entry);
      inducted.push(entry);
      pushNews(save, {
        date: save.date,
        headline: `${f.name} is inducted into the Hall of Fame`,
        body: entry.summary,
        tags: ['hall-of-fame'],
        fighterIds: [f.id],
        importance: 4,
      });
    }
  }
  return inducted;
}

/** Title lineage for a division, newest first. */
export function titleLineage(save: SaveGame, divisionId: string) {
  return save.history.reigns
    .filter((r) => r.divisionId === divisionId && !r.isInterim)
    .sort((a, b) => (a.wonOn < b.wonOn ? 1 : -1))
    .map((r) => ({
      ...r,
      fighterName: save.fighters[r.fighterId]?.name ?? 'Unknown',
      days: daysBetween(r.wonOn, r.lostOn ?? save.date),
    }));
}

export function retirementNews(save: SaveGame, fighter: Fighter, reason: string, date: IsoDate): void {
  save.history.retirements.push({ fighterId: fighter.id, date, reason });
  pushNews(save, {
    date,
    headline: `${fighter.name} retires`,
    body: `${fighter.name} finishes with a record of ${fighter.record.wins}-${fighter.record.losses}-${fighter.record.draws}. ${reason}`,
    tags: ['retirement'],
    fighterIds: [fighter.id],
    importance: fighter.titleReigns > 0 ? 4 : 2,
  });
}
