import { clamp, hashString, Rng } from '../rng';
import type { BoutId, FighterId, IsoDate } from '../types/common';
import { METHOD_PHRASE, type Bout, type FightResult } from '../types/fight';
import { ovrDisplayed, type Fighter } from '../types/fighter';
import type { PersonalityTrait } from '../types/identity';
import type { SaveGame } from '../types/save';
import { applyPopularity } from './economy';
import { generateSponsorOffer, sponsorsFor } from './finance';
import { canCompete } from './health';
import { pushNews } from './history';
import { addInboxMessage } from './inbox';
import { applyRelationship, getRelationship, makeCallout, type CalloutTone } from './relationships';

function relKey(a: FighterId, b: FighterId): string {
  return [a, b].sort().join('|');
}

export type PostFightInterviewTone = 'respectful' | 'confident' | 'provocative' | 'emotional' | 'showman';

export type InterviewScenario =
  | 'title-win'
  | 'ko-quick-win'
  | 'ko-win'
  | 'sub-quick-win'
  | 'sub-win'
  | 'underdog-upset-win'
  | 'bloody-grueling-win'
  | 'close-war-win'
  | 'decision-win'
  | 'rivalry-win'
  | 'loss-title'
  | 'loss-close'
  | 'loss-bloody-war'
  | 'loss-finish'
  | 'loss-decision';

export interface PostFightBoutFacts {
  isWinner: boolean;
  isFinish: boolean;
  isKo: boolean;
  isSub: boolean;
  isDoctorStoppage: boolean;
  isDecision: boolean;
  isSplitOrMajority: boolean;
  isCloseDecision: boolean;
  isLongCloseFight: boolean;
  isQuickFinish: boolean;
  isUltraQuickFinish: boolean;
  isBloodyGrueling: boolean;
  isUnderdogUpset: boolean;
  isTitle: boolean;
  isInterim: boolean;
  isMainEvent: boolean;
  isRivalry: boolean;
  isRematch: boolean;
  isRegional: boolean;
  isAmateur: boolean;
  isDebut: boolean;
  kdsScored: number;
  kdsSuffered: number;
  subAttempts: number;
  takedownsScored: number;
  endRound: number;
  endTimeSeconds: number;
  scheduledRounds: number;
  myOvr: number;
  oppOvr: number;
  totalCuts: number;
  totalSwelling: number;
  damageTaken: number;
  submissionLabel: string;
  strikeLabel: string | null;
  timeText: string;
  promotionName: string;
  scenarios: InterviewScenario[];
  primaryScenario: InterviewScenario;
}

export interface PostFightInterviewOption {
  tone: PostFightInterviewTone;
  label: string;
  quote: string;
  quoteId: string;
  hint: string;
}

export interface PostFightInterviewPrompt {
  boutId: BoutId;
  fighterId: FighterId;
  opponentId: FighterId;
  role: 'winner' | 'loser';
  promotionScale: number;
  scenario: InterviewScenario;
  scenarios: InterviewScenario[];
  questionId: string;
  headline: string;
  question: string;
  personalityNote: string | null;
  contextSummary: string;
  options: PostFightInterviewOption[];
  calloutTargetId: FighterId | null;
  calloutTargetName: string | null;
}

export interface PostFightInterviewRecord {
  boutId: BoutId;
  fighterId: FighterId;
  role: 'winner' | 'loser';
  tone: PostFightInterviewTone;
  quote: string;
  quoteId?: string;
  questionId?: string;
  question?: string;
  scenario?: InterviewScenario;
  headline: string;
  date: IsoDate;
  fameDelta: number;
  fanDelta: number;
  mediaDelta?: number;
  sponsorAppealDelta?: number;
  sponsorOpportunity?: string | null;
  rivalryDelta: number;
  calloutTargetId: FighterId | null;
  opponentResponse?: string | null;
  opponentReactionTone?: string | null;
  isAi?: boolean;
}

interface QuestionTemplate {
  id: string;
  scenarios: InterviewScenario[];
  /** Optional traits that make this question fit the fighter's personality. */
  traits?: PersonalityTrait[];
  minEgo?: number;
  maxEgo?: number;
  minCharisma?: number;
  text: (ctx: { me: Fighter; opp: Fighter; facts: PostFightBoutFacts; calloutName: string }) => string;
}

interface QuoteTemplate {
  id: string;
  quote: (ctx: { me: Fighter; opp: Fighter; facts: PostFightBoutFacts; calloutName: string }) => string;
  traits?: PersonalityTrait[];
  minEgo?: number;
  maxEgo?: number;
}

type PersonalityBucket =
  | 'humble'
  | 'fiery'
  | 'showman'
  | 'analytical'
  | 'emotional'
  | 'funny'
  | 'reserved'
  | 'neutral';

