import { clamp, hashString } from '../rng';
import type { BoutId, FighterId, IsoDate } from '../types/common';
import type { Bout, FightResult } from '../types/fight';
import type { Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { applyRelationship, getRelationship } from './relationships';
import { applyPopularity } from './economy';
import { pushNews } from './history';
import { canCompete } from './health';
import { makeCallout, type CalloutTone } from './relationships';
import { Rng } from '../rng';

function relKey(a: FighterId, b: FighterId): string {
  return [a, b].sort().join('|');
}

export type PostFightInterviewTone = 'respectful' | 'confident' | 'provocative' | 'emotional' | 'showman';

export interface PostFightInterviewOption {
  tone: PostFightInterviewTone;
  label: string;
  quote: string;
  hint: string;
}

export interface PostFightInterviewPrompt {
  boutId: BoutId;
  fighterId: FighterId;
  opponentId: FighterId;
  role: 'winner' | 'loser';
  promotionScale: number;
  headline: string;
  question: string;
  contextSummary: string;
  options: PostFightInterviewOption[];
  calloutTargetId: FighterId | null;
}

export interface PostFightInterviewRecord {
  boutId: BoutId;
  fighterId: FighterId;
  role: 'winner' | 'loser';
  tone: PostFightInterviewTone;
  quote: string;
  headline: string;
  date: IsoDate;
  fameDelta: number;
  fanDelta: number;
  rivalryDelta: number;
  calloutTargetId: FighterId | null;
  opponentResponse?: string | null;
}

function promotionImportanceScale(bout: Bout, result: FightResult, save: SaveGame): number {
  const event = save.events[bout.eventId];
  let scale = 1.0;
  if (bout.isAmateur || Boolean(save.fighters[bout.fighterAId]?.circuit)) scale = 0.55;
  else if (event?.tier === 'numbered-ppv') scale = 1.4;
  else if (event?.tier === 'fight-night') scale = 1.05;
  if (result.isTitleFight || result.isInterimTitleFight) scale *= 1.35;
  else if (bout.isMainEvent) scale *= 1.2;
  return clamp(scale, 0.45, 2.0);
}

/**
 * Determines whether the bout warrants an optional loser octagon interview (close, dramatic,
 * title, rivalry, or career-defining fights).
 */
export function isLoserInterviewEligible(bout: Bout, result: FightResult, save: SaveGame): boolean {
  if (result.isTitleFight || result.isInterimTitleFight) return true;
  if (bout.isMainEvent) return true;
  if (result.method === 'decision-split' || result.method === 'decision-majority') return true;
  if (result.endRound >= result.scheduledRounds && result.method !== 'decision-unanimous') return true;
  const rel = save.relationships?.[relKey(result.fighterAId, result.fighterBId)];
  if (rel && rel.rivalry >= 30) return true;
  if (result.fightOfTheNight || result.performanceBonusIds.length > 0) return true;
  return false;
}

/**
 * Builds an event-grounded post-fight octagon interview strictly from actual bout events.
 * Never invents knockdowns, rounds, or rivalries that did not occur.
 */
export function buildPostFightInterview(
  save: SaveGame,
  bout: Bout,
  result: FightResult,
  fighterId: FighterId
): PostFightInterviewPrompt | null {
  if (result.method === 'no-contest' || !result.winnerId) return null;
  if (fighterId !== result.fighterAId && fighterId !== result.fighterBId) return null;
  const existing = save.postFightInterviews?.[`${bout.id}:${fighterId}`];
  if (existing) return null;

  const isWinner = result.winnerId === fighterId;
  if (!isWinner && !isLoserInterviewEligible(bout, result, save)) return null;

  const me = save.fighters[fighterId];
  const oppId = fighterId === result.fighterAId ? result.fighterBId : result.fighterAId;
  const opp = save.fighters[oppId];
  if (!me || !opp) return null;

  const scale = promotionImportanceScale(bout, result, save);
  const rel = getRelationship(save, fighterId, oppId);
  const isRivalry = Boolean(rel && rel.rivalry >= 30);
  const isFinish =
    result.method === 'ko' ||
    result.method === 'tko-strikes' ||
    result.method === 'tko-ground-strikes' ||
    result.method === 'submission' ||
    result.method === 'technical-submission' ||
    result.method === 'doctor-stoppage';
  const isClose = result.method === 'decision-split' || result.method === 'decision-majority';
  const isSub = result.method === 'submission' || result.method === 'technical-submission';
  const isKo = result.method === 'ko' || result.method === 'tko-strikes' || result.method === 'tko-ground-strikes';
  const kdsScored = (result.events ?? []).filter((e) => e.actorId === fighterId && e.tags.includes('knockdown')).length;
  const traits = new Set(me.personality?.traits ?? []);

  // Choose a realistic callout target strictly respecting organization, ranking, form, rivalry, and availability.
  const calloutTargetId = isWinner ? selectRealisticCalloutTarget(save, me, oppId) : null;
  const calloutName = calloutTargetId ? save.fighters[calloutTargetId]?.name ?? 'a worthy contender' : 'the division';

  const contextParts: string[] = [];
  if (result.isTitleFight) contextParts.push('Championship bout');
  else if (result.isInterimTitleFight) contextParts.push('Interim title bout');
  if (isKo) contextParts.push(`${result.method === 'ko' ? 'KO' : 'TKO'} in round ${result.endRound}`);
  else if (isSub) contextParts.push(`Submission (${result.submissionName ?? 'tap'}) in round ${result.endRound}`);
  else if (isClose) contextParts.push('Razor-close decision');
  else contextParts.push(`Decision after ${result.endRound} rounds`);
  if (kdsScored > 0) contextParts.push(`${kdsScored} knockdown${kdsScored > 1 ? 's' : ''}`);
  if (isRivalry) contextParts.push('Heated rivalry');

  const headline = isWinner
    ? result.isTitleFight
      ? `${me.name} on winning the belt`
      : `Octagon interview: ${me.name} reacts to ${isFinish ? 'the finish' : 'the victory'}`
    : `Octagon interview: ${me.name} after ${isClose ? 'a narrow loss' : 'a tough battle'}`;

  const question = isWinner
    ? isFinish
      ? isKo
        ? `You stopped ${opp.name} in round ${result.endRound}${kdsScored > 0 ? ' after putting them on the canvas' : ''}. Walk us through that moment and what comes next.`
        : `You locked up the ${result.submissionName ?? 'submission'} in round ${result.endRound}. How sweet is getting that tap tonight?`
      : isClose
        ? `The judges saw it your way in a razor-close fight with ${opp.name}. What separated you tonight?`
        : `A composed win over ${opp.name} across ${result.endRound} rounds. Who do you want next?`
    : isClose
      ? `Many fans thought that bout could have gone either way. How are you processing the result tonight?`
      : `That was a defining test against ${opp.name}. What is your message to your team and the fans right now?`;

  const options: PostFightInterviewOption[] = isWinner
    ? [
        {
          tone: 'respectful',
          label: 'Respectful',
          quote: `Full respect to ${opp.name} and their team for stepping in here. We prepared hard, stuck to the plan, and I am grateful for the win.`,
          hint: traits.has('humble') ? 'Matches your humble nature (+relationship, steady fans).' : 'Professional tone (+respect, steady popularity).',
        },
        {
          tone: 'confident',
          label: 'Confident',
          quote: isFinish
            ? `I told everyone we were going to find the opening and end it. Round ${result.endRound}, game plan executed. Give me ${calloutName} next.`
            : `I controlled the moments that mattered and proved I belong right at the top. Bring me ${calloutName}.`,
          hint: 'Positions you for bigger fights and title momentum.',
        },
        {
          tone: 'provocative',
          label: 'Provocative',
          quote: `There was never any doubt in that cage. ${opp.name} was out of their depth, and ${calloutName}, if you stop hiding, sign the contract.`,
          hint: 'Sparks rivalries and buzz; polarizes some fans.',
        },
        {
          tone: 'emotional',
          label: 'Emotional',
          quote: `You have no idea what this camp took out of us. Every sacrifice paid off tonight under these lights. This win belongs to my whole circle.`,
          hint: 'Connects deeply with fans after a hard camp or stakes.',
        },
        {
          tone: 'showman',
          label: 'Showman',
          quote: `Did you enjoy the show? That is why people tune in every time I make the walk. Line up ${calloutName} and let us sell out the next arena!`,
          hint: traits.has('showman') || traits.has('charismatic') ? 'Big fame boost suited to your persona.' : 'Raises star power and media interest.',
        },
      ]
    : [
        {
          tone: 'respectful',
          label: 'Respectful',
          quote: `Credit to ${opp.name}, they earned the nod tonight. I will watch the tape, fix the mistakes, and come back sharper.`,
          hint: 'Keeps goodwill high with fans and matchmakers.',
        },
        {
          tone: 'confident',
          label: 'Confident',
          quote: isClose
            ? `Everyone who watched knows how tight that was. Run it back and I leave zero doubt the second time.`
            : `A setback does not change who I am. Give me a quick turnaround and watch what happens next.`,
          hint: 'Signals ambition for a rematch or quick return.',
        },
        {
          tone: 'provocative',
          label: 'Provocative',
          quote: isClose
            ? `Those scorecards were a joke. ${opp.name} knows they did not beat me. Stop protecting them and book the rematch.`
            : `Lucky night for ${opp.name}. When I am healthy and back in there, it goes very differently.`,
          hint: 'Fuels rematch heat and rivalry.',
        },
        {
          tone: 'emotional',
          label: 'Emotional',
          quote: `It hurts to come up short in front of everyone who believed in me. Thank you to my coaches and family. I am not done.`,
          hint: 'Earns genuine fan sympathy and loyalty.',
        },
        {
          tone: 'showman',
          label: 'Showman',
          quote: `Win or lose, we gave the crowd a war! You know my name, and I guarantee the comeback is going to steal headlines.`,
          hint: 'Protects fame even after a loss.',
        },
      ];

  return {
    boutId: bout.id,
    fighterId,
    opponentId: oppId,
    role: isWinner ? 'winner' : 'loser',
    promotionScale: scale,
    headline,
    question,
    contextSummary: contextParts.join(' · '),
    options,
    calloutTargetId,
  };
}

function applyPersonaNudge(fighter: Fighter, tone: PostFightInterviewTone): void {
  if (!fighter.personality) return;
  if (tone === 'showman' || tone === 'provocative') {
    fighter.personality.charisma = clamp(fighter.personality.charisma + 1, 0, 100);
  }
  if (tone === 'provocative') {
    fighter.personality.ego = clamp(fighter.personality.ego + 2, 0, 100);
  }
  if (tone === 'respectful' || tone === 'emotional') {
    fighter.personality.ego = clamp(fighter.personality.ego - 1, 0, 100);
  }
}

/**
 * Resolves a player's octagon interview answer and persists effects scaled by event importance.
 */
export function answerPostFightInterview(
  save: SaveGame,
  boutId: BoutId,
  fighterId: FighterId,
  tone: PostFightInterviewTone
): PostFightInterviewRecord | null {
  const bout = save.bouts[boutId];
  const result = bout?.resultId ? save.history.results[bout.resultId] : null;
  if (!bout || !result) return null;

  const prompt = buildPostFightInterview(save, bout, result, fighterId);
  if (!prompt) return null;
  const chosen = prompt.options.find((o) => o.tone === tone);
  if (!chosen) return null;

  const me = save.fighters[fighterId];
  const opp = save.fighters[prompt.opponentId];
  if (!me || !opp) return null;

  const s = prompt.promotionScale;
  const traits = new Set(me.personality?.traits ?? []);
  const winMult = prompt.role === 'winner' ? 1.0 : 0.6;
  const seedMod = (hashString(`pfint:${boutId}:${fighterId}:${tone}`) % 3) - 1;

  let fanDelta = 0;
  let fameDelta = 0;
  let rivalryDelta = 0;

  switch (tone) {
    case 'respectful':
      fanDelta = Math.round((4 + (traits.has('humble') ? 2 : 0)) * s * winMult);
      fameDelta = Math.round(2 * s * winMult);
      rivalryDelta = -4;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
      break;
    case 'confident':
      fanDelta = Math.round((5 + (traits.has('confident') ? 2 : 0)) * s * winMult);
      fameDelta = Math.round(4 * s * winMult);
      rivalryDelta = prompt.calloutTargetId ? 6 : 2;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
      break;
    case 'provocative':
      fanDelta = Math.round((4 + seedMod) * s * winMult);
      fameDelta = Math.round((7 + (traits.has('arrogant') || traits.has('hot-tempered') ? 2 : 0)) * s * winMult);
      rivalryDelta = 14;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 1, 0, 100);
      break;
    case 'emotional':
      fanDelta = Math.round((6 + (prompt.role === 'loser' ? 3 : 1)) * s * winMult);
      fameDelta = Math.round(3 * s * winMult);
      rivalryDelta = 0;
      break;
    case 'showman':
      fanDelta = Math.round((6 + (traits.has('showman') || traits.has('charismatic') ? 3 : 0)) * s * winMult);
      fameDelta = Math.round((8 + (traits.has('showman') ? 3 : 0)) * s * winMult);
      rivalryDelta = prompt.calloutTargetId ? 8 : 4;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 3, 0, 100);
      break;
  }

  applyPopularity(me, { delta: fanDelta * 0.45, regional: {}, reasons: [`Post-fight interview (${tone})`] });
  if (me.fame) {
    me.fame.recognition = clamp(me.fame.recognition + fameDelta * 0.45, 0, 100);
    me.fame.casualInterest = clamp(me.fame.casualInterest + fameDelta * 0.4, 0, 100);
    me.fame.drawingPower = clamp(me.fame.drawingPower + fameDelta * 0.35, 0, 100);
    if (tone === 'respectful' || tone === 'emotional') {
      me.fame.favorability = clamp(me.fame.favorability + 2.5, 0, 100);
    } else if (tone === 'provocative') {
      me.fame.controversy = clamp(me.fame.controversy + 4, 0, 100);
    }
  }
  if (rivalryDelta !== 0) {
    applyRelationship(
      save,
      fighterId,
      prompt.opponentId,
      { rivalry: rivalryDelta, respect: tone === 'respectful' ? 8 : tone === 'provocative' ? -8 : 0 },
      tone === 'provocative' ? 'insult' : tone === 'respectful' ? 'compliment' : 'press',
      `Post-fight octagon interview (${tone}).`
    );
    if (prompt.calloutTargetId && prompt.calloutTargetId !== prompt.opponentId && rivalryDelta > 0) {
      applyRelationship(
        save,
        fighterId,
        prompt.calloutTargetId,
        { rivalry: Math.round(rivalryDelta * 0.7) },
        'callout',
        `Called out by ${me.name} inside the octagon.`
      );
    }
  }
  if (prompt.calloutTargetId && prompt.calloutTargetId !== prompt.opponentId && (tone === 'confident' || tone === 'provocative' || tone === 'showman')) {
    const alreadyOpen = Object.values(save.callouts ?? {}).some(
      (c) => c.status === 'open' && c.fromId === fighterId && c.toId === prompt.calloutTargetId
    );
    if (!alreadyOpen) {
      const calloutTone: CalloutTone = tone === 'provocative' ? 'aggressive' : tone === 'showman' ? 'promotional' : 'confident';
      makeCallout(save, fighterId, prompt.calloutTargetId, calloutTone, new Rng(hashString(`pfcall:${boutId}:${fighterId}`)));
    }
  }
  applyPersonaNudge(me, tone);

  const oppTraits = new Set(opp.personality?.traits ?? []);
  const oppHot = oppTraits.has('hot-tempered') || oppTraits.has('arrogant') || oppTraits.has('showman') || (opp.personality?.ego ?? 50) >= 70;
  const oppRespectful = oppTraits.has('humble') || oppTraits.has('respectful') || oppTraits.has('calm') || (opp.personality?.ego ?? 50) <= 42;
  let opponentResponse: string;
  if (tone === 'provocative') {
    opponentResponse = oppHot
      ? `"Run it back if you dare. Next time I leave you out cold."`
      : oppRespectful
        ? `"Keep talking. The sport remembers how you carry yourself."`
        : `"If the promotion books it again, I'll gladly answer inside the cage."`;
    applyRelationship(save, opp.id, fighterId, { rivalry: oppHot ? 5 : 2, respect: oppRespectful ? -3 : -1 }, 'press', `${opp.name} reacted to post-fight remarks.`);
  } else if (tone === 'respectful' || tone === 'emotional') {
    opponentResponse = oppRespectful
      ? `"All respect to ${me.lastName} and the whole camp. We left everything out there."`
      : oppHot
        ? `"Respect after the bell is fine, but I still believe I'm the better fighter."`
        : `"Credit to ${me.name} tonight. We'll go back to work and come back sharper."`;
    if (oppRespectful) {
      applyRelationship(save, opp.id, fighterId, { respect: 4 }, 'compliment', `${opp.name} appreciated the post-fight respect.`);
    }
  } else if (tone === 'showman') {
    opponentResponse = oppHot
      ? `"Enjoy the spotlight while it lasts. Our paths will cross again."`
      : `"People tuned in for a show, and both corners delivered."`;
  } else {
    opponentResponse = oppHot
      ? `"Say whatever makes you feel good tonight. I want the rematch."`
      : `"Fair play. Congratulations on the performance."`;
  }

  const record: PostFightInterviewRecord = {
    boutId,
    fighterId,
    role: prompt.role,
    tone,
    quote: chosen.quote,
    headline: prompt.headline,
    date: save.date,
    fameDelta,
    fanDelta,
    rivalryDelta,
    calloutTargetId: prompt.calloutTargetId,
    opponentResponse,
  };

  if (!save.postFightInterviews) save.postFightInterviews = {};
  save.postFightInterviews[`${boutId}:${fighterId}`] = record;

  pushNews(save, {
    date: save.date,
    headline: `${me.name}: "${chosen.quote.slice(0, 88)}${chosen.quote.length > 88 ? '...' : ''}"`,
    body: `${me.name} spoke inside the octagon after facing ${opp.name} (${prompt.contextSummary}).`,
    tags: ['interview', 'octagon', tone],
    fighterIds: [fighterId, opp.id],
    importance: result.isTitleFight ? 4 : bout.isMainEvent ? 3 : 2,
  });

  return record;
}