function getPersonalityBucket(fighter: Fighter): PersonalityBucket {
  const traits = new Set(fighter.personality?.traits ?? []);
  const ego = fighter.personality?.ego ?? 50;
  const charisma = fighter.personality?.charisma ?? 50;
  if (traits.has('hot-tempered') || traits.has('arrogant') || traits.has('controversial') || ego >= 76) return 'fiery';
  if (traits.has('funny')) return 'funny';
  if (traits.has('showman') || (traits.has('charismatic') && charisma >= 65)) return 'showman';
  if (traits.has('humble') || traits.has('respectful') || traits.has('fan-friendly')) return 'humble';
  if (traits.has('strategic') || traits.has('disciplined') || traits.has('calculating') || traits.has('patient')) return 'analytical';
  if (traits.has('emotional') || traits.has('family-oriented') || traits.has('loyal')) return 'emotional';
  if (traits.has('reserved') || traits.has('private') || traits.has('awkward')) return 'reserved';
  return 'neutral';
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function cleanLabel(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  return raw.replace(/-/g, ' ');
}

function promotionImportanceScale(bout: Bout, result: FightResult, save: SaveGame): number {
  const event = save.events[bout.eventId];
  let scale = 1.0;
  if (bout.isAmateur || Boolean(save.fighters[bout.fighterAId]?.circuit?.endsWith(':am'))) scale = 0.55;
  else if (save.fighters[bout.fighterAId]?.circuit) scale = 0.72;
  else if (event?.tier === 'numbered-ppv') scale = 1.4;
  else if (event?.tier === 'fight-night') scale = 1.05;
  if (result.isTitleFight || result.isInterimTitleFight) scale *= 1.35;
  else if (bout.isMainEvent) scale *= 1.2;
  return clamp(scale, 0.45, 2.0);
}

/**
 * Extracts strictly real, verified facts from a completed bout.
 * Nothing in the interview prompt or quotes may claim an event that is false here.
 */
export function extractBoutFacts(
  save: SaveGame,
  bout: Bout,
  result: FightResult,
  fighterId: FighterId
): PostFightBoutFacts | null {
  const me = save.fighters[fighterId];
  const oppId = fighterId === result.fighterAId ? result.fighterBId : result.fighterAId;
  const opp = save.fighters[oppId];
  if (!me || !opp) return null;

  const isA = fighterId === result.fighterAId;
  const isWinner = result.winnerId === fighterId;
  const myTotals = isA ? result.totalsA : result.totalsB;
  const oppTotals = isA ? result.totalsB : result.totalsA;
  const myDmg = isA ? result.finalDamageA : result.finalDamageB;
  const oppDmg = isA ? result.finalDamageB : result.finalDamageA;

  const method = result.method;
  const isKo = method === 'ko' || method === 'tko-strikes' || method === 'tko-ground-strikes';
  const isSub = method === 'submission' || method === 'technical-submission';
  const isDoctorStoppage = method === 'doctor-stoppage';
  const isFinish = isKo || isSub || isDoctorStoppage || method === 'corner-stoppage' || method === 'retirement';
  const isDecision = method.startsWith('decision-') || method === 'technical-decision';
  const isSplitOrMajority = method === 'decision-split' || method === 'decision-majority';

  // Detect genuinely close scorecards without inventing closeness in a 30-27 shutout.
  let closeCardCount = 0;
  for (const sc of result.scorecards ?? []) {
    if (Math.abs(sc.totalA - sc.totalB) <= 1) closeCardCount++;
  }
  const strikeTotal = Math.max(1, myTotals.sigStrikesLanded + oppTotals.sigStrikesLanded);
  const strikeDiffRatio = Math.abs(myTotals.sigStrikesLanded - oppTotals.sigStrikesLanded) / strikeTotal;
  const isCloseDecision =
    isDecision &&
    (isSplitOrMajority ||
      closeCardCount >= Math.max(1, Math.ceil((result.scorecards?.length ?? 3) / 2)) ||
      (myTotals.sigStrikesLanded >= 25 && oppTotals.sigStrikesLanded >= 25 && strikeDiffRatio <= 0.16));

  const isLongCloseFight =
    result.endRound >= result.scheduledRounds &&
    (isCloseDecision || (result.fightQuality >= 74 && strikeDiffRatio <= 0.25 && oppTotals.sigStrikesLanded >= 25));

  const isQuickFinish = isFinish && result.endRound === 1 && (result.endTimeSeconds ?? 300) <= 180;
  const isUltraQuickFinish = isFinish && result.endRound === 1 && (result.endTimeSeconds ?? 300) <= 65;

  const events = result.events ?? [];
  const hasCutEvent = events.some(
    (e) =>
      e.damage?.cut >= 3 ||
      (e.tags ?? []).some((t) => t.includes('cut') || t.includes('blood') || t.includes('bleed') || t === 'doctor-check') ||
      (e.action.kind === 'referee' && e.action.name === 'doctor-check')
  );
  const totalCuts = (myDmg?.cut ?? 0) + (oppDmg?.cut ?? 0);
  const totalSwelling = (myDmg?.swelling ?? 0) + (oppDmg?.swelling ?? 0);
  const damageTaken = (myDmg?.head ?? 0) + (myDmg?.body ?? 0) + (myDmg?.cut ?? 0) * 1.5 + (myDmg?.swelling ?? 0);
  const oppDamageTaken = (oppDmg?.head ?? 0) + (oppDmg?.body ?? 0) + (oppDmg?.cut ?? 0) * 1.5 + (oppDmg?.swelling ?? 0);
  const isBloodyGrueling =
    isDoctorStoppage ||
    hasCutEvent ||
    totalCuts >= 10 ||
    totalSwelling >= 18 ||
    (result.endRound >= 3 && Math.max(damageTaken, oppDamageTaken) >= 48) ||
    (result.endRound >= 2 && damageTaken >= 32 && oppDamageTaken >= 32);

  const myOvr = ovrDisplayed(me.ratings);
  const oppOvr = ovrDisplayed(opp.ratings);
  const myRank = isA ? result.rankA : result.rankB;
  const oppRank = isA ? result.rankB : result.rankA;
  const rankUpset =
    isWinner &&
    oppRank !== undefined &&
    oppRank !== null &&
    (myRank === null || myRank === undefined || myRank - oppRank >= 5);
  const ratingUpset = isWinner && oppOvr - myOvr >= 6;
  const recordUpset =
    isWinner && opp.record.wins >= me.record.wins + 4 && opp.record.losses <= me.record.losses;
  const isUnderdogUpset = Boolean(isWinner && (rankUpset || ratingUpset || (recordUpset && oppOvr >= myOvr + 2)));

  const rel = getRelationship(save, fighterId, oppId);
  const isRivalry = Boolean(rel && rel.rivalry >= 30);
  const isRematch = Boolean(rel && (rel.fights?.length ?? 0) >= 2);
  const isTitle = Boolean(result.isTitleFight);
  const isInterim = Boolean(result.isInterimTitleFight);
  const isRegional = Boolean(me.circuit || save.events[bout.eventId]?.promotionId);
  const isAmateur = Boolean(bout.isAmateur || me.circuit?.endsWith(':am'));
  const isDebut = me.record.wins + me.record.losses + me.record.draws <= 1;

  const kdsScored = myTotals.knockdowns ?? events.filter((e) => e.actorId === fighterId && e.tags.includes('knockdown')).length;
  const kdsSuffered = oppTotals.knockdowns ?? events.filter((e) => e.actorId === oppId && e.tags.includes('knockdown')).length;
  const subAttempts = myTotals.submissionAttempts ?? 0;
  const takedownsScored = myTotals.takedownsLanded ?? 0;
  const promotionName = save.events[bout.eventId]?.promotionId ? 'the promotion' : 'the UFC';

  const scenarios: InterviewScenario[] = [];
  if (isWinner) {
    if (isTitle || isInterim) scenarios.push('title-win');
    if (isUnderdogUpset) scenarios.push('underdog-upset-win');
    if (isQuickFinish && isKo) scenarios.push('ko-quick-win');
    if (isKo) scenarios.push('ko-win');
    if (isQuickFinish && isSub) scenarios.push('sub-quick-win');
    if (isSub) scenarios.push('sub-win');
    if (isBloodyGrueling) scenarios.push('bloody-grueling-win');
    if (isLongCloseFight || isCloseDecision) scenarios.push('close-war-win');
    if (isRivalry) scenarios.push('rivalry-win');
    if (isDecision && !isCloseDecision) scenarios.push('decision-win');
    if (scenarios.length === 0) scenarios.push(isKo ? 'ko-win' : isSub ? 'sub-win' : isDecision ? 'decision-win' : 'ko-win');
  } else {
    if (isTitle || isInterim) scenarios.push('loss-title');
    if (isCloseDecision || isLongCloseFight) scenarios.push('loss-close');
    if (isBloodyGrueling) scenarios.push('loss-bloody-war');
    if (isFinish) scenarios.push('loss-finish');
    if (isDecision) scenarios.push('loss-decision');
    if (scenarios.length === 0) scenarios.push('loss-decision');
  }

  return {
    isWinner,
    isFinish,
    isKo,
    isSub,
    isDoctorStoppage,
    isDecision,
    isSplitOrMajority,
    isCloseDecision,
    isLongCloseFight,
    isQuickFinish,
    isUltraQuickFinish,
    isBloodyGrueling,
    isUnderdogUpset,
    isTitle,
    isInterim,
    isMainEvent: bout.isMainEvent,
    isRivalry,
    isRematch,
    isRegional,
    isAmateur,
    isDebut,
    kdsScored,
    kdsSuffered,
    subAttempts,
    takedownsScored,
    endRound: result.endRound,
    endTimeSeconds: result.endTimeSeconds ?? 300,
    scheduledRounds: result.scheduledRounds,
    myOvr,
    oppOvr,
    totalCuts,
    totalSwelling,
    damageTaken,
    submissionLabel: cleanLabel(result.submissionName, 'submission'),
    strikeLabel: result.finishingStrike ? cleanLabel(result.finishingStrike, 'strike') : null,
    timeText: formatClock(result.endTimeSeconds ?? 300),
    promotionName,
    scenarios,
    primaryScenario: scenarios[0],
  };
}

// ---------------------------------------------------------------------------
// Large, Event-Grounded Question Bank (Zero recycling across long careers!)
// ---------------------------------------------------------------------------

const QUESTION_BANK: QuestionTemplate[] = [
  // TITLE WIN
  { id: 'q-title-1', scenarios: ['title-win'], text: ({ facts }) => `${facts.isInterim ? 'Interim gold' : 'Undisputed gold'} is around your waist. What hit you the hardest when the ref raised your hand?` },
  { id: 'q-title-2', scenarios: ['title-win'], text: ({ opp }) => `You just took a championship fight against ${opp.name} and walked out with the belt. Who deserves the first shot at you?` },
  { id: 'q-title-3', scenarios: ['title-win'], text: ({ me }) => `Years of work led to this moment, ${me.firstName}. How does it actually feel hearing them call you champion?` },
  { id: 'q-title-4', scenarios: ['title-win'], traits: ['legacy-focused', 'disciplined', 'humble'], text: () => `Now that you hold the belt, what kind of champion do you want the division to remember you as?` },
  { id: 'q-title-5', scenarios: ['title-win'], traits: ['showman', 'arrogant', 'charismatic', 'money-motivated'], minEgo: 62, text: () => `The belt is yours and the cameras are all on you. How big does the next card need to be?` },
  { id: 'q-title-6', scenarios: ['title-win'], traits: ['family-oriented', 'emotional', 'loyal'], text: () => `Who is the first person in your corner or back home you want to thank with that strap over your shoulder?` },

  // QUICK KO WIN
  { id: 'q-koq-1', scenarios: ['ko-quick-win'], text: ({ opp, facts }) => `${facts.timeText} of round one! You didn't let ${opp.name} settle in at all. Did you see that opening immediately?` },
  { id: 'q-koq-2', scenarios: ['ko-quick-win'], text: ({ facts }) => `You barely broke a sweat before shutting the lights out at ${facts.timeText}${facts.strikeLabel ? ` with that ${facts.strikeLabel}` : ''}. Was that rehearsed in camp?` },
  { id: 'q-koq-3', scenarios: ['ko-quick-win'], text: ({ opp }) => `Blink and you missed it. When you threw that shot on ${opp.name}, did you know it was over right away?` },
  { id: 'q-koq-4', scenarios: ['ko-quick-win'], text: ({ calloutName }) => `That quick a finish barely leaves a scratch on you. Are you asking for a fast turnaround against ${calloutName}?` },
  { id: 'q-koq-5', scenarios: ['ko-quick-win'], traits: ['showman', 'arrogant', 'funny'], text: ({ facts }) => `The crowd was still finding their seats at ${facts.timeText}. Do you owe them a bonus line on the mic right now?` },

  // KO / TKO WIN
  { id: 'q-ko-1', scenarios: ['ko-win'], text: ({ opp, facts }) => `You stopped ${opp.name} in round ${facts.endRound}${facts.kdsScored > 0 ? ` after putting them down${facts.kdsScored > 1 ? ` ${facts.kdsScored} times` : ''}` : ''}. Take us through the finishing sequence.` },
  { id: 'q-ko-2', scenarios: ['ko-win'], text: ({ facts }) => `${facts.strikeLabel ? `That ${facts.strikeLabel}` : 'The final sequence'} in round ${facts.endRound} ended it on the spot. What read did you pick up before pulling the trigger?` },
  { id: 'q-ko-3', scenarios: ['ko-win'], text: ({ opp }) => `Power like that sends a message across the division. Were you surprised ${opp.name} couldn't survive the exchange?` },
  { id: 'q-ko-4', scenarios: ['ko-win'], text: ({ facts }) => `You stayed composed until round ${facts.endRound} and then closed the show. How much patience did that finish take?` },
  { id: 'q-ko-5', scenarios: ['ko-win'], traits: ['strategic', 'disciplined', 'patient'], text: () => `Talk us through the setup behind that stoppage. It looked like a trap your coaches drilled for weeks.` },
  { id: 'q-ko-6', scenarios: ['ko-win'], traits: ['aggressive', 'hot-tempered', 'arrogant'], text: ({ calloutName }) => `That is how you make a statement. Who in this division, ${calloutName} included, wants to stand in front of those hands next?` },
  { id: 'q-ko-7', scenarios: ['ko-win'], traits: ['humble', 'respectful'], text: ({ opp }) => `You delivered a sharp stoppage against a tough competitor in ${opp.name}. What did you notice about their toughness before it ended?` },

  // QUICK SUB WIN
  { id: 'q-subq-1', scenarios: ['sub-quick-win'], text: ({ facts }) => `A ${facts.submissionLabel} at ${facts.timeText} of the first round! Once you hit the mat, how fast did you know you had the tap?` },
  { id: 'q-subq-2', scenarios: ['sub-quick-win'], text: ({ opp, facts }) => `You wasted zero time locking up that ${facts.submissionLabel} on ${opp.name}. Did they give you the angle you expected?` },
  { id: 'q-subq-3', scenarios: ['sub-quick-win'], text: ({ facts }) => `Under a few minutes in the cage and a clean ${facts.submissionLabel} finish. Is this the easiest night of work on your resume?` },
  { id: 'q-subq-4', scenarios: ['sub-quick-win'], traits: ['funny', 'showman', 'confident'], text: () => `You didn't even get your hair messed up before getting that tap. Do you want back in the cage sooner rather than later?` },

  // SUBMISSION WIN
  { id: 'q-sub-1', scenarios: ['sub-win'], text: ({ facts }) => `You hunted that ${facts.submissionLabel} and got the finish in round ${facts.endRound}. Walk us through the moment it locked in.` },
  { id: 'q-sub-2', scenarios: ['sub-win'], text: ({ opp, facts }) => `${opp.name} fought hard to escape, yet you still finished with the ${facts.submissionLabel}. Where did you feel them break?` },
  { id: 'q-sub-3', scenarios: ['sub-win'], text: ({ facts }) => `${facts.subAttempts > 1 ? `After ${facts.subAttempts} submission threats, you finally broke through.` : 'One clean entry and the bout was over.'} How confident were you in your grappling tonight?` },
  { id: 'q-sub-4', scenarios: ['sub-win'], text: ({ opp }) => `Fans love a slick tap. How much did your coaches emphasize dragging ${opp.name} into deep water on the mat?` },
  { id: 'q-sub-5', scenarios: ['sub-win'], traits: ['strategic', 'disciplined', 'patient'], text: ({ facts }) => `The squeeze on that ${facts.submissionLabel} looked mechanical. How many reps in the room does a finish like that take?` },
  { id: 'q-sub-6', scenarios: ['sub-win'], traits: ['arrogant', 'confident', 'competitive'], text: () => `Everybody talks about striking, yet you just reminded the whole division what real grappling looks like. Who wants to test their neck next?` },

  // UNDERDOG UPSET WIN
  { id: 'q-upset-1', scenarios: ['underdog-upset-win'], text: ({ opp }) => `Almost nobody outside your camp picked you to beat ${opp.name} tonight. What kept you believing when the odds stacked against you?` },
  { id: 'q-upset-2', scenarios: ['underdog-upset-win'], text: ({ opp }) => `You walked in as the underdog and ruined ${opp.name}'s night. Did all that doubt fuel your camp?` },
  { id: 'q-upset-3', scenarios: ['underdog-upset-win'], text: () => `Every analyst had a narrative written before the bell, and you tore it up. What do you want to say to the people who counted you out?` },
  { id: 'q-upset-4', scenarios: ['underdog-upset-win'], text: ({ opp }) => `Beating a bigger name like ${opp.name} changes everything overnight. Are you ready for the spotlight that comes with this upset?` },
  { id: 'q-upset-5', scenarios: ['underdog-upset-win'], traits: ['humble', 'resilient', 'family-oriented'], text: () => `When the headlines write you off, it tests your circle. Who kept your head straight leading into tonight?` },
  { id: 'q-upset-6', scenarios: ['underdog-upset-win'], traits: ['showman', 'arrogant', 'controversial'], text: () => `You just busted everybody's picks on live television. How loud do you want to remind them right now?` },

  // BLOODY / GRUELING WIN
  { id: 'q-blood-1', scenarios: ['bloody-grueling-win'], text: ({ opp }) => `Look at both of you after that war. What did it take to stay composed through the blood and fatigue against ${opp.name}?` },
  { id: 'q-blood-2', scenarios: ['bloody-grueling-win'], text: ({ facts }) => `${facts.isDoctorStoppage ? 'The doctor had seen enough damage to stop it.' : 'Neither side took a backward step through all that damage.'} Was there a moment in there you had to dig deeper than ever before?` },
  { id: 'q-blood-3', scenarios: ['bloody-grueling-win'], text: () => `Cuts, swelling, heavy shots traded at close range. How proud are you of the grit you showed under fire tonight?` },
  { id: 'q-blood-4', scenarios: ['bloody-grueling-win'], text: ({ opp }) => `That was the kind of brutal fight fans remember for years. What does a scrap like this with ${opp.name} take out of a fighter?` },
  { id: 'q-blood-5', scenarios: ['bloody-grueling-win'], traits: ['fearless', 'resilient', 'aggressive'], text: () => `Most fighters wilt once the blood starts flowing. Why do you seem to wake up when things turn chaotic?` },

  // CLOSE / LONG WAR WIN
  { id: 'q-war-1', scenarios: ['close-war-win'], text: ({ opp, facts }) => `${facts.scheduledRounds} hard rounds and it could not have been tighter against ${opp.name}. When did you feel you pulled ahead on the cards?` },
  { id: 'q-war-2', scenarios: ['close-war-win'], text: ({ facts }) => `${facts.isSplitOrMajority ? 'A razor-close decision that had everyone holding their breath.' : 'Back and forth from the opening horn to the final bell.'} How nervous were you waiting for Bruce to read the scores?` },
  { id: 'q-war-3', scenarios: ['close-war-win'], text: ({ opp }) => `That was a coin flip on a lot of media cards. Do you think ${opp.name} deserves a rematch, or are you moving forward?` },
  { id: 'q-war-4', scenarios: ['close-war-win'], text: ({ facts }) => `In round ${facts.endRound}, both of you were emptying the tank. What did your corner scream at you to swing the final frame?` },
  { id: 'q-war-5', scenarios: ['close-war-win'], traits: ['perfectionist', 'strategic'], text: () => `Even with the win, it went down to the wire. Are you already picking apart what you want to tighten up before the next camp?` },

  // CLEAR DECISION WIN
  { id: 'q-dec-1', scenarios: ['decision-win'], text: ({ opp, facts }) => `You went all ${facts.endRound} rounds and solved ${opp.name} cleanly. Was the game plan to win every minute rather than force a reckless finish?` },
  { id: 'q-dec-2', scenarios: ['decision-win'], text: ({ facts }) => `Your composure held up from round one to round ${facts.endRound}${facts.takedownsScored >= 3 ? ` with ${facts.takedownsScored} takedowns along the way` : ''}. How satisfied are you with the output?` },
  { id: 'q-dec-3', scenarios: ['decision-win'], text: ({ calloutName }) => `A smart, disciplined win across the distance. Does that earn you a step up against ${calloutName} next?` },
  { id: 'q-dec-4', scenarios: ['decision-win'], text: ({ opp }) => `${opp.name} proved tough to put away tonight. Did they surprise you with anything inside the cage?` },
  { id: 'q-dec-5', scenarios: ['decision-win'], traits: ['perfectionist', 'aggressive'], text: () => `The judges had it clear, yet you looked hungry for the finish. Are you frustrated it reached the final bell?` },
  { id: 'q-dec-6', scenarios: ['decision-win'], traits: ['strategic', 'calm', 'disciplined'], text: () => `That looked like chess with four-ounce gloves. Which adjustment flipped the fight cleanly in your favor?` },

  // RIVALRY WIN
  { id: 'q-riv-1', scenarios: ['rivalry-win'], text: ({ opp }) => `There was real bad blood coming into this one with ${opp.name}. Is that chapter finally closed tonight, or is there still unfinished business?` },
  { id: 'q-riv-2', scenarios: ['rivalry-win'], text: ({ opp }) => `After everything said in the buildup, how satisfying is it leaving the cage with your hand raised over ${opp.name}?` },
  { id: 'q-riv-3', scenarios: ['rivalry-win'], text: () => `Rivalries can make fighters emotional. How hard was it blocking out the noise once the cage door shut?` },
  { id: 'q-riv-4', scenarios: ['rivalry-win'], traits: ['hot-tempered', 'controversial', 'arrogant'], text: ({ opp }) => `You had plenty to say about ${opp.name} all fight week. Does the win back up every word?` },

  // LOSS: TITLE
  { id: 'q-ltitle-1', scenarios: ['loss-title'], text: ({ opp }) => `Coming up short in a championship bout against ${opp.name} stings deeply. How do you process a night with stakes this high?` },
  { id: 'q-ltitle-2', scenarios: ['loss-title'], text: () => `You fought for the biggest prize in the sport tonight. What do you take away from sharing the cage under championship lights?` },
  { id: 'q-ltitle-3', scenarios: ['loss-title'], text: () => `Are you already thinking about earning your way back to another title shot, or taking time to reset first?` },

  // LOSS: CLOSE
  { id: 'q-lclose-1', scenarios: ['loss-close'], text: ({ opp }) => `Plenty of fans at cageside scored that fight for you against ${opp.name}. What went through your head when the cards were read?` },
  { id: 'q-lclose-2', scenarios: ['loss-close'], text: ({ facts }) => `That ${facts.isSplitOrMajority ? 'split decision' : 'razor-close verdict'} could easily have flipped. Do you feel you did enough to win?` },
  { id: 'q-lclose-3', scenarios: ['loss-close'], text: () => `When it is that close, one round or one exchange changes everything. Where do you think it slipped away?` },
  { id: 'q-lclose-4', scenarios: ['loss-close'], traits: ['competitive', 'stubborn', 'hot-tempered'], text: ({ opp }) => `Are you demanding an immediate rematch with ${opp.name}, or leaving it up to the matchmakers?` },

  // LOSS: BLOODY WAR
  { id: 'q-lwar-1', scenarios: ['loss-bloody-war'], text: ({ opp }) => `You gave everything you had through a brutal fight with ${opp.name}. The crowd is still on its feet for you. What do you want to tell them?` },
  { id: 'q-lwar-2', scenarios: ['loss-bloody-war'], text: () => `It took heavy damage and relentless pressure to keep you down tonight. How proud are you of the heart you showed?` },
  { id: 'q-lwar-3', scenarios: ['loss-bloody-war'], text: () => `Wars like that change careers even in defeat. How are you feeling physically right now, and what is next for recovery?` },

  // LOSS: FINISH
  { id: 'q-lfin-1', scenarios: ['loss-finish'], text: ({ opp, facts }) => `${opp.name} caught the opening in round ${facts.endRound}. Looking back, what changed the fight in that moment?` },
  { id: 'q-lfin-2', scenarios: ['loss-finish'], text: () => `Taking a stoppage loss in front of a loud arena is never easy. What is your message to your coaches and supporters tonight?` },
  { id: 'q-lfin-3', scenarios: ['loss-finish'], text: ({ opp }) => `Credit to ${opp.name} for finding the finish. Did something happen earlier that threw off your rhythm?` },
  { id: 'q-lfin-4', scenarios: ['loss-finish'], traits: ['resilient', 'disciplined', 'humble'], text: () => `Losses teach tough lessons. What is the first thing you will look at on the tape next week?` },

  // LOSS: DECISION
  { id: 'q-ldec-1', scenarios: ['loss-decision'], text: ({ opp, facts }) => `You battled through all ${facts.endRound} rounds, though the judges favored ${opp.name}. What adjustments were missing tonight?` },
  { id: 'q-ldec-2', scenarios: ['loss-decision'], text: () => `You had moments in there, just not quite enough to sway the scorecards. How quickly do you want to get back in the cage?` },
  { id: 'q-ldec-3', scenarios: ['loss-decision'], text: ({ opp }) => `What surprised you most about ${opp.name}'s pace and style over the distance?` },

  // PERSONALITY BONUS QUESTIONS (applicable across wins so fighters feel distinct!)
  { id: 'q-pers-showman', scenarios: ['ko-win', 'sub-win', 'decision-win', 'close-war-win', 'underdog-upset-win'], traits: ['showman', 'charismatic', 'fame-seeking'], minCharisma: 60, text: ({ calloutName }) => `This crowd eats out of your hand every time you grab the mic. Sell us on why ${calloutName} needs to be next.` },
  { id: 'q-pers-humble', scenarios: ['ko-win', 'sub-win', 'decision-win', 'close-war-win', 'underdog-upset-win'], traits: ['humble', 'team-oriented', 'loyal'], text: () => `You always deflect credit to your team when things go right. Who in your gym pushed you hardest for this night?` },
  { id: 'q-pers-money', scenarios: ['ko-win', 'sub-win', 'decision-win', 'title-win', 'underdog-upset-win'], traits: ['money-motivated', 'mercenary'], text: () => `Stock goes up with wins like this. Are you looking for a tougher ranking climb next, or the biggest paycheck available?` },
  { id: 'q-pers-reserved', scenarios: ['ko-win', 'sub-win', 'decision-win', 'close-war-win', 'loss-decision'], traits: ['reserved', 'private'], text: () => `You never say much during fight week and let your work talk. One honest line for the fans tonight?` },
  { id: 'q-pers-funny', scenarios: ['ko-win', 'sub-win', 'decision-win', 'ko-quick-win', 'sub-quick-win'], traits: ['funny'], text: () => `You kept grinning even under the lights. What is the first thing you are doing tonight once the doctors clear you?` },
  { id: 'q-pers-perf', scenarios: ['decision-win', 'close-war-win', 'ko-win', 'sub-win'], traits: ['perfectionist', 'strategic'], text: () => `Even after getting your hand raised, are you happy with how clean your performance looked, or already critiquing it?` },
];

// ---------------------------------------------------------------------------
// Diverse Response Quote Banks (5 tones x multiple event-grounded lines!)
// ---------------------------------------------------------------------------

function buildToneQuotes(
  tone: PostFightInterviewTone,
  facts: PostFightBoutFacts,
  me: Fighter,
  opp: Fighter,
  calloutName: string
): QuoteTemplate[] {
  const bucket = getPersonalityBucket(me);
  const w = facts.isWinner;

  if (w) {
    if (tone === 'respectful') {
      const base: QuoteTemplate[] = [
        { id: 'w-resp-1', quote: () => `All respect to ${opp.name} and their team for accepting this test. We prepared cleanly, followed the plan, and I am grateful to leave with the win.` },
        { id: 'w-resp-2', quote: () => `This sport is unforgiving, and ${opp.name} brought real grit tonight. Much respect to their camp and thank you to every fan in this building.` },
        { id: 'w-resp-3', quote: () => `I don't take a single walkout for granted. ${opp.name} pushed me to be sharp, and I am happy to shake hands and keep climbing.` },
      ];
      if (facts.isKo) base.push({ id: 'w-resp-ko', quote: () => `${opp.name} is tough as nails and stood right in front of me. I found the shot in round ${facts.endRound}, and I truly wish them a fast recovery.` });
      if (facts.isSub) base.push({ id: 'w-resp-sub', quote: () => `Huge credit to ${opp.name}'s defense on the mat. We drilled that ${facts.submissionLabel} relentlessly, and I am glad it clicked cleanly with nobody getting hurt.` });
      if (facts.isBloodyGrueling) base.push({ id: 'w-resp-blood', quote: () => `Nothing but warrior respect for ${opp.name}. We both left skin and blood in there tonight, and it takes two people to give fans a fight like that.` });
      if (facts.isUnderdogUpset) base.push({ id: 'w-resp-upset', quote: () => `Credit to ${opp.name} for taking the risk against a dangerous underdog. I believed in my coaches every single morning and stayed quiet until the bell.` });
      if (facts.isCloseDecision || facts.isLongCloseFight) base.push({ id: 'w-resp-close', quote: () => `That was razor-close and I have nothing but admiration for how hard ${opp.name} fought. If the promotion wants a second chapter someday, I respect that.` });
      if (facts.isTitle) base.push({ id: 'w-resp-title', quote: () => `${opp.name} fought like a true champion tonight. I am humbled to hold this belt and promise to defend it with honor against whoever earns it.` });
      if (bucket === 'humble') base.push({ id: 'w-resp-humble', quote: () => `I am just a small piece of a great team. Thank you to my coaches, training partners, and ${opp.name} for sharing this moment with me.` });
      return base;
    }

    if (tone === 'confident') {
      const base: QuoteTemplate[] = [
        { id: 'w-conf-1', quote: () => `We saw every habit on tape and executed cleanly. Put ${calloutName} in front of me next and watch the climb continue.` },
        { id: 'w-conf-2', quote: () => `I knew what I was walking into and never blinked. Every fight proves I belong right near the top. ${calloutName}, let's make it happen.` },
        { id: 'w-conf-3', quote: () => `That is what happens when preparation meets composure. I am getting better every camp, and ${calloutName} is the logical next step.` },
      ];
      if (facts.isQuickFinish) base.push({ id: 'w-conf-quick', quote: () => `When you touch someone cleanly at ${facts.timeText} of round one, there is nothing left to debate. Line up ${calloutName} quickly while I am fresh.` });
      if (facts.isKo) base.push({ id: 'w-conf-ko', quote: () => `I told my corner the timing was there, and in round ${facts.endRound} I closed the distance and ended it. ${calloutName}, keep those hands up.` });
      if (facts.isSub) base.push({ id: 'w-conf-sub', quote: () => `Once we hit the canvas I knew the ${facts.submissionLabel} was coming. My grappling speaks for itself. Bring me ${calloutName}.` });
      if (facts.isUnderdogUpset) base.push({ id: 'w-conf-upset', quote: () => `They put me down as the underdog because they haven't been watching closely. Now everybody knows I am a real problem for ${calloutName}.` });
      if (facts.isBloodyGrueling) base.push({ id: 'w-conf-blood', quote: () => `We went through the fire, took heavy shots, and I still broke them first. You can't break someone built like this.` });
      if (facts.isTitle) base.push({ id: 'w-conf-title', quote: () => `The belt belongs right here. I solved ${opp.name}, and I plan to stay on this throne for a long time. ${calloutName}, earn your shot.` });
      if (bucket === 'analytical') base.push({ id: 'w-conf-tech', quote: () => `We read the distance, denied their main entries, and took over cleanly. Against ${calloutName}, the puzzle is just as solvable.` });
      return base;
    }

    if (tone === 'provocative') {
      const base: QuoteTemplate[] = [
        { id: 'w-prov-1', quote: () => `${opp.name} had no answers from the opening horn. And ${calloutName}, stop protecting your spot and sign the contract.` },
        { id: 'w-prov-2', quote: () => `Everyone in this division keeps talking tough until the cage locks. ${calloutName}, you are next on my list if you don't run.` },
        { id: 'w-prov-3', quote: () => `That looked way easier than they promised. Keep feeding me names like ${opp.name} and watch me clear out ${calloutName} too.` },
      ];
      if (facts.isQuickFinish) base.push({ id: 'w-prov-quick', quote: () => `${facts.timeText}? I did harder rounds in warmups. ${calloutName}, tell the matchmakers you want no part of this speed.` });
      if (facts.isKo) base.push({ id: 'w-prov-ko', quote: () => `I promised to shut the lights off and ${opp.name} hit the mat in round ${facts.endRound}. ${calloutName}, bring a pillow next time.` });
      if (facts.isSub) base.push({ id: 'w-prov-sub', quote: () => `${opp.name} talked all week and still tapped out to a ${facts.submissionLabel}. Who else wants a free lesson on the ground?` });
      if (facts.isUnderdogUpset) base.push({ id: 'w-prov-upset', quote: () => `Every pick, every analyst, every doubter just got embarrassed tonight. Apologize later and book me with ${calloutName}.` });
      if (facts.isRivalry) base.push({ id: 'w-prov-riv', quote: () => `${opp.name} ran their mouth for months and folded when it counted. Case closed. Send ${calloutName} so I can keep collecting receipts.` });
      if (facts.isCloseDecision) base.push({ id: 'w-prov-close', quote: () => `Don't let the cards fool you, ${opp.name} spent the second half surviving. Next time I won't leave it to judges.` });
      if (bucket === 'fiery') base.push({ id: 'w-prov-fiery', quote: () => `Stop calling me respectful names and put the real killers in front of me. ${calloutName}, step up or get out of my division.` });
      return base;
    }

    if (tone === 'emotional') {
      const base: QuoteTemplate[] = [
        { id: 'w-emo-1', quote: () => `People only see the fifteen minutes under the lights, never the bruised ribs and quiet doubt during camp. This win means the world to my whole circle.` },
        { id: 'w-emo-2', quote: () => `I sacrificed time away from home, mornings I could barely walk, and every spare ounce of energy. Hearing the crowd tonight broke me in the best way.` },
        { id: 'w-emo-3', quote: () => `My coaches stayed in my corner when nobody else cared about my name. Every bit of this victory belongs to them and my family.` },
      ];
      if (facts.isUnderdogUpset) base.push({ id: 'w-emo-upset', quote: () => `When the whole world writes you off, the people who love you keep you upright. Tonight was for everyone who never stopped believing.` });
      if (facts.isBloodyGrueling) base.push({ id: 'w-emo-blood', quote: () => `I had blood in my eyes and my lungs were burning, yet I pictured my family watching from home and refused to fold.` });
      if (facts.isTitle) base.push({ id: 'w-emo-title', quote: () => `I dreamt of holding this belt since my first matted gym floor. Mom, coaches, friends, we actually did it!` });
      if (facts.isDebut) base.push({ id: 'w-emo-debut', quote: () => `Walking into this cage for the first time hit me right in the chest. Thank you for welcoming me into this stage.` });
      return base;
    }

    // showman
    const base: QuoteTemplate[] = [
      { id: 'w-show-1', quote: () => `Are you kidding me?! That is why you never blink when I make the walk! Put ${calloutName} on the poster and let's sell out the next arena!` },
      { id: 'w-show-2', quote: () => `The lights came on, the crowd roared, and we gave you pure fireworks. Matchmakers, cut the bonus check and dial ${calloutName}!` },
      { id: 'w-show-3', quote: () => `I came here to entertain, not play safe. Thank you to everyone roaring tonight. Who wants to headline the next show with me, ${calloutName}?` },
    ];
    if (facts.isQuickFinish) base.push({ id: 'w-show-quick', quote: () => `Did you even finish pouring your drink?! ${facts.timeText} in round one and goodnight! Book ${calloutName} before I even leave the building!` });
    if (facts.isKo) base.push({ id: 'w-show-ko', quote: () => `Frame that finish in round ${facts.endRound} and hang it in a museum! Nobody else drops bodies like this. ${calloutName}, step onto the stage!` });
    if (facts.isSub) base.push({ id: 'w-show-sub', quote: () => `Slick hands, slick hips, one nasty ${facts.submissionLabel} for the highlight reel! Give me ${calloutName} and watch the crowd go crazy!` });
    if (facts.isBloodyGrueling) base.push({ id: 'w-show-blood', quote: () => `Red canvas, loud building, zero quit! That is Fight of the Night money right there. Tell the bosses to double the bonus!` });
    if (facts.isUnderdogUpset) base.push({ id: 'w-show-upset', quote: () => `Hope you bet on the underdog tonight because I just paid everybody's dinner! ${calloutName}, you are next on the highlight tour!` });
    if (bucket === 'funny') base.push({ id: 'w-show-funny', quote: () => `I told my coach I had dinner reservations, so we wrapped it up nicely. Now somebody buy me a burger and book ${calloutName}!` });
    return base;
  }

  // LOSER QUOTES
  if (tone === 'respectful') {
    const base: QuoteTemplate[] = [
      { id: 'l-resp-1', quote: () => `Credit to ${opp.name}, they executed better when it mattered tonight. I will watch the tape, fix my mistakes, and come back sharper.` },
      { id: 'l-resp-2', quote: () => `No excuses from me. ${opp.name} earned that result inside the cage. Respect to their team and thank you to the fans.` },
      { id: 'l-resp-3', quote: () => `I came up short tonight, simple as that. Hats off to ${opp.name}. Back to the gym on Monday.` },
    ];
    if (facts.isBloodyGrueling) base.push({ id: 'l-resp-blood', quote: () => `We went through a war and ${opp.name} proved tough as iron. I am proud of the fight we both put on tonight.` });
    return base;
  }
  if (tone === 'confident') {
    const base: QuoteTemplate[] = [
      { id: 'l-conf-1', quote: () => `One night does not define what I can do in this sport. Give me a quick turnaround and watch me answer loudly.` },
      { id: 'l-conf-2', quote: () => `I know what went wrong already and I am hungry to fix it immediately. I will be back near the top sooner than people think.` },
    ];
    if (facts.isCloseDecision || facts.isLongCloseFight) base.push({ id: 'l-conf-close', quote: () => `Everybody who watched knows how razor-close that was. Run it back and I leave zero doubt for the judges.` });
    if (facts.isTitle) base.push({ id: 'l-conf-title', quote: () => `I belong in five-round title fights and I just proved it. I am coming right back for that belt.` });
    return base;
  }
  if (tone === 'provocative') {
    const base: QuoteTemplate[] = [
      { id: 'l-prov-1', quote: () => `Enjoy tonight while it lasts, ${opp.name}. Run that back when I am firing on all cylinders and see what happens.` },
      { id: 'l-prov-2', quote: () => `Lucky break for ${opp.name}. They didn't break me, and the next person in line pays for tonight.` },
    ];
    if (facts.isCloseDecision) base.push({ id: 'l-prov-close', quote: () => `Those scorecards were brutal. ${opp.name} knows they didn't clearly beat me. Stop hiding and sign the rematch.` });
    if (facts.isFinish) base.push({ id: 'l-prov-fin', quote: () => `They caught me once tonight, that doesn't make them better. Book it again before they run away with the hype.` });
    return base;
  }
  if (tone === 'emotional') {
    const base: QuoteTemplate[] = [
      { id: 'l-emo-1', quote: () => `It breaks my heart coming up short in front of everyone who sacrificed for me. I promise I am not done fighting.` },
      { id: 'l-emo-2', quote: () => `Standing here after a loss is the hardest part of this sport. Thank you to my coaches and family for holding me up tonight.` },
    ];
    if (facts.isBloodyGrueling) base.push({ id: 'l-emo-blood', quote: () => `I gave literally every drop of blood and energy I had left. It hurts coming up short after a war like that.` });
    return base;
  }
  // showman
  const base: QuoteTemplate[] = [
    { id: 'l-show-1', quote: () => `Win or lose, nobody leaves their seat when I step in here! Keep watching, because the comeback chapter is going to steal every headline.` },
    { id: 'l-show-2', quote: () => `Tip your cap to the fight we gave you tonight! Heal me up, put me back under the lights, and let's blow the roof off again.` },
  ];
  if (facts.isBloodyGrueling) base.push({ id: 'l-show-blood', quote: () => `Look at the cage! If that wasn't the best fight of the night, I don't know what is. Fans won tonight, period!` });
  return base;
}

const OPPONENT_RESPONSES: Record<PostFightInterviewTone, Record<'hot' | 'respectful' | 'showman' | 'neutral', string[]>> = {
  provocative: {
    hot: [
      `"Keep talking like that and I will leave you flat next time we lock that door."`,
      `"Big mouth for someone who barely escaped. Sign the rematch and stop hiding."`,
      `"Save the speech for the cameras. In the gym you know how lucky tonight was."`,
      `"Run it back anytime, anywhere. You won't get another night like that."`,
    ],
    respectful: [
      `"Say what you need for the headlines. The sport remembers how you carry yourself."`,
      `"I don't need to trade insults after the bell. My work in the cage speaks next."`,
      `"Interesting angle on the mic. Enjoy the win; I will let my next camp answer."`,
    ],
    showman: [
      `"Ooh, selling the rematch already? I respect the hustle. Call the matchmaker!"`,
      `"Cut that promo cleanly because fans are going to buy the sequel immediately."`,
      `"Keep talking, you're just doubling both of our paychecks next time."`,
    ],
    neutral: [
      `"If the promotion books it again, I will gladly answer inside the cage."`,
      `"They are riding the adrenaline. We will see who wants it most in a rematch."`,
      `"Words don't change the tape. I'll be ready if our paths cross again."`,
    ],
  },
  respectful: {
    hot: [
      `"Respect after the bell is cool, sure. I still know I beat you nine times out of ten."`,
      `"Nice speech, I guess. Doesn't change that I want that spot back."`,
    ],
    respectful: [
      `"Nothing but respect back to their whole camp. We pushed each other tonight."`,
      `"Classy words after a tough fight. Wish them health and a great next bout."`,
      `"That is what martial arts looks like. Grateful to share the cage with them."`,
    ],
    showman: [
      `"Pure class, and we still gave the arena a banger. Fans won tonight."`,
      `"All love on the mic. Hope we share another big card someday."`,
    ],
    neutral: [
      `"Fair play. Back to work for both of us."`,
      `"Credit where it is due. Congratulations on the performance."`,
    ],
  },
  confident: {
    hot: [
      `"Talk all you want tonight. Give me another camp and watch the script flip."`,
      `"Confidence fades fast when you share five rounds with me again."`,
    ],
    respectful: [
      `"They earned the right to be confident after a performance like that."`,
      `"Nothing wrong with aiming higher. Good luck on the next step up."`,
    ],
    showman: [
      `"Love the energy. The whole division got put on notice tonight."`,
      `"Step right into the big spotlight and see who blinks first."`,
    ],
    neutral: [
      `"Fair call. We will see how the division shakes out from here."`,
      `"Solid night for them. Let the matchmakers decide what's next."`,
    ],
  },
  emotional: {
    hot: [
      `"I get it means a lot, everyone puts their life into this. Still want another crack at them."`,
      `"Feel the moment tonight. Tomorrow the chase starts again."`,
    ],
    respectful: [
      `"Hearing how much it means reminds you why we respect everyone who makes this walk."`,
      `"Genuine heart right there. All the best to them and their family."`,
    ],
    showman: [
      `"Real emotion right there. Crowds remember moments like that forever."`,
    ],
    neutral: [
      `"This sport takes everything out of you. Fair play to them tonight."`,
      `"Respect the honesty. Hope they enjoy the moment with their team."`,
    ],
  },
  showman: {
    hot: [
      `"Enjoy the mic time while it lasts. The cameras won't love it when we run it back."`,
      `"Nice theatrics. Try bringing that energy without running out of gas next time."`,
    ],
    respectful: [
      `"They definitely know how to put on a show and entertain a crowd."`,
      `"Fans got their money's worth, that is for sure."`,
    ],
    showman: [
      `"Now THAT is how you cut a post-fight promo! Book us both on the next PPV!"`,
      `"Two showmen, one cage, zero boring seconds. Let's cash in again!"`,
    ],
    neutral: [
      `"People tuned in for entertainment, and both corners delivered."`,
      `"Solid promo. Matchmakers definitely heard the crowd pop."`,
    ],
  },
};

function recentlyUsedIds(save: SaveGame, fighterId: FighterId): { questionIds: Set<string>; quoteIds: Set<string> } {
  const questionIds = new Set<string>();
  const quoteIds = new Set<string>();
  const records = Object.values(save.postFightInterviews ?? {})
    .filter((r) => r.fighterId === fighterId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 14);
  for (const r of records) {
    if (r.questionId) questionIds.add(r.questionId);
    if (r.quoteId) quoteIds.add(r.quoteId);
  }
  return { questionIds, quoteIds };
}

function chooseTemplate<T extends { id: string; traits?: PersonalityTrait[]; minEgo?: number; maxEgo?: number; minCharisma?: number }>(
  pool: T[],
  usedIds: Set<string>,
  fighter: Fighter,
  rng: Rng
): T {
  const traits = new Set(fighter.personality?.traits ?? []);
  const ego = fighter.personality?.ego ?? 50;
  const charisma = fighter.personality?.charisma ?? 50;

  // Prefer templates that match fighter personality AND have not been used recently.
  const scoreTraitMatch = (t: T) => {
    let score = 1;
    if (t.traits && t.traits.some((tr) => traits.has(tr))) score += 3;
    if (t.minEgo !== undefined && ego >= t.minEgo) score += 2;
    if (t.maxEgo !== undefined && ego <= t.maxEgo) score += 2;
    if (t.minCharisma !== undefined && charisma >= t.minCharisma) score += 2;
    return score;
  };

  const fresh = pool.filter((t) => !usedIds.has(t.id));
  const working = fresh.length > 0 ? fresh : pool;
  return rng.weighted(working, (t) => scoreTraitMatch(t));
}

function buildOptionHint(tone: PostFightInterviewTone, traits: Set<PersonalityTrait>, isWinner: boolean): string {
  switch (tone) {
    case 'respectful':
      return traits.has('humble') || traits.has('respectful')
        ? 'Fits your personality (+fans, +sponsor appeal, +matchmaker goodwill).'
        : 'Classy tone (+steady fans, +sponsor appeal, cools rivalry).';
    case 'confident':
      return 'Builds title/callout momentum (+fans, +media buzz, mild rivalry).';
    case 'provocative':
      return isWinner
        ? 'Sparks big media buzz & rivalry (risks sponsor friction if brands are unhappy).'
        : 'Stirs rematch heat and controversy (polarized fans, sponsor risk).';
    case 'emotional':
      return 'Connects warmly with fans and media (+fans, +favorability, +sponsor appeal).';
    case 'showman':
      return traits.has('showman') || traits.has('charismatic')
        ? 'Natural fit (+major media hype, +fans, possible sponsor interest).'
        : 'Chases headlines and sponsor visibility (+media buzz, +fame).';
  }
}

function buildPersonalityNote(fighter: Fighter): string | null {
  const bucket = getPersonalityBucket(fighter);
  switch (bucket) {
    case 'fiery':
      return 'Your fiery personality pushes sharper questions and heats up rival responses.';
    case 'showman':
      return 'Cameras stay longer because of your showman presence.';
    case 'humble':
      return 'Reporters lean into your humble, team-first reputation.';
    case 'analytical':
      return 'Questions lean into your tactical reads and preparation.';
    case 'emotional':
      return 'The interview taps into the personal stakes behind your camp.';
    case 'funny':
      return 'The interviewer gives you room to play with the crowd.';
    case 'reserved':
      return 'You rarely talk much, so even a short line draws extra attention.';
    default:
      return null;
  }
}

/**
 * Determines whether the bout warrants an optional loser octagon interview (close, dramatic,
 * bloody war, title, rivalry, or career-defining fights).
 */
export function isLoserInterviewEligible(bout: Bout, result: FightResult, save: SaveGame): boolean {
  if (result.isTitleFight || result.isInterimTitleFight) return true;
  if (bout.isMainEvent) return true;
  if (result.method === 'decision-split' || result.method === 'decision-majority') return true;
  if (result.endRound >= result.scheduledRounds && result.method !== 'decision-unanimous') return true;
  const rel = save.relationships?.[relKey(result.fighterAId, result.fighterBId)];
  if (rel && rel.rivalry >= 30) return true;
  if (result.fightOfTheNight || result.performanceBonusIds.length > 0) return true;
  const loserId = result.loserId ?? (result.winnerId === result.fighterAId ? result.fighterBId : result.fighterAId);
  const facts = extractBoutFacts(save, bout, result, loserId);
  if (facts && (facts.isBloodyGrueling || facts.isLongCloseFight)) return true;
  return false;
}

/**
 * Builds an event-grounded, personality-aware, non-repeating post-fight octagon interview
 * strictly from actual bout events.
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

  const facts = extractBoutFacts(save, bout, result, fighterId);
  if (!facts) return null;

  const scale = promotionImportanceScale(bout, result, save);
  const traits = new Set(me.personality?.traits ?? []);
  const rng = new Rng(hashString(`pfint-prompt:${save.seed}:${bout.id}:${fighterId}`));

  // Choose a realistic callout target strictly respecting organization, ranking, form, rivalry, and availability.
  const calloutTargetId = isWinner ? selectRealisticCalloutTarget(save, me, oppId) : null;
  const calloutTargetName = calloutTargetId ? save.fighters[calloutTargetId]?.name ?? null : null;
  const calloutName = calloutTargetName ?? 'the top of the division';

  const contextParts: string[] = [];
  if (facts.isTitle) contextParts.push('Championship bout');
  else if (facts.isInterim) contextParts.push('Interim title bout');
  if (facts.isUnderdogUpset) contextParts.push('Underdog upset');
  if (facts.isQuickFinish) contextParts.push(`Quick finish (${facts.timeText} R1)`);
  else if (facts.isKo) contextParts.push(`${METHOD_PHRASE[result.method]} in R${facts.endRound}`);
  else if (facts.isSub) contextParts.push(`${facts.submissionLabel} in R${facts.endRound}`);
  else if (facts.isCloseDecision) contextParts.push('Razor-close decision');
  else contextParts.push(`Decision after ${facts.endRound} rounds`);
  if (facts.isBloodyGrueling) contextParts.push('Bloody war');
  if (facts.kdsScored > 0) contextParts.push(`${facts.kdsScored} knockdown${facts.kdsScored > 1 ? 's' : ''}`);
  if (facts.isRivalry) contextParts.push('Heated rivalry');

  // Filter questions strictly to verified scenarios from this bout.
  const scenarioSet = new Set(facts.scenarios);
  const candidateQuestions = QUESTION_BANK.filter((q) => {
    if (!q.scenarios.some((s) => scenarioSet.has(s))) return false;
    if (q.minEgo !== undefined && (me.personality?.ego ?? 50) < q.minEgo - 10) return false;
    if (q.traits && q.traits.length > 0) {
      // Allow trait-tagged questions only if the fighter carries at least one matching trait.
      if (!q.traits.some((tr) => traits.has(tr))) return false;
    }
    return true;
  });

  const used = recentlyUsedIds(save, fighterId);
  const fallbackPool = QUESTION_BANK.filter((q) => q.scenarios.includes(facts.primaryScenario));
  const pickedQuestion = chooseTemplate(
    candidateQuestions.length > 0 ? candidateQuestions : fallbackPool.length > 0 ? fallbackPool : [QUESTION_BANK[0]],
    used.questionIds,
    me,
    rng
  );

  const toneOrder: PostFightInterviewTone[] = ['respectful', 'confident', 'provocative', 'emotional', 'showman'];
  const labels: Record<PostFightInterviewTone, string> = {
    respectful: 'Respectful',
    confident: 'Confident',
    provocative: 'Provocative',
    emotional: 'Emotional',
    showman: 'Showman',
  };

  const options: PostFightInterviewOption[] = toneOrder.map((tone) => {
    const qPool = buildToneQuotes(tone, facts, me, opp, calloutName);
    const chosenQ = chooseTemplate(qPool, used.quoteIds, me, new Rng(hashString(`pfq:${save.seed}:${bout.id}:${fighterId}:${tone}`)));
    return {
      tone,
      label: labels[tone],
      quote: chosenQ.quote({ me, opp, facts, calloutName }),
      quoteId: chosenQ.id,
      hint: buildOptionHint(tone, traits, isWinner),
    };
  });

  const headline = isWinner
    ? facts.isTitle || facts.isInterim
      ? `${me.name} on winning the belt`
      : facts.isUnderdogUpset
        ? `${me.name} reacts to the upset victory`
        : facts.isQuickFinish
          ? `${me.name} after the lightning-fast finish`
          : facts.isBloodyGrueling
            ? `${me.name} after a bloody battle`
            : `Cage interview: ${me.name} reacts to ${facts.isFinish ? 'the finish' : facts.isCloseDecision ? 'the close decision' : 'the win'}`
    : facts.isTitle || facts.isInterim
      ? `${me.name} reacts after championship defeat`
      : facts.isBloodyGrueling
        ? `${me.name} speaks after a grueling war`
        : `Cage interview: ${me.name} after ${facts.isCloseDecision ? 'a razor-close loss' : 'a tough battle'}`;

  return {
    boutId: bout.id,
    fighterId,
    opponentId: oppId,
    role: isWinner ? 'winner' : 'loser',
    promotionScale: scale,
    scenario: facts.primaryScenario,
    scenarios: facts.scenarios,
    questionId: pickedQuestion.id,
    headline,
    question: pickedQuestion.text({ me, opp, facts, calloutName }),
    personalityNote: buildPersonalityNote(me),
    contextSummary: contextParts.join(' · '),
    options,
    calloutTargetId,
    calloutTargetName,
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

function pickOpponentReaction(opp: Fighter, tone: PostFightInterviewTone, rng: Rng): { text: string; reactionTone: 'hot' | 'respectful' | 'showman' | 'neutral' } {
  const oppTraits = new Set(opp.personality?.traits ?? []);
  const ego = opp.personality?.ego ?? 50;
  let reactionTone: 'hot' | 'respectful' | 'showman' | 'neutral' = 'neutral';
  if (oppTraits.has('hot-tempered') || oppTraits.has('arrogant') || oppTraits.has('controversial') || ego >= 74) {
    reactionTone = 'hot';
  } else if (oppTraits.has('showman') || oppTraits.has('funny') || oppTraits.has('charismatic')) {
    reactionTone = 'showman';
  } else if (oppTraits.has('humble') || oppTraits.has('respectful') || oppTraits.has('calm') || ego <= 42) {
    reactionTone = 'respectful';
  }
  const pool = OPPONENT_RESPONSES[tone][reactionTone];
  return { text: rng.pick(pool), reactionTone };
}

/**
 * Resolves a post-fight octagon interview answer and persists real consequences:
 * fans, fame/media attention, rivalries, opponent reactions, callouts, and sponsor opportunities.
 */
export function answerPostFightInterview(
  save: SaveGame,
  boutId: BoutId,
  fighterId: FighterId,
  tone: PostFightInterviewTone,
  opts?: { isAi?: boolean }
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
  const winMult = prompt.role === 'winner' ? 1.0 : 0.62;
  const scenarioBonus =
    prompt.scenarios.includes('title-win') ? 1.35 :
    prompt.scenarios.includes('underdog-upset-win') ? 1.25 :
    prompt.scenarios.includes('ko-quick-win') || prompt.scenarios.includes('sub-quick-win') ? 1.18 :
    prompt.scenarios.includes('bloody-grueling-win') ? 1.15 : 1.0;

  const rng = new Rng(hashString(`pfint:${save.seed}:${boutId}:${fighterId}:${tone}`));
  const seedMod = rng.int(-1, 1);

  let fanDelta = 0;
  let fameDelta = 0;
  let mediaDelta = 0;
  let sponsorAppealDelta = 0;
  let rivalryDelta = 0;

  switch (tone) {
    case 'respectful':
      fanDelta = Math.round((4 + (traits.has('humble') || traits.has('respectful') ? 2 : 0)) * s * winMult * scenarioBonus);
      fameDelta = Math.round(2.5 * s * winMult * scenarioBonus);
      mediaDelta = Math.round(2 * s * winMult);
      sponsorAppealDelta = Math.round(4 * s * winMult);
      rivalryDelta = -4;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
      break;
    case 'confident':
      fanDelta = Math.round((5 + (traits.has('confident') ? 2 : 0)) * s * winMult * scenarioBonus);
      fameDelta = Math.round(4.5 * s * winMult * scenarioBonus);
      mediaDelta = Math.round(5 * s * winMult * scenarioBonus);
      sponsorAppealDelta = Math.round(2.5 * s * winMult);
      rivalryDelta = prompt.calloutTargetId ? 7 : 3;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
      break;
    case 'provocative':
      fanDelta = Math.round((4 + seedMod) * s * winMult * scenarioBonus);
      fameDelta = Math.round((8 + (traits.has('arrogant') || traits.has('hot-tempered') || traits.has('controversial') ? 2 : 0)) * s * winMult * scenarioBonus);
      mediaDelta = Math.round(10 * s * winMult * scenarioBonus);
      sponsorAppealDelta = Math.round(-2 * s);
      rivalryDelta = 15;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 1, 0, 100);
      break;
    case 'emotional':
      fanDelta = Math.round((6 + (prompt.role === 'loser' ? 3 : 1)) * s * winMult * scenarioBonus);
      fameDelta = Math.round(3.5 * s * winMult * scenarioBonus);
      mediaDelta = Math.round(4 * s * winMult);
      sponsorAppealDelta = Math.round(3.5 * s * winMult);
      rivalryDelta = 0;
      break;
    case 'showman':
      fanDelta = Math.round((6 + (traits.has('showman') || traits.has('charismatic') ? 3 : 0)) * s * winMult * scenarioBonus);
      fameDelta = Math.round((8.5 + (traits.has('showman') ? 3 : 0)) * s * winMult * scenarioBonus);
      mediaDelta = Math.round(9 * s * winMult * scenarioBonus);
      sponsorAppealDelta = Math.round((traits.has('charismatic') || traits.has('funny') ? 4.5 : 3) * s * winMult);
      rivalryDelta = prompt.calloutTargetId ? 8 : 4;
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 3, 0, 100);
      break;
  }

  applyPopularity(me, { delta: fanDelta * 0.45, regional: {}, reasons: [`Post-fight interview (${tone})`] });
  if (me.fame) {
    me.fame.recognition = clamp(me.fame.recognition + fameDelta * 0.45, 0, 100);
    me.fame.casualInterest = clamp(me.fame.casualInterest + mediaDelta * 0.42, 0, 100);
    me.fame.drawingPower = clamp(me.fame.drawingPower + fameDelta * 0.35, 0, 100);
    me.fame.sponsorAppeal = clamp(me.fame.sponsorAppeal + sponsorAppealDelta * 0.55, 0, 100);
    if (tone === 'respectful' || tone === 'emotional') {
      me.fame.favorability = clamp(me.fame.favorability + 3, 0, 100);
      me.fame.hardcoreRespect = clamp(me.fame.hardcoreRespect + 2, 0, 100);
    } else if (tone === 'provocative') {
      me.fame.controversy = clamp(me.fame.controversy + 5, 0, 100);
      me.fame.favorability = clamp(me.fame.favorability - 1.5, 0, 100);
    } else if (tone === 'showman') {
      me.fame.favorability = clamp(me.fame.favorability + 1.5, 0, 100);
    }
  }

  if (rivalryDelta !== 0) {
    applyRelationship(
      save,
      fighterId,
      prompt.opponentId,
      {
        rivalry: rivalryDelta,
        respect: tone === 'respectful' ? 8 : tone === 'provocative' ? -8 : 0,
        publicHostility: tone === 'provocative' ? 10 : tone === 'respectful' ? -4 : 0,
      },
      tone === 'provocative' ? 'insult' : tone === 'respectful' ? 'compliment' : 'press',
      `Post-fight cage interview (${tone}).`
    );
    if (prompt.calloutTargetId && prompt.calloutTargetId !== prompt.opponentId && rivalryDelta > 0) {
      applyRelationship(
        save,
        fighterId,
        prompt.calloutTargetId,
        { rivalry: Math.round(rivalryDelta * 0.72), publicHostility: tone === 'provocative' ? 6 : 2 },
        'callout',
        `Called out by ${me.name} inside the cage.`
      );
    }
  }

  if (
    prompt.calloutTargetId &&
    prompt.calloutTargetId !== prompt.opponentId &&
    (tone === 'confident' || tone === 'provocative' || tone === 'showman')
  ) {
    const alreadyOpen = Object.values(save.callouts ?? {}).some(
      (c) => c.status === 'open' && c.fromId === fighterId && c.toId === prompt.calloutTargetId
    );
    if (!alreadyOpen) {
      const calloutTone: CalloutTone = tone === 'provocative' ? 'aggressive' : tone === 'showman' ? 'promotional' : 'confident';
      makeCallout(save, fighterId, prompt.calloutTargetId, calloutTone, new Rng(hashString(`pfcall:${boutId}:${fighterId}`)));
    }
  }

  applyPersonaNudge(me, tone);

  // Real sponsor opportunities / morality friction for human player interviews.
  let sponsorOpportunity: string | null = null;
  if (!opts?.isAi && !bout.isAmateur && !me.circuit?.endsWith(':am')) {
    if (tone === 'provocative') {
      const activeSponsors = sponsorsFor(save, me.id).filter((sp) => sp.status === 'active');
      for (const sp of activeSponsors) {
        if (sp.moralityClause && sp.satisfaction < 58 && rng.chance(0.32)) {
          sp.satisfaction = clamp(sp.satisfaction - 14, 0, 100);
          sponsorOpportunity = `${sp.name} expressed concern over your post-fight comments.`;
          if (sp.satisfaction < 35) {
            sp.status = 'terminated';
            sp.note = 'Terminated after controversial post-fight interview remarks.';
            sponsorOpportunity = `${sp.name} ended their sponsorship after your post-fight comments.`;
          }
          break;
        } else {
          sp.satisfaction = clamp(sp.satisfaction - 4, 0, 100);
        }
      }
    } else if (
      prompt.role === 'winner' &&
      (tone === 'showman' || tone === 'respectful' || tone === 'emotional') &&
      (prompt.scenarios.includes('title-win') ||
        prompt.scenarios.includes('underdog-upset-win') ||
        prompt.scenarios.includes('ko-quick-win') ||
        prompt.scenarios.includes('sub-quick-win') ||
        mediaDelta >= 6)
    ) {
      const chance = tone === 'showman' ? 0.34 : 0.24;
      if (rng.chance(chance)) {
        const offer = generateSponsorOffer(save, me, rng);
        if (offer) {
          sponsorOpportunity = `${offer.name} sent a sponsorship offer after your interview!`;
          addInboxMessage(save, {
            sender: 'contract-rep',
            senderName: offer.name,
            subject: `New sponsorship inquiry from ${offer.name}`,
            body: `Your post-fight interview caught our attention. ${offer.name} is interested in sponsoring ${me.name} (${offer.category.replace(/-/g, ' ')}). Check Money to review the terms.`,
            category: 'career',
            requiresAction: true,
            choices: [
              { key: 'sponsor-accept', label: 'Accept sponsorship' },
              { key: 'sponsor-decline', label: 'Decline', destructive: true },
            ],
            linkedFighterId: me.id,
            recipientFighterId: me.id,
            linkedSponsorId: offer.id,
          });
        }
      }
    }
  }

  const reaction = pickOpponentReaction(opp, tone, rng);
  if (tone === 'provocative') {
    applyRelationship(
      save,
      opp.id,
      fighterId,
      { rivalry: reaction.reactionTone === 'hot' ? 6 : 2, respect: reaction.reactionTone === 'respectful' ? -3 : -1 },
      'press',
      `${opp.name} reacted to post-fight remarks.`
    );
  } else if ((tone === 'respectful' || tone === 'emotional') && reaction.reactionTone === 'respectful') {
    applyRelationship(save, opp.id, fighterId, { respect: 4 }, 'compliment', `${opp.name} appreciated the post-fight respect.`);
  }

  const record: PostFightInterviewRecord = {
    boutId,
    fighterId,
    role: prompt.role,
    tone,
    quote: chosen.quote,
    quoteId: chosen.quoteId,
    questionId: prompt.questionId,
    question: prompt.question,
    scenario: prompt.scenario,
    headline: prompt.headline,
    date: save.date,
    fameDelta,
    fanDelta,
    mediaDelta,
    sponsorAppealDelta,
    sponsorOpportunity,
    rivalryDelta,
    calloutTargetId: prompt.calloutTargetId,
    opponentResponse: reaction.text,
    opponentReactionTone: reaction.reactionTone,
    isAi: Boolean(opts?.isAi),
  };

  if (!save.postFightInterviews) save.postFightInterviews = {};
  save.postFightInterviews[`${boutId}:${fighterId}`] = record;

  pushNews(save, {
    date: save.date,
    headline: `${me.name}: "${chosen.quote.slice(0, 88)}${chosen.quote.length > 88 ? '...' : ''}"`,
    body: `${me.name} spoke inside the cage after facing ${opp.name} (${prompt.contextSummary}). ${opp.name} responded: ${reaction.text}`,
    tags: ['interview', 'octagon', tone, prompt.scenario],
    fighterIds: [fighterId, opp.id],
    importance: result.isTitleFight ? 4 : bout.isMainEvent || mediaDelta >= 8 ? 3 : 2,
  });

  return record;
}

/** Picks an AI fighter's interview tone authentically from their personality and bout result. */
export function chooseAiInterviewTone(fighter: Fighter, isWinner: boolean, isRivalry: boolean, rng: Rng): PostFightInterviewTone {
  const bucket = getPersonalityBucket(fighter);
  const weights: Record<PostFightInterviewTone, number> = {
    respectful: 20,
    confident: 22,
    provocative: isRivalry ? 24 : 12,
    emotional: isWinner ? 14 : 24,
    showman: 16,
  };
  if (bucket === 'fiery') {
    weights.provocative += 38;
    weights.confident += 16;
    weights.respectful = Math.max(4, weights.respectful - 14);
  } else if (bucket === 'humble') {
    weights.respectful += 42;
    weights.emotional += 14;
    weights.provocative = 2;
  } else if (bucket === 'showman' || bucket === 'funny') {
    weights.showman += 40;
    weights.confident += 12;
  } else if (bucket === 'analytical') {
    weights.confident += 22;
    weights.respectful += 20;
    weights.provocative = Math.max(3, weights.provocative - 8);
  } else if (bucket === 'emotional') {
    weights.emotional += 34;
    weights.respectful += 14;
  } else if (bucket === 'reserved') {
    weights.respectful += 26;
    weights.provocative = 4;
    weights.showman = 4;
  }
  const entries: PostFightInterviewTone[] = ['respectful', 'confident', 'provocative', 'emotional', 'showman'];
  return rng.weighted(entries, (t) => Math.max(1, weights[t]));
}