/** Normalized organization key for a fighter (`ufc` for main roster, promotion id for regional/amateur). */
export function organizationKeyOf(fighter: Fighter): string {
  if (!fighter.circuit) return 'ufc';
  return fighter.circuit.replace(':amateur', '');
}

/**
 * Selects a realistic post-fight octagon callout target.
 * - Strictly prefers fighters in the same organization and division.
 * - Unranked newcomers are steered toward other unranked fighters (never casually the champion).
 * - Ranked #11-#15 target nearby or slightly higher opponents; top 5 can target elites & champion.
 * - Excludes retired, inactive, medically unavailable, booked fighters, and duplicate open callouts.
 * - Never books a fight directly; callers only create a challenge that can be accepted or rejected.
 */
export function selectRealisticCalloutTarget(
  save: SaveGame,
  me: Fighter,
  excludeOpponentId: FighterId | null
): FighterId | null {
  const myOrg = organizationKeyOf(me);
  const myRank = me.isChampion ? 0 : me.ranking;
  const divTable = save.rankings[me.divisionId];
  const openTo = new Set(
    Object.values(save.callouts ?? {})
      .filter((c) => c.status === 'open' && c.fromId === me.id && c.expiresOn >= save.date)
      .map((c) => c.toId)
  );

  const candidates = Object.values(save.fighters).filter((f) => {
    if (f.id === me.id || f.id === excludeOpponentId) return false;
    if (f.retired || f.activityStatus !== 'active') return false;
    if (f.divisionId !== me.divisionId) return false;
    if (organizationKeyOf(f) !== myOrg) return false;
    if (f.nextBoutId) return false;
    if (!canCompete(f, save.date).ok) return false;
    if (openTo.has(f.id)) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  // Regional fighters do not target UFC rankings; match on proximity of wins/popularity/rivalry.
  if (myOrg !== 'ufc') {
    const scored = candidates.map((f) => {
      const rel = getRelationship(save, me.id, f.id);
      const recordGap = Math.abs((f.record.wins - f.record.losses) - (me.record.wins - me.record.losses));
      const score =
        40 -
        recordGap * 4 +
        (f.winStreak >= 2 ? 8 : 0) +
        ((rel?.rivalry ?? 0) >= 25 ? 24 : 0) +
        clamp(f.popularity * 0.25, 0, 12);
      return { f, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.f.id ?? null;
  }

  // Main roster UFC merit rules.
  const isChamp = divTable?.championId === me.id || me.isChampion;
  const isNewcomerUnranked = myRank === null && me.winStreak < 3 && me.ufcRecord.wins < 3;
  const scored: { f: Fighter; score: number }[] = [];

  for (const f of candidates) {
    const fIsChamp = divTable?.championId === f.id || f.isChampion;
    const fRank = fIsChamp ? 0 : f.ranking;
    const rel = getRelationship(save, me.id, f.id);
    const hotRivalry = (rel?.rivalry ?? 0) >= 40;
    const hasHistory = (rel?.fights.length ?? 0) > 0;

    // Hard merit walls so newcomers never casually call out the champion or top 5.
    if (fIsChamp && !isChamp) {
      const champEligible =
        (myRank !== null && myRank <= 5 && me.lossStreak === 0) ||
        (myRank !== null && myRank <= 8 && me.winStreak >= 4) ||
        (hotRivalry && myRank !== null && myRank <= 10);
      if (!champEligible) continue;
    }
    if (myRank === null) {
      if (fIsChamp) continue;
      if (fRank !== null && fRank <= 5) continue;
      if (isNewcomerUnranked && fRank !== null && !hotRivalry) continue;
      if (!isNewcomerUnranked && fRank !== null && fRank < 10 && !hotRivalry) continue;
    } else if (!isChamp) {
      // Ranked fighters gradually climb rather than jumping 14 spots on an ordinary win.
      if (fRank !== null && myRank - fRank > (hotRivalry ? 7 : 5)) continue;
      if (fRank === null && myRank <= 10 && !hotRivalry && !hasHistory) continue;
    }

    let score = 20;
    if (myRank === null) {
      if (fRank === null) {
        score += 35 - Math.abs(f.ufcRecord.wins - me.ufcRecord.wins) * 3;
      } else {
        score += 26 - Math.abs(14 - fRank) * 2;
      }
    } else if (isChamp) {
      if (fRank !== null && fRank <= 5) score += 45 - fRank * 4;
      else if (fRank !== null && fRank <= 10) score += 18;
      else continue;
    } else if (fRank !== null) {
      const stepUp = myRank - fRank; // positive means calling up
      if (stepUp >= 1 && stepUp <= 4) score += 42 - stepUp * 2;
      else if (stepUp === 0) score += 30;
      else if (stepUp < 0 && stepUp >= -3) score += 16 + stepUp * 3;
      else score += 8;
      if (fIsChamp) score += me.winStreak >= 2 ? 20 : 8;
    } else {
      score += 6;
    }

    if (f.winStreak >= 2) score += 6;
    if (f.lossStreak >= 2) score -= 8;
    if (hotRivalry) score += 26;
    if (hasHistory) score += 10;
    score += clamp(f.popularity * 0.15, 0, 14);
    scored.push({ f, score });
  }

  if (scored.length === 0) {
    // Fallback strictly to same-org unranked or closest-ranked available fighter (never champion for unranked).
    const safe = candidates
      .filter((f) => !(divTable?.championId === f.id && (myRank === null || myRank > 5)))
      .sort((a, b) => Math.abs((a.ranking ?? 20) - (myRank ?? 20)) - Math.abs((b.ranking ?? 20) - (myRank ?? 20)));
    return safe[0]?.id ?? null;
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.f.id ?? null;
}