/**
 * Generates and stores a varied, personality-driven post-fight interview for an AI fighter
 * on notable bouts (title fights, main events, upsets, rivalries, or high-quality wars).
 */
export function generateAiPostFightInterview(
  save: SaveGame,
  bout: Bout,
  result: FightResult,
  fighterId: FighterId,
  rng: Rng
): PostFightInterviewRecord | null {
  if (!result.winnerId || result.method === 'no-contest') return null;
  const f = save.fighters[fighterId];
  if (!f) return null;
  const key = `${bout.id}:${fighterId}`;
  if (save.postFightInterviews?.[key]) return null;

  const oppId = fighterId === result.fighterAId ? result.fighterBId : result.fighterAId;
  const rel = getRelationship(save, fighterId, oppId);
  const isRivalry = Boolean(rel && rel.rivalry >= 30);
  const tone = chooseAiInterviewTone(f, result.winnerId === fighterId, isRivalry, rng);
  const rec = answerPostFightInterview(save, bout.id, fighterId, tone, { isAi: true });

  // Keep long-career saves compact by capping stored AI-only interviews (player records are never pruned).
  if (save.postFightInterviews) {
    const aiEntries = Object.entries(save.postFightInterviews).filter(([, r]) => r.isAi);
    if (aiEntries.length > 160) {
      aiEntries.sort((a, b) => (a[1].date < b[1].date ? -1 : a[1].date > b[1].date ? 1 : 0));
      for (const [k] of aiEntries.slice(0, aiEntries.length - 160)) {
        delete save.postFightInterviews[k];
      }
    }
  }
  return rec;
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
      const stepUp = myRank - fRank;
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
    const safe = candidates
      .filter((f) => !(divTable?.championId === f.id && (myRank === null || myRank > 5)))
      .sort((a, b) => Math.abs((a.ranking ?? 20) - (myRank ?? 20)) - Math.abs((b.ranking ?? 20) - (myRank ?? 20)));
    return safe[0]?.id ?? null;
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.f.id ?? null;
}
