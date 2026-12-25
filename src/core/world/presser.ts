import { hashString, Rng } from '../rng';
import { ageOn, daysBetween, type BoutId, type IsoDate } from '../types/common';
import type { Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { escalateRivalry, findRivalry, hypeStore, addHypeMoment } from './hype';
import { applyRelationship } from './relationships';
import { TONE_LABEL, type SocialEffects, type SocialTone } from './social';
import { record, sponsorsFor } from './finance';
import { addInboxMessage } from './inbox';
import { fillPronouns, pronouns } from './pronouns';
import { promotionConfig } from './regional';
import { PROMOTION_NAME } from '../config/branding';

/**
 * Press conferences and media obligations.
 *
 * Questions are composed from templates selected by context tags rather than written out,
 * and answers are composed from tone keyed fragment banks. A press conference is several
 * questions with genuinely different replies, not one button, and the same question does
 * not come round again while it is still in the recent history.
 */

export type PresserContextTag =
  | 'title-fight'
  | 'interim-title'
  | 'main-event'
  | 'short-notice'
  | 'coming-off-loss'
  | 'win-streak'
  | 'rivalry'
  | 'trash-talk'
  | 'weight-questions'
  | 'injury-rumor'
  | 'camp-change'
  | 'gym-conflict'
  | 'contract-dispute'
  | 'judging-controversy'
  | 'callout'
  | 'social-post'
  | 'fan-criticism'
  | 'retirement-rumor'
  | 'division-change'
  | 'champion-inactivity'
  | 'missed-weight'
  | 'teammate-history'
  | 'debut'
  | 'ranked-opponent'
  | 'unranked-opponent'
  | 'age-questions'
  | 'home-crowd';

export interface PresserQuestion {
  id: string;
  askedBy: string;
  text: string;
  tags: PresserContextTag[];
  answers: PresserAnswer[];
  selectedKey: string | null;
  reaction: string | null;
}

export interface PresserAnswer {
  key: string;
  tone: SocialTone;
  label: string;
  text: string;
  risk: string | null;
  effects: SocialEffects;
}

export interface PresserSession {
  id: string;
  boutId: BoutId;
  date: IsoDate;
  kind: 'press-conference' | 'media-day' | 'post-fight-interview' | 'post-fight-press';
  questions: PresserQuestion[];
  status: 'open' | 'complete';
  summary: string | null;
}

const REPORTERS = [
  'a reporter from the front row',
  'a broadcast analyst',
  'a writer from a combat sports site',
  'a podcast host',
  'a wire service reporter',
  'a local television reporter',
  'a fan with a microphone',
  'a magazine columnist',
];

interface QuestionTemplate {
  key: string;
  tags: PresserContextTag[];
  applies: (c: PresserContext) => boolean;
  text: (c: PresserContext) => string;
  tones: SocialTone[];
  weight?: number;
}

/** The fighter's age today. The snapshot age is only the fallback for a fighter with no birth date. */
function ageNow(c: PresserContext): number {
  return ageOn(c.me.birthDate, c.save.date) ?? c.me.ageAtSnapshot ?? 30;
}

export interface PresserContext {
  save: SaveGame;
  me: Fighter;
  opponent: Fighter | null;
  eventName: string;
  eventDate: IsoDate;
  boutId: BoutId;
  isTitle: boolean;
  isInterim: boolean;
  isMainEvent: boolean;
  shortNotice: boolean;
  rivalry: number;
  streak: number;
  lossStreak: number;
  weightMisses: number;
  daysSinceLastFight: number | null;
  opponentRanked: boolean;
  homeCrowd: boolean;
  /** The player holds the belt this title fight is for, so the challenger's questions do not fit. */
  isChampion: boolean;
  /** A regional circuit card, where nobody is ranked and the main promotion's framing does not fit. */
  isRegional: boolean;
  isAmateur: boolean;
  /** The promotion putting on the card, for text that names it. */
  promotionName: string;
  /** Session kind when available, separating pre-fight from post-fight questions. */
  kind?: PresserSession['kind'];
  /** True when the bout is already completed and the player won or lost. */
  boutOutcome?: 'won' | 'lost' | 'draw' | null;
  /** True when the fighter is on their final contracted fight or contract expired. */
  contractExpiring?: boolean;
  /** True when the fighter recently moved up to the UFC from a smaller promotion. */
  recentUfcSigning?: boolean;
  rng: Rng;
}

/**
 * Fills a template. The pronoun tokens take the opponent's pronouns. Every other fighter an
 * answer talks about (the champion, whoever has been avoiding the player) is in the same
 * division, so with no opponent the player's own division gives the same answer.
 */
function fill(text: string, c: PresserContext): string {
  const filled = text
    .replace(/\{opp\}/g, c.opponent?.name ?? 'your opponent')
    .replace(/\{oppLast\}/g, c.opponent?.lastName ?? 'the opponent')
    .replace(/\{me\}/g, c.me.name)
    .replace(/\{event\}/g, c.eventName)
    .replace(/\{date\}/g, c.eventDate);
  return fillPronouns(filled, pronouns(c.opponent ?? c.me));
}

const QUESTIONS: QuestionTemplate[] = [
  {
    key: 'q-title-meaning',
    tags: ['title-fight'],
    // Asked of the challenger only. A defending champion was asked what winning the belt would
    // change, and offered "You are going to see a new champion" as an answer.
    applies: (c) => c.isTitle && !c.isChampion,
    text: () => 'You have talked about this belt for years. What does it actually change if you win it on Saturday?',
    tones: ['emotional', 'confident', 'honest', 'promotional'],
    weight: 3,
  },
  {
    key: 'q-title-defence',
    tags: ['title-fight'],
    applies: (c) => c.isTitle && c.isChampion,
    text: () => 'You already have the belt. What keeps you hungry going into a defence?',
    tones: ['emotional', 'confident', 'honest', 'promotional'],
    weight: 3,
  },
  {
    key: 'q-interim-legitimacy',
    tags: ['interim-title'],
    applies: (c) => c.isInterim,
    text: () => 'Some people say an interim belt is not a real belt. What do you say to them?',
    tones: ['confident', 'aggressive', 'honest', 'dismissive'],
    weight: 3,
  },
  {
    key: 'q-short-notice',
    tags: ['short-notice'],
    applies: (c) => c.shortNotice,
    text: () => 'You took this on short notice. Realistically, how much of a camp did you actually get?',
    tones: ['honest', 'confident', 'funny', 'dismissive'],
    weight: 3,
  },
  {
    key: 'q-after-loss',
    tags: ['coming-off-loss'],
    applies: (c) => c.lossStreak > 0,
    text: (c) => `You are coming off a loss${c.lossStreak > 1 ? ', two in a row now' : ''}. How much pressure is on you here?`,
    tones: ['honest', 'confident', 'emotional', 'dismissive', 'evasive'],
    weight: 3,
  },
  {
    key: 'q-streak',
    tags: ['win-streak'],
    applies: (c) => c.streak >= 3,
    text: (c) => `${c.streak} in a row. Do you feel like the division is taking you seriously yet?`,
    tones: ['confident', 'respectful', 'aggressive', 'honest'],
    weight: 2,
  },
  {
    key: 'q-rivalry-origin',
    tags: ['rivalry'],
    applies: (c) => c.rivalry > 35,
    text: (c) => `This has clearly become personal with ${c.opponent?.name ?? 'your opponent'}. When did it stop being just a fight?`,
    tones: ['aggressive', 'honest', 'dismissive', 'emotional', 'controversial'],
    weight: 3,
  },
  {
    key: 'q-trash-talk-response',
    tags: ['trash-talk'],
    applies: (c) => c.rivalry > 20,
    text: (c) => `${c.opponent?.name ?? 'Your opponent'} has said some things this week. Any of it get to you?`,
    tones: ['dismissive', 'aggressive', 'funny', 'respectful', 'silent'],
    weight: 2,
  },
  {
    key: 'q-weight',
    tags: ['weight-questions'],
    applies: (c) => c.weightMisses > 0 || c.rng.chance(0.35),
    text: (c) =>
      c.weightMisses > 0
        ? 'You have missed weight before. Where are you at right now?'
        : 'How is the weight looking with a day to go?',
    tones: ['confident', 'honest', 'technical', 'evasive'],
    weight: 2,
  },
  {
    key: 'q-injury-rumor',
    tags: ['injury-rumor'],
    applies: (c) => c.me.injuries.some((i) => i.actualReturn === null),
    text: () => 'There have been rumors about camp being interrupted. Is there anything to that?',
    tones: ['dismissive', 'honest', 'evasive', 'confident'],
    weight: 2,
  },
  {
    key: 'q-camp-change',
    tags: ['camp-change'],
    applies: (c) => Boolean(c.me.gymId) && c.rng.chance(0.25),
    text: () => 'You made changes in camp for this one. What was not working before?',
    tones: ['technical', 'honest', 'evasive', 'confident'],
  },
  {
    key: 'q-judging',
    tags: ['judging-controversy'],
    applies: (c) => c.rng.chance(0.3),
    text: () => 'There has been a lot of noise about judging in this division. Does that affect how you fight?',
    tones: ['technical', 'honest', 'controversial', 'dismissive'],
  },
  {
    key: 'q-callout',
    tags: ['callout'],
    applies: () => true,
    text: () => 'Assume you win. Who do you want next, and why that name?',
    tones: ['confident', 'respectful', 'aggressive', 'promotional', 'evasive'],
    weight: 2,
  },
  {
    key: 'q-social-post',
    tags: ['social-post'],
    applies: (c) => c.rng.chance(0.4),
    text: () => 'You posted something this week that got a reaction. Do you stand by it?',
    tones: ['confident', 'honest', 'funny', 'controversial', 'evasive'],
  },
  {
    key: 'q-fan-criticism',
    tags: ['fan-criticism'],
    applies: (c) => (c.me.fame?.favorability ?? 50) < 45,
    text: () => 'A section of the fanbase has been hard on you lately. Does that register at all?',
    tones: ['honest', 'dismissive', 'emotional', 'funny'],
  },
  {
    key: 'q-retirement',
    tags: ['retirement-rumor'],
    applies: (c) => (c.me.longevity ?? 100) < 45 || ageNow(c) > 37,
    text: () => 'How many of these do you have left in you?',
    tones: ['honest', 'confident', 'emotional', 'dismissive'],
  },
  {
    key: 'q-division-change',
    tags: ['division-change'],
    applies: (c) => c.me.eligibleDivisions.length > 1,
    text: () => 'There has been talk of you moving weight class. Is that on the table?',
    tones: ['honest', 'evasive', 'confident', 'technical'],
  },
  {
    key: 'q-champion-inactive',
    tags: ['champion-inactivity'],
    applies: (c) => {
      const table = c.save.rankings[c.me.divisionId];
      const champ = table?.championId ? c.save.fighters[table.championId] : null;
      return Boolean(champ) && champ!.id !== c.me.id && (champ!.lastFightDate ? daysBetween(champ!.lastFightDate, c.save.date) > 300 : false);
    },
    text: () => 'The champion has not fought in a long time. Is that a problem for the division?',
    tones: ['honest', 'aggressive', 'respectful', 'controversial'],
  },
  {
    key: 'q-teammate',
    tags: ['teammate-history'],
    applies: (c) => Boolean(c.opponent?.gymId) && c.opponent?.gymId === c.me.gymId,
    text: (c) => `You and ${c.opponent?.name ?? 'your opponent'} have trained together. How strange is this week?`,
    tones: ['respectful', 'honest', 'emotional', 'technical'],
    weight: 3,
  },
  {
    key: 'q-ranked-opponent',
    tags: ['ranked-opponent'],
    applies: (c) => c.opponentRanked && !c.isTitle,
    text: (c) => `A win over ${c.opponent?.name ?? 'your opponent'} puts you right in the picture. Are you looking past this one?`,
    tones: ['respectful', 'confident', 'dismissive', 'honest'],
  },
  {
    key: 'q-unranked-opponent',
    tags: ['unranked-opponent'],
    // A step down needs somewhere to step down from. On a regional card nobody is ranked, and an
    // unranked fighter facing another unranked fighter has not stepped anywhere.
    applies: (c) => !c.opponentRanked && !c.isTitle && !c.isRegional && c.me.ranking !== null,
    text: (c) => `Some people are saying this is a step down for you. Is ${c.opponent?.name ?? 'your opponent'} being underrated?`,
    tones: ['respectful', 'confident', 'dismissive', 'technical'],
  },
  {
    key: 'q-age',
    tags: ['age-questions'],
    applies: (c) => ageNow(c) > 34,
    text: () => 'You have a lot of miles on you. Do you feel any different than you did five years ago?',
    tones: ['honest', 'confident', 'funny', 'emotional'],
  },
  {
    key: 'q-home-crowd',
    tags: ['home-crowd'],
    applies: (c) => c.homeCrowd,
    text: () => 'Fighting close to home. Does the crowd help or does it add weight?',
    tones: ['emotional', 'confident', 'honest', 'promotional'],
    weight: 2,
  },
  {
    key: 'q-post-win-statement',
    tags: ['win-streak'],
    applies: (c) => (c.kind === 'post-fight-interview' || c.kind === 'post-fight-press') && c.boutOutcome === 'won',
    text: () => 'Big win tonight. What do you want the division to take away from that performance?',
    tones: ['humble', 'confident', 'aggressive', 'calm', 'promotional'],
    weight: 4,
  },
  {
    key: 'q-post-loss-reflection',
    tags: ['coming-off-loss'],
    applies: (c) => (c.kind === 'post-fight-interview' || c.kind === 'post-fight-press') && c.boutOutcome === 'lost',
    text: () => 'Tough result tonight. Looking back, what changed the fight in there?',
    tones: ['humble', 'honest', 'calm', 'emotional', 'diplomatic'],
    weight: 4,
  },
  {
    key: 'q-post-title-win',
    tags: ['title-fight'],
    applies: (c) => (c.kind === 'post-fight-interview' || c.kind === 'post-fight-press') && c.isTitle && c.boutOutcome === 'won',
    text: (c) => `You just won the ${c.promotionName} belt. Who do you want for your first defense?`,
    tones: ['humble', 'confident', 'aggressive', 'diplomatic', 'emotional'],
    weight: 5,
  },
  {
    key: 'q-contract-free-agency',
    tags: ['contract-dispute'],
    applies: (c) => Boolean(c.contractExpiring),
    text: (c) => `This puts you right at the end of your ${c.promotionName} deal. Are you looking to re-sign or test free agency?`,
    tones: ['diplomatic', 'confident', 'calm', 'evasive', 'honest'],
    weight: 3,
  },
  {
    key: 'q-ufc-step-up',
    tags: ['debut'],
    applies: (c) => Boolean(c.recentUfcSigning) && !c.isRegional && (c.kind === 'press-conference' || c.kind === 'media-day' || !c.kind),
    text: () => 'You earned your way here from the regional scene. How big is the step up to the UFC stage?',
    tones: ['humble', 'confident', 'calm', 'emotional', 'respectful'],
    weight: 4,
  },
  {
    key: 'q-regional-belt-run',
    tags: ['title-fight'],
    applies: (c) => c.isRegional && c.isTitle && (c.kind === 'press-conference' || c.kind === 'media-day' || !c.kind),
    text: (c) => `Winning gold in ${c.promotionName} puts the UFC scouts on notice. Is that the goal after this fight?`,
    tones: ['humble', 'confident', 'diplomatic', 'calm', 'promotional'],
    weight: 3,
  },
  {
    key: 'q-rough-stretch',
    tags: ['coming-off-loss'],
    applies: (c) => c.lossStreak >= 2,
    text: () => 'This has been a difficult stretch on paper. Have you changed anything in how you prepare?',
    tones: ['humble', 'calm', 'honest', 'technical', 'emotional'],
    weight: 3,
  },
  {
    key: 'q-opponent-provocation',
    tags: ['trash-talk'],
    applies: (c) => Boolean(c.opponent) && c.rivalry > 15 && (c.kind === 'press-conference' || c.kind === 'media-day' || !c.kind),
    text: (c) => `${c.opponent?.name ?? 'Your opponent'} says you cannot handle the pace. How do you answer that?`,
    tones: ['calm', 'aggressive', 'funny', 'diplomatic', 'technical'],
    weight: 2,
  },
  {
    key: 'q-personal-coach-chemistry',
    tags: ['camp-change'],
    applies: (c) => Boolean(c.me.personalCoach),
    text: (c) => `You have been working closely with ${c.me.personalCoach!.name}. How much difference has that made to your game plan?`,
    tones: ['humble', 'respectful', 'technical', 'calm'],
    weight: 2,
  },
  {
    key: 'q-game-plan',
    tags: [],
    applies: () => true,
    text: (c) => `Where do you think this fight is won? Where does ${c.opponent?.name ?? 'your opponent'} break?`,
    tones: ['technical', 'confident', 'evasive', 'aggressive'],
    weight: 2,
  },
  {
    key: 'q-main-event-pressure',
    tags: ['main-event'],
    applies: (c) => c.isMainEvent,
    text: () => 'You are carrying the card. Does headlining feel different?',
    tones: ['confident', 'honest', 'promotional', 'emotional'],
  },
  {
    key: 'q-missed-weight-opponent',
    tags: ['missed-weight'],
    applies: (c) => (c.opponent?.weightMisses ?? 0) > 0,
    text: (c) => `${c.opponent?.name ?? 'Your opponent'} has missed weight before. Does that change how you prepare?`,
    tones: ['technical', 'dismissive', 'aggressive', 'honest'],
  },
  {
    key: 'q-contract',
    tags: ['contract-dispute'],
    applies: (c) => {
      const contract = c.me.contractId ? c.save.contracts[c.me.contractId] : null;
      return Boolean(contract && contract.fightsRemaining <= 1);
    },
    text: () => 'This is the last fight on your deal. Where does that leave you?',
    tones: ['honest', 'evasive', 'confident', 'controversial', 'diplomatic'],
    weight: 2,
  },
  {
    key: 'q-first-pro-debut',
    tags: ['debut'],
    applies: (c) => !c.isTitle && !c.isInterim && c.me.record.wins + c.me.record.losses === 0 && !c.isAmateur,
    text: (c) => `Your professional debut inside ${c.promotionName}. Have the nerves hit you yet?`,
    tones: ['humble', 'confident', 'honest', 'funny', 'calm'],
    weight: 4,
  },
  {
    key: 'q-style-clash',
    tags: ['ranked-opponent'],
    applies: (c) => Boolean(c.opponent) && !c.isTitle,
    text: (c) => `On paper this is a classic style clash with ${c.opponent?.name ?? 'your opponent'}. Whose world does it happen in?`,
    tones: ['technical', 'confident', 'arrogant', 'respectful', 'provocative'],
    weight: 2,
  },
  {
    key: 'q-rematch-talk',
    tags: ['rivalry'],
    applies: (c) => {
      if (!c.opponent) return false;
      return c.me.boutIds.some((id) => {
        const r = c.save.history.results[id];
        return r && (r.fighterAId === c.opponent!.id || r.fighterBId === c.opponent!.id);
      });
    },
    text: (c) => `You already know what ${c.opponent?.name ?? 'your opponent'} feels like in the cage. What changes in the rematch?`,
    tones: ['technical', 'confident', 'honest', 'provocative', 'respectful'],
    weight: 4,
  },
  {
    key: 'q-last-finish-hype',
    tags: ['win-streak'],
    applies: (c) => {
      const lastId = c.me.boutIds[c.me.boutIds.length - 1];
      const r = lastId ? c.save.history.results[lastId] : null;
      return Boolean(r && r.winnerId === c.me.id && r.method !== 'decision-unanimous' && r.method !== 'decision-split' && r.method !== 'decision-majority');
    },
    text: () => 'You closed your last fight inside the distance. Are you hunting another finish or staying patient?',
    tones: ['confident', 'arrogant', 'calm', 'technical', 'promotional'],
    weight: 3,
  },
  {
    key: 'q-decision-critics',
    tags: ['fan-criticism'],
    applies: (c) => {
      const lastId = c.me.boutIds[c.me.boutIds.length - 1];
      const r = lastId ? c.save.history.results[lastId] : null;
      return Boolean(r && r.winnerId === c.me.id && (r.method === 'decision-unanimous' || r.method === 'decision-split' || r.method === 'decision-majority'));
    },
    text: () => 'Some fans wanted a finish last time out. Do you feel pressure to put on a statement?',
    tones: ['honest', 'dismissive', 'provocative', 'humble', 'funny'],
    weight: 2,
  },
  {
    key: 'q-underdog-narrative',
    tags: ['fan-criticism'],
    applies: (c) => Boolean(c.opponent) && c.opponentRanked && !c.isChampion,
    text: (c) => `Oddsmakers have people questioning if you belong with ${c.opponent?.name ?? 'your opponent'}. Fuel or distraction?`,
    tones: ['provocative', 'confident', 'humble', 'calm', 'funny'],
    weight: 2,
  },
  {
    key: 'q-favorite-trap',
    tags: ['win-streak'],
    applies: (c) => c.streak >= 2 && Boolean(c.opponent) && !c.opponentRanked && !c.isTitle,
    text: (c) => `Everyone expects you to walk through ${c.opponent?.name ?? 'your opponent'}. How do you avoid getting sloppy?`,
    tones: ['humble', 'calm', 'arrogant', 'technical', 'respectful'],
    weight: 2,
  },
  {
    key: 'q-pathway-dream',
    tags: ['title-fight'],
    applies: (c) => c.isRegional && !c.isAmateur && c.me.record.wins >= 3,
    text: (c) => `With scouts tracking ${c.promotionName}, are you thinking about Dana White's Contender Series or The Ultimate Fighter yet?`,
    tones: ['humble', 'confident', 'diplomatic', 'arrogant', 'honest'],
    weight: 2,
  },
  {
    key: 'q-life-outside-cage',
    tags: ['social-post'],
    applies: (c) => c.rng.chance(0.38),
    text: () => 'Between hard camps and cameras, how do you switch off away from fighting?',
    tones: ['funny', 'humble', 'honest', 'calm', 'dismissive'],
    weight: 1,
  },
  {
    key: 'q-media-fatigue',
    tags: ['social-post'],
    applies: (c) => (c.me.fame?.recognition ?? 0) >= 35 || c.isMainEvent,
    text: () => 'More cameras, more interviews, more noise this week. Do you actually enjoy the build?',
    tones: ['promotional', 'honest', 'funny', 'dismissive', 'provocative'],
    weight: 2,
  },
  {
    key: 'q-fighter-pay-curveball',
    tags: ['contract-dispute'],
    applies: (c) => c.rng.chance(0.26) && !c.isAmateur,
    text: () => 'Curveball: are fighters in this division getting paid what they are worth right now?',
    tones: ['diplomatic', 'controversial', 'honest', 'funny', 'evasive'],
    weight: 1,
  },
  {
    key: 'q-ducking-accusation',
    tags: ['trash-talk'],
    applies: (c) => c.streak >= 2 && c.rng.chance(0.3),
    text: () => 'Whispers backstage say two top names turned you down before this booking. Any truth to that?',
    tones: ['provocative', 'arrogant', 'diplomatic', 'honest', 'funny'],
    weight: 2,
  },
  {
    key: 'q-cardio-question',
    tags: [],
    applies: (c) => Boolean(c.opponent) && c.rng.chance(0.32),
    text: (c) => `If this goes deep into the final round, who breaks first between you and ${c.opponent?.name ?? 'your opponent'}?`,
    tones: ['confident', 'technical', 'provocative', 'humble', 'funny'],
    weight: 2,
  },
  {
    key: 'q-coach-trust',
    tags: ['camp-change'],
    applies: (c) => c.rng.chance(0.3),
    text: () => 'When things go sideways between rounds, what is the one voice in your corner you trust most?',
    tones: ['humble', 'emotional', 'calm', 'technical', 'funny'],
    weight: 1,
  },
  {
    key: 'q-role-model',
    tags: ['fan-criticism'],
    applies: (c) => c.rng.chance(0.24),
    text: () => 'Kids and young fighters copy what they see at these pressers. Do you feel any responsibility to keep it clean?',
    tones: ['humble', 'respectful', 'provocative', 'honest', 'arrogant'],
    weight: 1,
  },
  {
    key: 'q-sparring-war',
    tags: ['injury-rumor'],
    applies: (c) => c.rng.chance(0.28),
    text: () => 'Word from the gym says you had a brutal sparring war two weeks ago. Did you peak too early?',
    tones: ['dismissive', 'honest', 'technical', 'funny', 'arrogant'],
    weight: 1,
  },
  {
    key: 'q-five-year-vision',
    tags: ['division-change'],
    applies: (c) => ageNow(c) <= 31 && c.rng.chance(0.28),
    text: () => 'Forget Saturday for one second. Where do you want your career standing three years from now?',
    tones: ['confident', 'humble', 'arrogant', 'diplomatic', 'emotional'],
    weight: 1,
  },
  {
    key: 'q-unexpected-provocation',
    tags: ['trash-talk'],
    applies: (c) => Boolean(c.opponent) && !c.isAmateur && c.rng.chance(0.26),
    text: (c) => `Someone in the back just yelled that ${c.opponent?.name ?? 'your opponent'} is going to sleep you in round one. Reaction?`,
    tones: ['funny', 'provocative', 'arrogant', 'calm', 'dismissive'],
    weight: 2,
  },
  {
    key: 'q-weight-class-depth',
    tags: ['ranked-opponent'],
    applies: (c) => !c.isAmateur && c.rng.chance(0.26),
    text: () => 'People argue this is the deepest weight class in MMA right now. Fair or hype?',
    tones: ['respectful', 'arrogant', 'technical', 'diplomatic', 'controversial'],
    weight: 1,
  },
  {
    key: 'q-sponsor-pressure',
    tags: ['contract-dispute'],
    applies: (c) => !c.isAmateur && (c.me.fame?.recognition ?? 0) >= 25 && c.rng.chance(0.22),
    text: () => 'Sponsors care about both wins and headlines. Do you ever hold back on the mic for business reasons?',
    tones: ['diplomatic', 'honest', 'provocative', 'funny', 'controversial'],
    weight: 1,
  },
  {
    key: 'q-legacy-vs-money',
    tags: ['main-event'],
    applies: (c) => c.isMainEvent || c.isTitle,
    text: () => 'If you could only pick one for your career, legacy or the biggest paycheck possible?',
    tones: ['honest', 'emotional', 'promotional', 'humble', 'arrogant'],
    weight: 2,
  },
];

/**
 * Answers are keyed on the question, not only on the tone.
 *
 * Drawing every answer from one generic bank produced sessions where a question about the
 * rankings was answered with a line about an injury. Each question archetype now supplies
 * its own answers per tone, and a semantic test asserts every question has a compatible
 * answer for every tone it offers.
 */
const QUESTION_ANSWERS: Record<string, Partial<Record<SocialTone, string[]>>> = {
  'q-title-meaning': {
    emotional: ['Everything. I have thought about holding that belt since I was a kid, and it is one night away now.', 'It changes what my family has been through for ten years. That is what it changes.'],
    confident: ['It changes nothing about how I fight. It changes what the division has to deal with afterwards.', 'It puts the belt where it should have been two years ago.'],
    honest: ['Honestly, it will not fix anything in my life. I still want it more than anything.', 'It is validation. I am not going to pretend it is not.'],
    promotional: ['It gives this division a champion who will actually defend it. Tune in and see.', 'Buy the card. You are going to see a new champion.'],
  },
  'q-title-defence': {
    emotional: ['Remembering what it took to get it. I am not giving that back to anybody.', 'My family watched me chase this for years. I am not letting it leave the house.'],
    confident: ['Everybody in the division wants what I have. That keeps me sharper than anything.', 'The belt does not make me comfortable. It makes me the target, and I like it that way.'],
    honest: ['It is harder than winning it. The hunger has to come from somewhere new every camp.', 'Some mornings it is difficult. Then I remember how many people want my spot.'],
    promotional: ['Tune in and watch the champion handle business. That is the show.', 'Buy the card. The belt is staying right where it is.'],
  },
  'q-interim-legitimacy': {
    confident: ['It is the belt they put in front of me. I will unify it and then it stops being a question.', 'Call it what you like. I am beating whoever they put there next.'],
    aggressive: ['Say that to me when I am wearing it and the champion is still on the shelf.', 'The champion is not fighting. I am. That is the difference between us.'],
    honest: ['It is not the same and I know that. It is still the fight in front of me.', 'I would rather have the real one. This is the road to it.'],
    dismissive: ['Not something I am going to argue about at a table.', 'People say a lot of things.'],
  },
  'q-short-notice': {
    honest: ['Three weeks. I was in the gym anyway, but three weeks is three weeks.', 'Not much of one. I stayed ready and that is the only reason I could take it.'],
    confident: ['Enough. I do not need twelve weeks to beat {him}.', 'I have been in camp all year. This is just the last stretch.'],
    funny: ['I got a camp. It was very short. Almost theoretical.', 'My nutritionist has aged five years this month.'],
    dismissive: ['It does not matter. Next question.', 'Short notice is part of the job.'],
  },
  'q-after-loss': {
    honest: ['A lot. I lost, and there is no way to talk around that. I have looked at why.', 'The pressure is real and I would rather have it than not be here at all.'],
    confident: ['None. I know what went wrong and it does not happen twice.', 'Pressure is for people who are not sure.'],
    emotional: ['It was the hardest few months of my career. I am still here.', 'I had to sit with that one for a long time.'],
    dismissive: ['I am not carrying it into Saturday. It is done.', 'Everybody loses. Next question.'],
    evasive: ['I would rather talk about this fight.', 'That is behind me.'],
  },
  'q-streak': {
    confident: ['They will take me seriously on Saturday night whether they want to or not.', 'The results speak. I do not need to be taken seriously, I need the next fight.'],
    respectful: ['Every one of those was a hard night against a good fighter. I am proud of it.', 'The division is deep. That run means something to me.'],
    aggressive: ['They can take me seriously or they can get moved out of the way.', 'I have run out of patience waiting to be taken seriously.'],
    honest: ['Some of them were closer than the record makes them look.', 'I think I am ranked about where I should be. I want more.'],
  },
  'q-rivalry-origin': {
    aggressive: ['It stopped being just a fight the moment {he} brought my family into it.', '{He} knows exactly when. So do I.'],
    honest: ['It got personal and I let it. That is on both of us.', 'There is history there that has nothing to do with fighting.'],
    dismissive: ['It is not personal for me. {He} can carry it if {he} wants.', 'I do not think about {him} outside of work.'],
    emotional: ['Some things you cannot let go of. This is one of them.', 'It has cost me sleep. I will settle it Saturday.'],
    controversial: ['Ask {him} why {he} stopped answering {his} phone after the first one.', 'Everyone in this room knows what {he} did and nobody will print it.'],
  },
  'q-trash-talk-response': {
    dismissive: ['I have not read any of it.', '{He} can say what {he} likes. It does not change the matchup.'],
    aggressive: ['{He} will say it all week and then say nothing for fifteen minutes on Saturday.', 'Every word {he} says is another reason to hurt {him}.'],
    funny: ['Some of it was actually funny. Most of it needed an editor.', 'I gave it a six out of ten.'],
    respectful: ['It is part of selling a fight. I have no problem with {him}.', '{He} is doing {his} job. I will do mine.'],
    silent: ['No comment.'],
  },
  'q-weight': {
    confident: ['On track. I will be on the number tomorrow.', 'The weight has been the easiest part of this camp.'],
    honest: ['It has been harder than last time. I will make it, but it has been work.', 'A few pounds to go and it is under control.'],
    technical: ['We started the descent earlier this camp and it has been steadier for it.', 'The plan has me arriving with less to take off in the last day.'],
    evasive: ['It is handled.', 'You will see the number tomorrow like everyone else.'],
  },
  'q-injury-rumor': {
    dismissive: ['There is nothing to it.', 'Somebody made that up. Camp was fine.'],
    honest: ['There was a week where we pulled back. It was managed and it is behind us.', 'Every camp has something. Nothing that changes Saturday.'],
    evasive: ['I am not going to get into camp details.', 'I am here and I am fighting.'],
    confident: ['If I was hurt I would not be sitting here.', 'I am the healthiest I have been in two years.'],
  },
  'q-camp-change': {
    technical: ['We changed the sparring schedule and brought in different looks. The old plan had gone stale.', 'More positional work, fewer hard rounds. The last camp cost me too much before I got there.'],
    honest: ['I was not getting what I needed. It was time.', 'Some hard conversations happened and the camp is better for it.'],
    evasive: ['Internal stuff. I would rather leave it there.', 'Nothing worth talking about publicly.'],
    confident: ['You will see the difference on Saturday.', 'It was the right call and I am sharper for it.'],
  },
  'q-judging': {
    technical: ['You fight to leave no doubt. That is the only answer to judging.', 'I score rounds on damage. If I do damage the cards look after themselves.'],
    honest: ['It is in the back of your mind late in a close round. I would rather finish.', 'Yes, it affects how I fight the third round. Anyone who says otherwise is lying.'],
    controversial: ['The judging in this division has cost people their careers and nobody has answered for it.', 'Half these cards are a lottery and we all pretend otherwise.'],
    dismissive: ['Not my problem. I finish fights.', 'I do not think about the judges.'],
  },
  'q-callout': {
    confident: ['The winner of the title fight. That is the only name I am interested in.', 'Whoever is holding the belt when I am done here.'],
    respectful: ['Anyone in the top five. They have all earned it, I am not calling anybody out by name.', 'I will take whoever the matchmaker thinks deserves it.'],
    aggressive: ['I want the one who has been avoiding me. {He} knows {his} name.', 'Give me the champion. If {he} says no, give me anyone who will actually show up.'],
    promotional: ['Give the fans the fight they have been asking for. They know the one.', 'The biggest name available. That is what sells.'],
    evasive: ['One at a time. Ask me on Sunday.', 'I have not thought past Saturday.'],
  },
  // The callout answers for a defending champion, who cannot ask for the title fight.
  'q-callout-champion': {
    confident: ['Whoever the division puts in front of me next. That is what defending a belt means.', 'The next one in line. I will be champion when I get there.'],
    respectful: ['The matchmaker decides who has earned it. I will fight whoever that is.', 'There are good fighters coming up. Any of them can have a go.'],
    aggressive: ['Everybody who has been talking about this belt. Line them up.', 'Whoever thinks they are next can come and find out.'],
    promotional: ['Give the fans the defence they have been asking for. They know the one.', 'The biggest fight the division can make. That is what a champion owes people.'],
    evasive: ['One at a time. Ask me on Sunday.', 'I have not thought past Saturday.'],
  },
  'q-social-post': {
    confident: ['Every word.', 'I said it because it is true. I am not walking it back.'],
    honest: ['It came out sharper than I meant it. The point behind it stands.', 'I posted it angry. I would word it differently now.'],
    funny: ['I stand by the typo as well.', 'My manager has taken my phone off me. It is a whole situation.'],
    controversial: ['I stand by it and I will say it again on Saturday with the microphone in my hand.', 'Somebody had to say it. Nobody else in this room will.'],
    evasive: ['It speaks for itself.', 'I am not going to relitigate a post at a press conference.'],
  },
  'q-fan-criticism': {
    honest: ['Some of it is fair. I have had performances I would not pay to watch either.', 'It registers. I would be lying if I said it did not.'],
    dismissive: ['I do not fight for people typing at midnight.', 'No. Not even slightly.'],
    emotional: ['It hurts more than people think. You give your whole life to this.', 'I read it and I use it.'],
    funny: ['I have read worse about myself from my own coach.', 'They should hear my mother after a decision loss.'],
  },
  'q-retirement': {
    honest: ['I do not know. A few good ones. I will know when I know.', 'Less than there were. That is why every one of these matters now.'],
    confident: ['Plenty. I feel better than I did at thirty.', 'As many as I want. I am not close to done.'],
    emotional: ['I think about it more than I used to. Then I get in the gym and forget about it.', 'One day it will be the last one. Not this one.'],
    dismissive: ['Not a question for tonight.', 'Ask me when I lose.'],
  },
  'q-division-change': {
    honest: ['It is on the table. The cut has been getting harder every year.', 'We have talked about it seriously. Nothing is decided.'],
    evasive: ['One fight at a time.', 'I am at this weight on Saturday. That is all I know.'],
    confident: ['If I move it will be to take a second belt, not to escape anything.', 'I could make this weight for another three years if I wanted to.'],
    technical: ['The numbers say I have two or three more camps at this limit before it stops being sensible.', 'It is a conversation about recovery, not about size.'],
  },
  'q-champion-inactive': {
    honest: ['It holds everybody up. That is just true.', 'It is frustrating for the whole division, {him} included probably.'],
    aggressive: ['Defend it or give it up. Those are the options.', '{He} is holding a belt hostage and everyone is being polite about it.'],
    respectful: ['{He} has earned the right to take {his} time. I would still like the fight.', 'I am not going to criticise a champion for looking after {himself}.'],
    controversial: ['They will not strip {him} because {he} sells. Say the quiet part.', 'There is one set of rules for {him} and another for the rest of us.'],
  },
  'q-teammate': {
    respectful: ['Strange is the word. {He} is a good friend and Saturday does not change that.', 'We have shared too many hard rounds for me to say anything bad about {him}.'],
    honest: ['It is uncomfortable. We both knew it might happen one day.', 'Neither of us wanted this fight. Here we are.'],
    emotional: ['{He} carried me through a camp when I had nothing left. Now I have to fight {him}.', 'This is the hardest week of my career and the fight has not started.'],
    technical: ['We know each other\'s habits. That cancels out and it comes down to the night.', 'Familiarity helps both of us. It is a clean slate once it starts.'],
  },
  'q-ranked-opponent': {
    respectful: ['Not for a second. {He} beats me if I look past {him} and we both know it.', '{He} is ranked there for a reason.'],
    confident: ['I am looking at Saturday. What comes after takes care of itself.', 'I am aware of what a win does. It does not change the plan.'],
    dismissive: ['I have already seen everything {he} does.', '{He} is a name on a poster.'],
    honest: ['Of course I know what it does for me. I am still worried about {him}.', 'You cannot help thinking about it. You just cannot let it in.'],
  },
  'q-unranked-opponent': {
    respectful: ['{He} is dangerous and the ranking does not say that. I have prepared like it is a title fight.', 'Everybody in this promotion can end your night.'],
    confident: ['It is the fight in front of me. I take it seriously and I win it.', 'Step down or not, I am fighting on Saturday.'],
    dismissive: ['I do not pick the opponents.', 'That is a question for the matchmaker.'],
    technical: ['{He} is better than {his} ranking on the feet. The record does not tell you that.', '{He} has beaten two people {he} had no business beating. That is enough for me.'],
  },
  'q-age': {
    honest: ['I recover slower. Everything else is better. That is the honest answer.', 'The body knows. You just train around it.'],
    confident: ['I feel better than I did at twenty five and I know a lot more.', 'Age is a number that other people worry about.'],
    funny: ['My knees have opinions now that they never used to have.', 'I take longer to warm up than the undercard takes to finish.'],
    emotional: ['I know what this costs now. That makes it mean more.', 'Every one of these is precious at this stage.'],
  },
  'q-home-crowd': {
    emotional: ['I have wanted this my whole career. Fighting at home is everything.', 'My family will be in that building. It is hard to describe.'],
    confident: ['It helps. They will be loud and {he} will hear it.', 'I like the weight of it. It sharpens you.'],
    honest: ['Both. There is more pressure and there is more behind you.', 'It is not all upside. You feel like you owe people something.'],
    promotional: ['Come out. It is going to be a night this city remembers.', 'Fill the building. I will do the rest.'],
  },
  'q-game-plan': {
    technical: ['{He} resets on a straight line every time {he} is pressured. That is where the fight is won.', '{His} hands drop after the first hard body shot. That is the tell and that is the plan.'],
    confident: ['Wherever it goes I am better. That is the plan.', 'It is won in the second round when {he} realises the pace is real.'],
    evasive: ['I am not going to give away the game plan at a table.', 'We have a plan. {He} will find out about it.'],
    aggressive: ['It is won by hurting {him} early and not letting {him} recover.', '{He} breaks. Everyone who has pressured {him} has found that.'],
  },
  'q-main-event-pressure': {
    confident: ['It is where I should have been for two years.', 'The lights do not change the fight.'],
    honest: ['It feels different walking last. Anyone who says otherwise has not done it.', 'There is more on it and I like that.'],
    promotional: ['We are closing the show. Stay up for it.', 'They gave us the main event. We will pay them back for it.'],
    emotional: ['I used to watch main events and wonder if I would ever be in one.', 'This is what all of it was for.'],
  },
  'q-missed-weight-opponent': {
    technical: ['We prepare for the version of {him} that rehydrates ten pounds heavier. That is the real opponent.', 'It changes the grappling exchanges more than the striking. We have planned for it.'],
    dismissive: ['That is {his} problem, not mine.', 'I make weight. What {he} does is {his} business.'],
    aggressive: ['If {he} misses again {he} is stealing from me and I will take it out of {him}.', 'Miss weight and still lose. That would be the whole story.'],
    honest: ['It is a concern. You cannot plan properly around someone who might be a division bigger.', 'I would rather {he} made it. It is a cleaner fight.'],
  },
  'q-contract': {
    honest: ['It is the last one, and yes, that is on my mind.', 'I would like to stay. It has to be the right deal.'],
    evasive: ['My manager handles that. I fight.', 'Not something for tonight.'],
    confident: ['I win on Saturday and the deal takes care of itself.', 'They know what I am worth. So do I.'],
    controversial: ['They have known for a year and they have not called. Make of that what you like.', 'I am not going to be the last one to find out what I am worth.'],
    diplomatic: ['We have a good relationship with the front office. After the fight we sit down and handle it right.', 'Everything starts with winning cleanly on Saturday.'],
  },
  'q-post-win-statement': {
    humble: ['Just grateful to share the cage with a tough fighter and stick to what my coaches built.', 'There is still a lot to sharpen on Monday morning.'],
    confident: ['The message is simple: put the next ranked name in front of me.', 'I showed exactly why nobody wants this matchup.'],
    aggressive: ['If you are in front of me in line, stay ready because I am coming straight through you.', 'Stop running from the callouts and sign the contract.'],
    calm: ['We executed the game plan cleanly from the opening bell. That is all I ask of myself.', 'One disciplined performance at a time.'],
    promotional: ['Every time I walk out, people stay out of their seats. Book me on the next big card.', 'That is why you tune in every single time my name hits the poster.'],
  },
  'q-post-loss-reflection': {
    humble: ['Full credit to {opp}. {He} was the better fighter tonight and I own that.', 'I made mistakes in there and I will fix every one of them.'],
    honest: ['I hesitated on the adjustments and paid for it. Tough pill to swallow.', 'My conditioning dipped after the first hard exchange.'],
    calm: ['Losing hurts, but panic solves nothing. We go watch the tape on Tuesday.', 'One night does not erase the work we put in.'],
    emotional: ['It stings letting my team down after everything they sacrificed for this camp.', 'I hate leaving that cage without the win.'],
    diplomatic: ['Close moments decided it. Congratulations to {opp} and I hope we cross paths again.', 'I respect the result and look forward to earning the rematch.'],
  },
  'q-post-title-win': {
    humble: ['This belt belongs to my coaches, my family, and everyone in the room who pushed me.', 'Whoever has earned the number one spot next deserves their shot.'],
    confident: ['Line up the top contenders. I am defending this belt early and often.', 'The era starts tonight.'],
    aggressive: ['Anybody who thinks this belt is easy to take can step up and get put away.', 'Send me the biggest threat you have right now.'],
    diplomatic: ['I will talk with the matchmakers and my team once the dust settles, and we will give fans the fight that makes sense.', 'The division is stacked and I respect every challenger waiting.'],
    emotional: ['I dreamed of this strap since day one. Nobody can take this moment away from us.', 'Years of sacrifice just became real.'],
  },
  'q-contract-free-agency': {
    diplomatic: ['I appreciate everything {event} and the promotion did for me. We will listen to every serious offer fairly.', 'My team handles the paperwork while I stay sharp.'],
    confident: ['A winning fighter always has options. I expect the phone to stay busy.', 'I proved my value in the cage; the next contract should reflect it.'],
    calm: ['No rush, no drama. We evaluate the right competitive path and sign when it fits.', 'I am comfortable wherever my career belongs.'],
    evasive: ['Ask me after the fight. I do not negotiate at pressers.', 'We will cross that bridge on Monday.'],
    honest: ['Honestly, I want to be paid fairly and fight the best. If that happens here, great.', 'Testing the market is part of being a pro athlete.'],
  },
  'q-ufc-step-up': {
    humble: ['It is a huge jump in competition and spotlight, and I respect every inch of it.', 'I worked years on smaller cards to earn one shot up here.'],
    confident: ['The cage is still the same size. Once the door shuts, it is just another fight.', 'I belong right here with the best in the world.'],
    calm: ['No need to overthink the bright lights. Stick to the fundamentals that got us signed.', 'We prepared for this moment for years.'],
    emotional: ['Walking under these banners means everything to me and the folks back home.', 'I had to fight through a lot of empty arenas just to sit at this desk.'],
    respectful: ['Every fighter on this roster is dangerous. I am taking zero shortcuts.', 'Big respect to the veterans who built this division.'],
  },
  'q-regional-belt-run': {
    humble: ['Right now only this belt matters. If scouts are watching, I want to earn their respect the hard way.', 'Step one is winning Saturday cleanly.'],
    confident: ['Win this belt, defend it or get the call. The whole room knows where I am headed.', 'I am already fighting at the next level.'],
    diplomatic: ['I love representing this promotion. Whenever the timing is right for the next stage, my team will talk.', 'You never overlook a championship opponent.'],
    calm: ['Scouts love consistency. I focus on performing, not chasing rumors.', 'Keep stacking wins and the doors open themselves.'],
    promotional: ['Put this title fight on every highlight reel this weekend and watch the phone ring.', 'Everyone watching should tune in before I outgrow these arenas.'],
  },
  'q-rough-stretch': {
    humble: ['Losses force you to drop the ego and rebuild from the ground up.', 'I swallowed my pride and let my coaches tear down my bad habits.'],
    calm: ['A rough stretch happens to real fighters. Stay steady and turn the corner.', 'No panic, just cleaner rounds in the gym.'],
    honest: ['I was rushing exchanges and fighting angry. We fixed the mindset first.', 'Honestly, it has been mentally heavy, and I faced that head-on.'],
    technical: ['We tightened my defensive shell, cut wasted movement, and sharpened my takedown timing.', 'The adjustments are specific, not motivational speeches.'],
    emotional: ['I owe my fans and family a real response this weekend.', 'Nobody is harder on me than I am on myself.'],
  },
  'q-opponent-provocation': {
    calm: ['{He} talks because talking is free. Let us see how the pace feels in round two.', 'Words do not drain a gas tank.'],
    aggressive: ['Say that to my face tomorrow when the cameras drop back.', 'I am going to drown {him} until {he} begs for the horn.'],
    funny: ['If pacing meant tweeting, {he} would be undefeated.', 'I hope {his} cardio is better than {his} trash talk.'],
    diplomatic: ['Fighters try to build confidence however they can. I focus on my own lungs and game plan.', 'Good for {him}, it sells tickets.'],
    technical: ['We average higher output through three rounds against tougher opposition. The tape backs it up.', 'My conditioning holds up specifically when opponents try to spike the pace early.'],
  },
  'q-personal-coach-chemistry': {
    humble: ['Having a dedicated voice in my corner every single day changed my whole career.', 'I listen more now than I ever did early on.'],
    respectful: ['Credit where it belongs: my coach breaks down film better than anyone I have met.', 'We built real trust through hard sessions.'],
    technical: ['The drilling is surgical now, fixing footwork angles and transition timing instead of random hard sparring.', 'Every round in practice matches the exact looks {opp} shows.'],
    calm: ['Between rounds, one calm sentence from my corner keeps my whole head clear.', 'Preparation removes panic.'],
  },
  'q-first-pro-debut': {
    humble: ['A few butterflies, sure, that means I care. Just grateful to finally step out as a pro.', 'Amateur days taught me a lot; now the real climb begins.'],
    confident: ['Zero nerves. I have dreamed about walking out without shin guards for years.', 'Debut or title fight, I go in to win cleanly.'],
    honest: ['Yeah, my stomach is fluttering a bit. Once the first jab lands it disappears.', 'It feels surreal seeing my name on a real fight poster.'],
    funny: ['Mostly excited to finally get paid instead of receiving a plastic trophy.', 'My heart rate spiked mostly watching the ticket link sell out.'],
    calm: ['Breathe, stay loose, trust the reps. Same sport, brighter lights.', 'Keep my hands up and enjoy every second.'],
  },
  'q-style-clash': {
    technical: ['Footwork and level changes decide this one. Whoever controls the center controls the clock.', 'If I deny {his} preferred range early, the rest of the plan opens wide.'],
    confident: ['It happens in my world. {He} will have to adjust to me inside the first minute.', 'Every style clash looks close until the speed gap shows.'],
    arrogant: ['Call it a clash if it makes the poster look even. It is one-way traffic.', '{He} only has one trick and everybody knows it.'],
    respectful: ['{He} is genuinely sharp at what {he} does. That is what makes this matchup fun for fans.', 'Respecting {his} strengths keeps me disciplined.'],
    provocative: ['I am going to beat {him} where {he} claims to be the best just to hear the excuses.', 'Wait until {he} realizes plan A gets shut down in sixty seconds.'],
  },
  'q-rematch-talk': {
    technical: ['Last time we read {his} exits late. This time we cut them off from round one.', 'A second look gives both corners better film.'],
    confident: ['Same ending, only faster this time.', 'I closed the book once and I am putting a stamp on it now.'],
    honest: ['We both grew since that night, so expecting the exact same fight would be foolish.', 'I learned more from that first meeting than from ten easy wins.'],
    provocative: ['Last time left {him} with excuses. I am removing every excuse on Saturday.', 'I am surprised {he} actually signed to feel that again.'],
    respectful: ['Our first fight pushed us both to improve. Fans deserve a crisp sequel.', 'Win or lose, sharing fifteen hard minutes builds real respect.'],
  },
  'q-last-finish-hype': {
    confident: ['I always fight to finish, and when the opening shows up I pull the trigger.', 'The judges can relax when I am on the card.'],
    arrogant: ['If {he} leaves {his} chin or neck open for half a second, goodnight.', 'Check the highlight tape. Nobody goes the distance with me when I turn it up.'],
    calm: ['Never chase a knockout. Let the pressure force the mistake and take it cleanly.', 'Finishes come from discipline, not recklessness.'],
    technical: ['We set traps early and wait for the pattern to repeat. That is how finishes happen.', 'Body work sets up everything late.'],
    promotional: ['Stay off your phone because you do not want to blink during this one.', 'Bonuses exist for a reason and I plan on collecting mine.'],
  },
  'q-decision-critics': {
    honest: ['I wanted the stoppage too, honestly. Sometimes a tough opponent survives everything.', 'A win is a win, though I always want to look sharper.'],
    dismissive: ['People critiquing from a couch have never eaten a head kick and stayed calm.', 'Put a check in the win column and move on.'],
    provocative: ['If critics want a reckless brawl, tell them to step in there themselves.', 'Funny how undefeated talkers suddenly want judges eliminated after a clean win.'],
    humble: ['Fair feedback. We watched the tape and drilled finishing sequences all camp.', 'I want to earn fans with action, not just scorecards.'],
    funny: ['My paycheck still cleared the exact same way.', 'Hey, judges need overtime hours too.'],
  },
  'q-underdog-narrative': {
    provocative: ['Keep betting against me. I love making odds look silly.', 'Every underdog tag ages horribly once I lock the cage.'],
    confident: ['Numbers on a screen do not throw punches. Watch what happens Saturday.', 'I thrive when the room expects me to fold.'],
    humble: ['Being doubted takes the pressure off and keeps me hungry in the gym.', 'Respect the odds, then go earn the upset.'],
    calm: ['Outside noise never changed a single takedown or jab.', 'Stay composed and let the fight tell the truth.'],
    funny: ['Tell my family to thank the oddsmakers for the extra motivation.', 'I hope the line gets even wider by Saturday night.'],
  },
  'q-favorite-trap': {
    humble: ['Every pro has two hands and something to prove. Zero room to take anyone lightly.', 'I train like the underdog every camp.'],
    calm: ['Respect the basics, keep your guard high, do not chase clips.', 'Discipline beats hype every time.'],
    arrogant: ['If I get sloppy and still cruise, that says more about the gap than anything.', 'There is no trap when the gap is this wide.'],
    technical: ['We studied {his} best three upsets specifically so nothing catches us cold.', 'Film study kills complacency.'],
    respectful: ['{He} took this fight for a reason. Never underestimate a hungry fighter.', 'Credit to {him} for showing up ready to scrap.'],
  },
  'q-pathway-dream': {
    humble: ['Every fighter dreams of that stage, but you have to earn it fight by fight right here.', 'Win convincingly first, dream second.'],
    confident: ['Give me one shot on Contender Series or inside the TUF House and I am walking out signed.', 'It is not if I get there, it is when.'],
    diplomatic: ['Those platforms change lives. I respect both paths and will be ready whenever the call comes.', 'My job is making it impossible for matchmakers to ignore me.'],
    arrogant: ['Put me on DWCS tomorrow and I finish my guy before the commentators finish reading his record.', 'Honestly I think they are already watching closely.'],
    honest: ['It is definitely in the back of my mind, especially seeing teammates get those invites.', 'Getting signed is harder than fans think, so I am stacking real wins first.'],
  },
  'q-life-outside-cage': {
    funny: ['Coffee, terrible movies, and pretending I do not check MMA Twitter.', 'Walking my dog slowly because my calves hate stairs after sparring.'],
    humble: ['Quiet time with family keeps me grounded when everything else gets loud.', 'Simple routine: eat, recover, call home.'],
    honest: ['Honestly it is hard to shut off fight brain during camp. I lean on good friends to pull me out of it.', 'Balance takes just as much discipline as cardio.'],
    calm: ['Reading, cooking, decent sleep. Boring works at this level.', 'Peaceful evenings make sharp mornings.'],
    dismissive: ['I will switch off when I retire. Right now it is all fight week.', 'Nothing exciting enough to make headlines.'],
  },
  'q-media-fatigue': {
    promotional: ['Love it. The bigger the stage, the better the lights look on me.', 'Cameras mean people care. Let us sell this card out.'],
    honest: ['Some days it drains you when you just want to cut weight and rest.', 'I enjoy half of it and endure the other half.'],
    funny: ['Wait until you see how charismatic I am after I drink a gallon of water tomorrow.', 'I answer better with carbohydrates in my system.'],
    dismissive: ['I am here because the contract says so. Ready to fight.', 'Keep the questions quick so I can hit the sauna.'],
    provocative: ['Half these questions are terrible, so I might as well entertain the room myself.', 'Keep pointing the lens over here and I will keep giving you headlines.'],
  },
  'q-fighter-pay-curveball': {
    diplomatic: ['Everyone in this room wants the sport to grow together so fighters get rewarded as the business climbs.', 'I let my manager handle negotiations and focus on earning leverage in the cage.'],
    controversial: ['We put our brains on the line while the checks stay flat. Somebody has to say it out loud.', 'A lot of ranked fighters are still budgeting like part-time athletes.'],
    honest: ['At the top it can change your life; starting out it is genuinely tough.', 'Wins and finishes buy leverage, plain and simple.'],
    funny: ['I am smiling extra hard right now hoping a bonus checks out.', 'Pay me enough to stop fixing my own car between camps.'],
    evasive: ['Ask the executives upstairs, not the fighter making weight tomorrow.', 'I am focused on Saturday, not spreadsheets.'],
  },
  'q-ducking-accusation': {
    provocative: ['Names get real quiet when my contract hits their inbox.', 'Stop protecting records and sign the bout agreement.'],
    arrogant: ['I do not blame them. Watching my tape ruins a good night of sleep.', 'Nobody wants to lose their rank to me on live TV.'],
    diplomatic: ['Scheduling, injuries, and contracts happen. I only worry about the fighter brave enough to show up Saturday.', 'Respect to {opp} for stepping in.'],
    honest: ['Hard to know what is business and what is fear from backstage. I just stay ready.', 'Matchmaking is messy sometimes.'],
    funny: ['Maybe their phones went straight to airplane mode.', 'I heard a couple sudden hamstring pulls this month.'],
  },
  'q-cardio-question': {
    confident: ['I can push five hard rounds tomorrow and still jog back to the hotel.', 'My third round is my best round.'],
    technical: ['We pace off body output and breathing resets. Panic burns twice as much oxygen as volume.', 'Whoever controls the grappling exchanges controls the gas tank.'],
    provocative: ['Watch {his} mouth open halfway through round two. You will have your answer.', 'I hope {he} packed an extra lung.'],
    humble: ['Cardio never lies. I ran every painful interval camp threw at me so I would not break.', 'You respect the clock and trust your conditioning.'],
    funny: ['Depends which one of us ate pizza after weigh-ins.', 'My lungs are still arguing with my coach about last Thursday.'],
  },
  'q-coach-trust': {
    humble: ['One quiet voice keeps me grounded when thirty thousand people are screaming.', 'Trust takes years in the room before it works under the lights.'],
    emotional: ['My coach believed in me when nobody else returned a call. Hearing them between rounds settles my whole chest.', 'We are family through win or loss.'],
    calm: ['Clear, concrete adjustments. No yelling, no panic.', 'Just tell me the distance and the next read.'],
    technical: ['Specific cues on feints, head position, and hip height win close rounds.', 'We drill short corner phrases for months.'],
    funny: ['Mostly the one reminding me to stop dropping my left hand.', 'Whichever coach brought the cold towel fastest.'],
  },
  'q-role-model': {
    humble: ['I want young fighters to see hard work, respect for partners, and showing up even after a tough loss.', 'It means a lot when kids watch these cards.'],
    respectful: ['Competition can be fierce without getting ugly. I try to carry myself like a pro.', 'Martial arts teaches discipline first.'],
    provocative: ['I am a prize fighter, not a babysitter. Watch me knock people out and mind your kids.', 'Honest emotion beats fake polite PR every time.'],
    honest: ['I am human and I lose my cool sometimes, though I try to stay decent most weeks.', 'Not perfect, just real.'],
    arrogant: ['If kids want to copy winning habits and confidence, they picked the right fighter.', 'Greatness never apologizes for being loud.'],
  },
  'q-sparring-war': {
    dismissive: ['People love inventing gym rumors on fight week. Everything ran clean.', 'You do not believe half of what leaks out of locker rooms.'],
    honest: ['We had one heated round, shook hands after, and scaled back smartly. That is MMA.', 'Hard rounds sharpen timing if you respect recovery.'],
    technical: ['The last two weeks were crisp technical flow and speed drills, zero reckless damage.', 'Camp tapers properly so I peak Saturday night, not two Tuesdays ago.'],
    funny: ['Only war I had was arguing over who left sweaty gloves in the van.', 'Wait until they hear about our brutal ping pong tournament.'],
    arrogant: ['If anybody walked out of that sparring round worried, it was not me.', 'I eat hard rounds for breakfast.'],
  },
  'q-five-year-vision': {
    confident: ['Undisputed belt around my waist, defending against every top contender on earth.', 'Hall of Fame trajectory starts with nights like this.'],
    humble: ['Healthy, sharper every year, and proud of every fight I left inside the cage.', 'One honest step at a time gets you further than loud promises.'],
    arrogant: ['Champion, rich, unbeaten over this stretch, and still making everyone chase me.', 'Holding gold while the division argues over second place.'],
    diplomatic: ['Growing steadily with my team, competing at the highest stage, and building options after fighting.', 'Long careers require smart choices.'],
    emotional: ['Taking care of my family for good and proving every doubter wrong.', 'Leaving something my hometown talks about for decades.'],
  },
  'q-unexpected-provocation': {
    funny: ['Tell whoever shouted that to come put fifty bucks down and watch closely.', 'Great energy! Might buy them earplugs for round one though.'],
    provocative: ['Stand up and say that after Saturday when {he} wakes up looking at the lights.', 'Easy to yell from row ten with zero gloves on.'],
    arrogant: ['Bless them for believing in fairy tales. I end this whenever I feel like it.', 'Somebody get that fan a seat closer so they can watch reality hit.'],
    calm: ['Fans are allowed to pick favorites. That is what makes live sports great.', 'Let Saturday answer it.'],
    dismissive: ['Next real question, please.', 'Do not feed the cheap seats.'],
  },
  'q-weight-class-depth': {
    respectful: ['Absolute shark tank from top to bottom. Every win here carries real weight.', 'Unranked guys in this division could headline anywhere else.'],
    arrogant: ['Deep for everybody else, maybe. I still see clear daylight between me and the pack.', 'Put them all in a line and watch me clear it.'],
    technical: ['The mix of elite wrestlers, slick strikers, and lifelong grapplers forces complete MMA skills.', 'Zero one-dimensional fighters survive top fifteen here.'],
    diplomatic: ['Every era has tough divisions, and right now ours definitely brings fan-favorite matchups.', 'Great time to be competing at this weight.'],
    controversial: ['Deep in talent, sure, though rankings reward loud mouths over merit half the time.', 'Half the top ten refuses to fight down the ladder.'],
  },
  'q-sponsor-pressure': {
    diplomatic: ['Good partners want authentic athletes who perform cleanly. I balance respect and energy.', 'Long-term brand building means picking smart sponsors.'],
    honest: ['Yeah, you think twice before crossing certain lines nowadays. That is just modern sports.', 'Sometimes I bite my tongue for a second, other times truth slips out.'],
    provocative: ['If a brand cannot handle a fighter speaking honestly, they can sponsor golf instead.', 'Real fans spot fake polished quotes a mile away.'],
    funny: ['Only time I hold back is when my manager starts furiously waving at me off-camera.', 'Depends how big the logo on my banner is!'],
    controversial: ['Funny how promotions love chaos until someone asks an uncomfortable question.', 'Everyone profits off controversy right until a sponsor blinks.'],
  },
  'q-legacy-vs-money': {
    honest: ['Both matter. Fighting destroys your body, so taking care of your family is part of a real legacy.', 'Early on legacy drives you; later bills get louder.'],
    emotional: ['Legacy. Money fades eventually, while nights nobody forgets stay forever.', 'My name etched next to real champions means everything.'],
    promotional: ['Give the fans wars and both follow automatically. Watch me stack both.', 'Superstars never have to choose between fame and greatness.'],
    humble: ['Just grateful to earn an honest living doing something I love while chasing gold.', 'Leave the cage with your integrity intact first.'],
    arrogant: ['Why pick one when I plan on holding the belt and breaking every gate record too?', 'Average fighters compromise. I take both.'],
  },
};

const ANSWER_BANK: Record<SocialTone, string[]> = {
  respectful: [
    '{He} has been in there with good people and come through. I am not going to pretend otherwise.',
    'I take every one of these seriously. This one especially.',
    'Credit where it is due. {He} earned this fight.',
  ],
  confident: [
    'I have done everything I said I would do in camp. That is the whole answer.',
    'I know what happens when we are both in there. I have known for months.',
    'There is nothing {he} does that I have not already seen and fixed.',
  ],
  aggressive: [
    '{He} is going to feel the difference in the first two minutes.',
    'Talk is cheap and {he} has spent all of it. Saturday is the bill.',
    'I am not here to trade rounds. I am here to end it.',
  ],
  funny: [
    'I have been asked that four times today and my answer keeps getting better.',
    'Look, if I knew the future I would be doing something easier for a living.',
    'My coach says I should not answer that, so obviously here I go.',
  ],
  dismissive: [
    'It does not factor into anything I am doing.',
    'I have not thought about it once.',
    'That is a question for people who are not fighting on Saturday.',
  ],
  technical: [
    'It is the second exchange in every sequence. {He} resets on a straight line and that is where the shot is.',
    '{His} defense holds up for one round. The tell is the level of {his} hands after the first hard body shot.',
    'Everything runs through the center. Take that and there is nothing left to run.',
  ],
  emotional: [
    'People have no idea what it took to be sitting at this table.',
    'There are people at home who gave up a lot for me to be here. This is for them.',
    'I have thought about this moment for a long time. I am not letting it go past me.',
  ],
  honest: [
    'It is a hard fight. That is why I wanted it.',
    'I am not going to sit here and tell you it is easy. It is not.',
    'Some of the criticism is fair. I have looked at it and worked on it.',
  ],
  evasive: [
    'We will find out on Saturday.',
    'I would rather let the fight answer it.',
    'That is not something I want to get into here.',
  ],
  promotional: [
    'This is the one you want to watch. Two people who came to finish.',
    'Buy the card. You are not going to see a boring one.',
    'Tell everyone you know. This is the fight of the weekend.',
  ],
  controversial: [
    'Half of the people in this room already know the answer and will not print it.',
    'The rankings are political and everyone at this table knows it.',
    'I said it, I meant it, and I will say it again after I win.',
  ],
  humble: [
    'I owe everything to my coaches, my training partners, and the people who believed early.',
    'I am just grateful for the opportunity and focused on getting better every day.',
    'There is always more work to do. I am never satisfied just showing up.',
  ],
  calm: [
    'Noise does not win fights. Preparation and composure do.',
    'I am relaxed, healthy, and ready to stick to the plan.',
    'We will take it minute by minute and stay sharp.',
  ],
  diplomatic: [
    'I respect the promotion and everyone in the division. My job is to keep winning.',
    'There are a lot of talented fighters in line, and we will figure out the right next step with my team.',
    'Everyone has their own path. I just want fair opportunities and big tests.',
  ],
  arrogant: [
    'There are levels to this sport and I live on a floor {he} cannot reach.',
    'You are watching someone who makes top competition look ordinary.',
    'Save the dramatic build. I finish this cleanly.',
  ],
  provocative: [
    'Keep talking into that mic because it is the last win {he} gets all week.',
    'Show up ready or get embarrassed in front of everybody.',
    'Half these fighters sell wolf tickets and freeze once the door locks.',
  ],
  silent: ['No comment.'],
};

const CROWD_RESPONSE: Record<SocialTone, string[]> = {
  respectful: ['A few nods around the room.', 'The opponent gives a short nod back.'],
  confident: ['A ripple of approval from the crowd.', 'The room takes it seriously.'],
  aggressive: ['The room gets loud. The opponent leans into {his} microphone.', 'A few boos, plenty of noise.'],
  funny: ['Genuine laughter from the back of the room.', 'Even the opponent cracks slightly.'],
  dismissive: ['A short silence, then the next question.', 'Somebody at the back mutters something.'],
  technical: ['The analysts start writing.', 'A couple of reporters look up from their phones.'],
  emotional: ['The room goes quiet for a second.', 'Somebody in the crowd shouts your name.'],
  honest: ['It lands well. Several follow ups.', 'The room respects the answer.'],
  evasive: ['The reporter tries again from another angle.', 'It is noted and moved past.'],
  promotional: ['The promotion is visibly pleased.', 'The camera cuts to the poster.'],
  controversial: ['The room erupts. Somebody from the promotion shifts in their seat.', 'That is the clip that will run tonight.'],
  humble: ['Warm applause from the room.', 'The reporters nod appreciating the perspective.'],
  calm: ['A measured, composed silence settles over the podium.', 'The analysts respect the poise.'],
  diplomatic: ['A smooth answer that keeps every door open.', 'The promotion rep smiles faintly.'],
  arrogant: ['A mix of loud boos and stunned laughter ripples through the venue.', 'Reporters immediately type out the pull-quote.'],
  provocative: ['Cameras swing sharply toward the opponent as the room erupts.', 'That clip is going straight to every feed tonight.'],
  silent: ['The silence hangs there for a moment.', 'The moderator moves on quickly.'],
};

const EFFECTS: Record<SocialTone, SocialEffects> = {
  respectful: { favorability: 4, mediaReputation: 3, rivalry: -4, hype: 1 },
  confident: { favorability: 2, hype: 4, confidence: 3 },
  aggressive: { hype: 8, controversy: 5, rivalry: 10, opponentFocus: 4, favorability: -2 },
  funny: { favorability: 6, followers: 500, hype: 3, mediaReputation: 2 },
  dismissive: { rivalry: 3, favorability: -2, opponentFocus: 3, hype: -1 },
  technical: { mediaReputation: 5, favorability: 2, hype: 1 },
  emotional: { favorability: 7, followers: 400, hype: 2, confidence: -1 },
  honest: { favorability: 5, mediaReputation: 5 },
  evasive: { mediaReputation: -3, hype: -2 },
  promotional: { hype: 6, promotionRelationship: 6, followers: 250 },
  controversial: { hype: 11, controversy: 12, favorability: -5, fineRisk: 9, sponsorRisk: 8, rivalry: 9 },
  humble: { favorability: 6, mediaReputation: 4, rivalry: -3, confidence: 1 },
  calm: { mediaReputation: 4, confidence: 3, favorability: 2 },
  diplomatic: { mediaReputation: 5, promotionRelationship: 5, favorability: 3, rivalry: -2 },
  arrogant: { hype: 8, controversy: 6, rivalry: 8, opponentFocus: 5, favorability: -4, followers: 350, sponsorRisk: 3 },
  provocative: { hype: 10, controversy: 8, rivalry: 12, opponentFocus: 4, favorability: -2, followers: 500, sponsorRisk: 4, fineRisk: 4 },
  silent: { hype: -3, mediaReputation: -3, favorability: -1 },
};

const RISK: Partial<Record<SocialTone, string>> = {
  controversial: 'High chance of a fine and a sponsor complaint.',
  aggressive: 'Escalates the rivalry. Expect a response at the faceoff.',
  arrogant: 'Divides the crowd and motivates your opponent.',
  provocative: 'Directly baits the opponent and spikes hostility.',
  dismissive: 'Reads badly to a section of the audience.',
  silent: 'The promotion notices when you give them nothing.',
  evasive: 'Reporters will keep pushing the same point.',
};

export function buildPresserContext(save: SaveGame, boutId: BoutId, rng: Rng): PresserContext | null {
  const bout = save.bouts[boutId];
  if (!bout) return null;
  const meId = save.player.fighterId;
  if (!meId) return null;
  const me = save.fighters[meId];
  if (!me) return null;
  const opponent = save.fighters[bout.fighterAId === me.id ? bout.fighterBId : bout.fighterAId] ?? null;
  const event = save.events[bout.eventId];
  const rivalry = opponent ? findRivalry(save, me.id, opponent.id)?.intensity ?? 0 : 0;
  const table = save.rankings[bout.divisionId];
  const isChampion =
    (bout.isTitleFight || bout.isInterimTitleFight) &&
    Boolean(table) &&
    (table.championId === me.id || (bout.isInterimTitleFight && table.interimChampionId === me.id));
  return {
    save,
    me,
    opponent,
    eventName: event?.name ?? 'the card',
    eventDate: bout.date,
    boutId,
    isTitle: bout.isTitleFight,
    isInterim: bout.isInterimTitleFight,
    isMainEvent: bout.isMainEvent,
    shortNotice: daysBetween(bout.bookedOn, bout.date) < 24,
    rivalry,
    streak: me.winStreak,
    lossStreak: me.lossStreak,
    weightMisses: me.weightMisses,
    daysSinceLastFight: me.lastFightDate ? daysBetween(me.lastFightDate, save.date) : null,
    opponentRanked: opponent?.ranking !== null && opponent?.ranking !== undefined,
    homeCrowd: Boolean(event && opponent && event.country === me.country),
    isChampion,
    isRegional: Boolean(event?.promotionId),
    isAmateur: Boolean(bout.isAmateur),
    promotionName: promotionConfig(event?.promotionId)?.name ?? PROMOTION_NAME,
    boutOutcome: (() => {
      const res = save.history.results[boutId];
      if (!res) return null;
      if (res.winnerId === me.id) return 'won';
      if (res.winnerId === null) return 'draw';
      return 'lost';
    })(),
    contractExpiring: (() => {
      const con = me.contractId ? save.contracts[me.contractId] : null;
      return Boolean(!con || con.status !== 'active' || con.fightsRemaining <= 1);
    })(),
    recentUfcSigning: Boolean(save.regional?.callUp.calledUpOn && daysBetween(save.regional.callUp.calledUpOn, save.date) < 180),
    rng,
  };
}

function composeAnswer(tone: SocialTone, c: PresserContext, questionKey: string, alreadySaid: Set<string> = new Set()): PresserAnswer {
  // A question specific answer is always preferred. The generic bank is a fallback only. A
  // champion has a bank of their own where the challenger's lines would not make sense.
  const bank = (c.isChampion && QUESTION_ANSWERS[`${questionKey}-champion`]) || QUESTION_ANSWERS[questionKey];
  const specific = bank?.[tone];
  const pool = specific && specific.length > 0 ? specific : ANSWER_BANK[tone];
  // When a question has to come round again in the same fight week, the answer the player gave
  // the first time is not offered word for word a second time.
  const unsaid = pool.filter((t) => !alreadySaid.has(fill(t, c)));
  const text = fill(c.rng.pick(unsaid.length > 0 ? unsaid : pool), c);
  return {
    key: `${questionKey}-${tone}`,
    tone,
    label: TONE_LABEL[tone],
    text,
    risk: RISK[tone] ?? null,
    effects: EFFECTS[tone],
  };
}

/**
 * Builds a session, exactly once per bout and kind.
 *
 * Question selection avoids anything used in a recent session for this fighter, so a
 * career does not hear the same three questions at every press conference.
 */
export function createSession(
  save: SaveGame,
  boutId: BoutId,
  kind: PresserSession['kind'],
  rng: Rng
): PresserSession | null {
  if (!save.pressers) save.pressers = {};
  const id = `presser-${boutId}-${kind}`;
  if (save.pressers[id]) return save.pressers[id];
  const c = buildPresserContext(save, boutId, rng);
  if (!c) return null;
  c.kind = kind;

  // Career level history. A question archetype is blocked for 140 days or for the last
  // thirty questions asked, whichever is longer.
  const sessions = Object.values(save.pressers).sort((x, y) => (x.date < y.date ? 1 : -1));
  const recentByDate = sessions.filter((s) => daysBetween(s.date, save.date) < 140).flatMap((s) => s.questions.map((q) => q.id.split('|')[0]));
  const recentByCount = sessions.flatMap((s) => s.questions.map((q) => q.id.split('|')[0])).slice(0, 30);
  const recent = new Set([...recentByDate, ...recentByCount]);

  const eligible = QUESTIONS.filter((q) => {
    try {
      return q.applies(c);
    } catch {
      return false;
    }
  });
  // Fresh questions are always used first. The recently asked pool is only drawn on when
  // there are genuinely not enough fresh ones left to fill the session.
  //
  // Questions already asked for this bout, at media day or the press conference, are held back
  // entirely. Recency alone only pushed them to the stale pool, and a title fight's eligible
  // pool is small enough that the press conference refilled itself with the questions, and
  // often the exact answers, from the day before.
  const sameBoutSessions = Object.values(save.pressers).filter((s) => s.boutId === boutId && s.id !== id);
  const sameBout = new Set(sameBoutSessions.flatMap((s) => s.questions.map((q) => q.id.split('|')[0])));
  const alreadySaid = new Set(
    sameBoutSessions.flatMap((s) => s.questions.flatMap((q) => q.answers.map((a) => a.text)))
  );
  const fresh = eligible.filter((q) => !recent.has(q.key) && !sameBout.has(q.key));
  const stale = eligible.filter((q) => recent.has(q.key) && !sameBout.has(q.key));
  const repeated = eligible.filter((q) => sameBout.has(q.key));

  const bout = save.bouts[boutId];
  const headline = Boolean(bout?.isMainEvent || bout?.isTitleFight || bout?.isInterimTitleFight);
  const prelim = bout?.cardSegment === 'prelim' || bout?.cardSegment === 'early-prelim';
  const count =
    kind === 'post-fight-interview' ? 2 : kind === 'media-day' ? 3 : headline ? 6 : prelim ? 3 : 4;
  const chosen: QuestionTemplate[] = [];
  const drawFrom = (source: QuestionTemplate[]) => {
    const remaining = [...source];
    while (chosen.length < count && remaining.length > 0) {
      const pick = rng.weighted(remaining, (q) => q.weight ?? 1);
      chosen.push(pick);
      remaining.splice(remaining.indexOf(pick), 1);
    }
  };
  drawFrom(fresh);
  if (chosen.length < count) drawFrom(stale);
  // A short session is better than a repeated one, so a question from earlier in the week is
  // only asked again to reach the minimum of three.
  const minimum = Math.min(3, count);
  const repeats = [...repeated];
  while (chosen.length < minimum && repeats.length > 0) {
    const pick = rng.weighted(repeats, (q) => q.weight ?? 1);
    chosen.push(pick);
    repeats.splice(repeats.indexOf(pick), 1);
  }

  const session: PresserSession = {
    id,
    boutId,
    date: save.date,
    kind,
    questions: chosen.map((q, i) => ({
      id: `${q.key}|${i}`,
      askedBy: rng.pick(REPORTERS),
      text: fill(q.text(c), c),
      tags: q.tags,
      answers: q.tones.map((tone) => composeAnswer(tone, c, q.key, alreadySaid)),
      selectedKey: null,
      reaction: null,
    })),
    status: 'open',
    summary: null,
  };
  save.pressers[id] = session;
  return session;
}

/** Applies one answer, exactly once. Returns the reaction text. */
export function answerQuestion(save: SaveGame, sessionId: string, questionId: string, answerKey: string, rng: Rng): string | null {
  const session = save.pressers?.[sessionId];
  if (!session) return null;
  const question = session.questions.find((q) => q.id === questionId);
  if (!question || question.selectedKey) return question?.reaction ?? null;
  const answer = question.answers.find((x) => x.key === answerKey);
  if (!answer) return null;

  const me = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  // Labelled here, from the session's own kind, so the record says which occasion it came from.
  // A media day answer used to be recorded as a press conference one.
  const occasion = SESSION_LABEL[session.kind];
  if (me) applyPresserEffects(save, me, session, { ...answer, text: `${occasion}: ${answer.text}` }, rng, occasion.toLowerCase());

  question.selectedKey = answerKey;
  const bout = save.bouts[session.boutId];
  const opponent = bout && me ? save.fighters[bout.fighterAId === me.id ? bout.fighterBId : bout.fighterAId] : null;
  const crowd = fillPronouns(rng.pick(CROWD_RESPONSE[answer.tone]), pronouns(opponent ?? me));
  const opponentTraits = new Set(opponent?.personality?.traits ?? []);
  const oppHot = opponent ? opponentTraits.has('hot-tempered') || opponentTraits.has('arrogant') || opponentTraits.has('showman') || (opponent.personality?.ego ?? 50) >= 70 : false;
  const oppCalm = opponent ? opponentTraits.has('humble') || opponentTraits.has('respectful') || opponentTraits.has('calm') || (opponent.personality?.ego ?? 50) <= 40 : false;
  let opponentLine = '';
  if (opponent) {
    if (answer.tone === 'aggressive' || answer.tone === 'controversial' || answer.tone === 'provocative' || answer.tone === 'arrogant') {
      if (oppHot) {
        const hotLines = [
          ` ${opponent.name} jumps on the mic: "Keep talking like that and find out what happens when the door locks."`,
          ` ${opponent.name} shoots back: "Enjoy the headlines now, because Saturday gets ugly fast."`,
          ` ${opponent.name} slams the mic down: "That big mouth is getting shut in round one."`,
        ];
        opponentLine = rng.pick(hotLines);
        const pair = save.relationships?.[[me!.id, opponent.id].sort().join('|')];
        if (pair) {
          pair.rivalry = Math.min(100, pair.rivalry + 6);
          pair.publicHostility = Math.min(100, pair.publicHostility + 5);
        }
      } else if (oppCalm) {
        const calmLines = [
          ` ${opponent.name} smiles and shakes ${fillPronouns('{his}', pronouns(opponent))} head: "Talk does not win rounds. See you in the cage."`,
          ` ${opponent.name} leans back calmly: "Lots of noise. We stick to our work."`,
        ];
        opponentLine = rng.pick(calmLines);
      } else {
        const neutralHot = [
          ` ${opponent.name} answers back: "If you want to make this personal, we can settle it fight night."`,
          ` ${opponent.name} chuckles dryly: "Easy to sound invincible from behind a podium."`,
        ];
        opponentLine = rng.pick(neutralHot);
      }
    } else if (answer.tone === 'respectful' || answer.tone === 'humble' || answer.tone === 'diplomatic') {
      if (oppCalm) {
        opponentLine = ` ${opponent.name} nods in agreement: "Much respect. Both teams did the work, let us give the fans a great fight."`;
        const pair = save.relationships?.[[me!.id, opponent.id].sort().join('|')];
        if (pair) {
          pair.respect = Math.min(100, pair.respect + 4);
        }
      } else if (oppHot) {
        opponentLine = ` ${opponent.name} smirks: "Save the compliments for after I take your spot."`;
      } else {
        opponentLine = ` ${opponent.name} returns the courtesy and keeps focus on the matchup.`;
      }
    } else if (answer.tone === 'funny') {
      opponentLine = oppHot
        ? ` ${opponent.name} glares at the stage: "Laugh now. It will not be funny on Saturday."`
        : ` ${opponent.name} cracks a brief grin: "Fair line. Good luck keeping that humor in round two."`;
    } else if (answer.tone === 'technical' || answer.tone === 'calm') {
      opponentLine = oppCalm
        ? ` ${opponent.name} responds calmly: "Styles make fights. We prepared for every look you bring."`
        : ` ${opponent.name} brushes it off: "Game plans fade once the first clean shot lands."`;
    } else if (answer.tone === 'dismissive' || answer.tone === 'evasive') {
      opponentLine = oppHot
        ? ` ${opponent.name} leans forward: "Ducking the question and ducking the smoke, huh?"`
        : ` ${opponent.name} shrugs and lets the silence speak.`;
    }
  }
  question.reaction = `${crowd}${opponentLine}`;

  if (session.questions.every((q) => q.selectedKey)) {
    session.status = 'complete';
    session.summary = summarize(session);
  }
  return question.reaction;
}

/** What each kind of session is called in the hype record, fines and sponsor letters. */
const SESSION_LABEL: Record<PresserSession['kind'], string> = {
  'media-day': 'Media day',
  'press-conference': 'Press conference',
  'post-fight-interview': 'Post fight interview',
  'post-fight-press': 'Post fight press',
};

/** Shortens a quote at a word boundary, so a hype moment never ends in half a word. */
function shortQuote(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, '')}...`;
}

function summarize(session: PresserSession): string {
  const tones = session.questions
    .map((q) => q.answers.find((a) => a.key === q.selectedKey)?.tone)
    .filter((t): t is SocialTone => Boolean(t));
  const counts = new Map<SocialTone, number>();
  for (const t of tones) counts.set(t, (counts.get(t) ?? 0) + 1);
  const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!dominant) return 'The session passed without much of note.';
  switch (dominant) {
    case 'aggressive':
    case 'controversial':
      return 'That is the press conference that will lead every write up tonight.';
    case 'funny':
      return 'The room enjoyed it. Two clips are already circulating.';
    case 'respectful':
      return 'A measured session. The build stays about the fight.';
    case 'technical':
      return 'The analysts got what they came for.';
    case 'emotional':
      return 'A more personal session than most.';
    case 'silent':
    case 'evasive':
      return 'The media leave with less than they wanted.';
    default:
      return 'A straightforward session ahead of fight night.';
  }
}

/**
 * How much a point of opponent focus moves their fight night sharpness.
 *
 * Small: winding somebody up makes them train with more intent, it does not transform them.
 */
export const OPPONENT_FOCUS_SHARPNESS = 0.004;

/**
 * Applies one set of media effects: a press conference answer, or a faceoff choice.
 *
 * One function for both, because they carry the identical effect shape and the faceoff used to
 * hand roll its own version in the page, reading three of the six fields it declares. The fine it
 * warned about never happened, the rivalry it promised to raise or settle never moved, and the
 * opponent focus it claimed to cost never reached the opponent's camp.
 */
export function applyMediaEffects(
  save: SaveGame,
  me: Fighter,
  boutId: string,
  effects: SocialEffects,
  source: string,
  rng: Rng,
  /** Where it happened, mid sentence: 'faceoff', 'ceremonial weigh in'. Fines and sponsor letters name it. */
  occasion = 'press conference'
): void {
  applyPresserEffects(save, me, { boutId } as PresserSession, { effects, text: source } as PresserAnswer, rng, occasion);
}

function applyPresserEffects(
  save: SaveGame,
  me: Fighter,
  session: PresserSession,
  answer: PresserAnswer,
  rng: Rng,
  occasion: string
): void {
  const e = answer.effects;
  if (me.fame) {
    me.fame.favorability = clampPct(me.fame.favorability + (e.favorability ?? 0));
    me.fame.controversy = clampPct(me.fame.controversy + (e.controversy ?? 0));
    me.fame.mediaFriendliness = clampPct(me.fame.mediaFriendliness + (e.mediaReputation ?? 0));
    me.fame.promotionalTrust = clampPct(me.fame.promotionalTrust + (e.promotionRelationship ?? 0));
    me.fame.recognition = clampPct(me.fame.recognition + Math.abs(e.hype ?? 0) * 0.25);
  }
  if (e.confidence) me.momentum = clampPct(me.momentum + e.confidence);
  if (e.promotionRelationship) me.relationships.matchmaker = clampPct(me.relationships.matchmaker + e.promotionRelationship);
  if (me.social && e.followers) {
    const rate = e.followers > 0 ? 0.005 : -0.001;
    for (const key of Object.keys(me.social.followers) as (keyof typeof me.social.followers)[]) {
      me.social.followers[key] = Math.max(0, Math.round(me.social.followers[key] * (1 + rate)));
    }
  }
  const hype = hypeStore(save)[session.boutId];
  if (hype && e.hype) {
    hype.total = clampPct(hype.total + e.hype);
    hype.hardcore = clampPct(hype.hardcore + e.hype * 0.7);
    hype.casual = clampPct(hype.casual + e.hype * 1.15);
    hype.media = clampPct(hype.media + e.hype);
    // The label comes from the caller, because this applier serves the press conference, the
    // faceoff and the ceremonial weigh in, and hard coding one of them mislabelled the other two
    // in the record the player reads.
    addHypeMoment(save, session.boutId, shortQuote(answer.text, 80), e.hype);
  }
  if (e.fineRisk && rng.chance(e.fineRisk / 100)) {
    const fine = Math.round(3000 + rng.range(0, 12000));
    // `record` already reduces cash and the career expense total. Subtracting from career
    // earnings as well counted the same fine twice.
    record(save, me.id, 'out', 'fine', fine, `Commission fine for conduct at the ${occasion}`);
  }

  // Winding the opponent up makes them train harder for you. This was written onto every
  // aggressive answer and read by nothing, so needling an opponent had no cost at all.
  const bout = save.bouts[session.boutId];
  const opponent = bout ? save.fighters[bout.fighterAId === me.id ? bout.fighterBId : bout.fighterAId] : null;
  if (opponent && e.opponentFocus) {
    opponent.campSharpness = Math.max(0, Math.min(100, opponent.campSharpness + e.opponentFocus));
    // By fight week the opponent's camp has already been finalized, so their fight night sharpness
    // is fixed and nudging camp form alone would change nothing. The completed camp is adjusted
    // directly, which is the value `prepareSide` actually reads.
    for (const camp of Object.values(save.camps)) {
      if (camp.fighterId !== opponent.id || camp.boutId !== session.boutId) continue;
      if (camp.resultingSharpness === null) continue;
      camp.resultingSharpness = Math.max(0, Math.min(1, camp.resultingSharpness + e.opponentFocus * OPPONENT_FOCUS_SHARPNESS));
    }
  }

  // A rivalry the answer says it is stoking, or settling, actually moves. This was declared on
  // four of the twelve tones and applied by nothing, so the press conference, which is the only
  // build a fight week has, could not raise a rivalry by a single point. The faceoff then gated
  // its confrontational option on a rivalry the player had no way to create.
  if (e.rivalry && opponent) {
    applyRelationship(
      save,
      me.id,
      opponent.id,
      {
        rivalry: e.rivalry,
        publicHostility: e.rivalry > 0 ? e.rivalry * 0.8 : e.rivalry * 0.5,
        respect: e.rivalry < 0 ? -e.rivalry : 0,
      },
      e.rivalry > 0 ? 'social-hostile' : 'social-friendly',
      `${me.name} at the ${shortQuote(answer.text, 48)}`
    );
    if (e.rivalry > 0) escalateRivalry(save, me.id, opponent.id, 'personal', e.rivalry, 'the build to the fight');
  }

  // Saying something a sponsor cannot stand puts the agreement at risk. Also written everywhere
  // and read nowhere, so the morality clauses in every sponsorship meant nothing.
  if (e.sponsorRisk && e.sponsorRisk > 0) {
    for (const sponsor of sponsorsFor(save, me.id)) {
      if (sponsor.status !== 'active') continue;
      // Only an agreement that actually carries a morality clause can be broken over remarks.
      if (!sponsor.moralityClause) continue;
      // A satisfied sponsor rides it out. One already unhappy does not.
      const exposure = (e.sponsorRisk / 100) * (1 - sponsor.satisfaction / 100);
      if (!rng.chance(exposure)) continue;
      sponsor.status = 'terminated';
      sponsor.note = `Terminated after remarks at the ${occasion}.`;
      addInboxMessage(save, {
        sender: 'manager',
        senderName: sponsor.name,
        subject: `${sponsor.name} has ended the agreement`,
        body: `${sponsor.name} has terminated the sponsorship following your remarks at the ${occasion}. The morality clause was invoked.`,
        category: 'career',
        requiresAction: false,
        deadline: null,
        choices: [],
        linkedFighterId: me.id,
      });
      break;
    }
  }
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/** Deterministic seed so a session is identical when reloaded. */
export function presserRng(save: SaveGame, boutId: BoutId, kind: string): Rng {
  return new Rng(hashString(`presser-${boutId}-${kind}-${save.seed}`));
}

/** Faceoff choices at the ceremonial weigh in. */
export interface FaceoffChoice {
  key: string;
  label: string;
  detail: string;
  effects: SocialEffects;
  risk: string | null;
}

export function faceoffChoices(rivalry: number, opponent: Fighter | null = null): FaceoffChoice[] {
  const p = pronouns(opponent);
  const them = opponent ? p.him : 'them';
  return [
    { key: 'stare', label: 'Hold the stare', detail: 'Say nothing and lock eyes without blinking.', effects: { hype: 4, confidence: 1 }, risk: null },
    { key: 'handshake', label: 'Offer a handshake', detail: 'Keep it respectful and extend a hand.', effects: { favorability: 6, rivalry: -8, hype: -1 }, risk: null },
    { key: 'smile', label: 'Smile and step back', detail: 'Laugh off the tension and let them overreact.', effects: { favorability: 3, hype: 2, controversy: 1 }, risk: null },
    { key: 'step-in', label: 'Step in close', detail: 'Close the gap forehead-to-forehead and own the frame.', effects: { hype: 8, rivalry: 7, controversy: 3 }, risk: 'Security may step between you.' },
    { key: 'provoke', label: `Provoke ${them}`, detail: `Drop a sharp taunt inches from ${them}.`, effects: { hype: 9, rivalry: 10, controversy: 5, favorability: -2 }, risk: 'Expect an immediate reaction.' },
    { key: 'middle-finger', label: 'Show middle finger', detail: 'Flash the cameras and opponent a defiant salute.', effects: { hype: 12, controversy: 11, rivalry: 13, favorability: -4, fineRisk: 18 }, risk: 'Public backlash and possible commission warning.' },
    {
      key: 'shove',
      label: `Push ${them}`,
      detail: `Shove ${them} back in front of the cameras.`,
      effects: { hype: 15, controversy: 14, rivalry: rivalry > 45 ? 18 : 14, fineRisk: 48, favorability: -5 },
      risk: 'Likely fine and possible commission action.',
    },
  ];
}

export type FaceoffReactionKind =
  | 'push-back'
  | 'refuse-handshake'
  | 'shake-hands'
  | 'provoke-back'
  | 'laugh'
  | 'aggressive-stare'
  | 'step-up'
  | 'step-back'
  | 'middle-finger'
  | 'respect';

export interface FaceoffResolution {
  reactionKind: FaceoffReactionKind;
  reactionText: string;
  rivalryDelta: number;
  mediaDelta: number;
  respectDelta: number;
  hostilityDelta: number;
  /** Always 0 so face-off button picks never grant an artificial combat advantage. */
  fightStatBonus: 0;
}

/**
 * Resolves the opponent's live reaction to a player face-off action based on personality traits,
 * composure/self-control, aggression, rivalry, and prior meeting history. Never grants combat stats.
 */
export function resolveFaceoffInteraction(
  _player: Fighter | null,
  opponent: Fighter | null,
  choiceKey: string,
  rivalry: number,
  priorMeetings: number,
  rng: Rng
): FaceoffResolution {
  const name = opponent?.name ?? 'Your opponent';
  const traits = new Set(opponent?.personality?.traits ?? []);
  const composure = opponent?.subAttributes?.composure ?? 55;
  const aggression = opponent?.tendencies?.pressure ?? 0.5;
  const hotHeaded = traits.has('hot-tempered') || traits.has('aggressive') || traits.has('controversial') || aggression >= 0.72 || composure < 48;
  const respectful = traits.has('friendly') || traits.has('respectful') || traits.has('humble');
  const calm = traits.has('calm') || traits.has('patient') || traits.has('disciplined') || traits.has('strategic') || composure >= 72;
  const showman = traits.has('showman') || traits.has('arrogant');
  const rematchTag = priorMeetings > 0 ? ' Memories of your last fight clearly hang in the air.' : '';

  if (choiceKey === 'handshake') {
    if (rivalry >= 65 || (hotHeaded && rivalry >= 35)) {
      return {
        reactionKind: 'refuse-handshake',
        reactionText: `${name} ignores your outstretched hand, slaps it aside, and locks onto your chin with a cold stare.${rematchTag}`,
        rivalryDelta: 10,
        mediaDelta: 7,
        respectDelta: -6,
        hostilityDelta: 9,
        fightStatBonus: 0,
      };
    }
    if (showman && rng.chance(0.45)) {
      return {
        reactionKind: 'laugh',
        reactionText: `${name} glances down at your hand, laughs straight into the cameras, and waves you off before turning to pose.${rematchTag}`,
        rivalryDelta: 4,
        mediaDelta: 6,
        respectDelta: -3,
        hostilityDelta: 4,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'shake-hands',
      reactionText: `${name} nods once and shakes your hand firmly, keeping the exchange respectful before stepping back into stance.${rematchTag}`,
      rivalryDelta: -6,
      mediaDelta: 2,
      respectDelta: 8,
      hostilityDelta: -6,
      fightStatBonus: 0,
    };
  }

  if (choiceKey === 'shove') {
    if (hotHeaded || rivalry >= 55) {
      return {
        reactionKind: 'push-back',
        reactionText: `${name} erupts immediately and shoves you back hard as security dives in between both camps.${rematchTag}`,
        rivalryDelta: 16,
        mediaDelta: 14,
        respectDelta: -10,
        hostilityDelta: 14,
        fightStatBonus: 0,
      };
    }
    if (calm) {
      return {
        reactionKind: 'laugh',
        reactionText: `${name} absorbs the push without flinching, flashes a slow smirk toward the crowd, and lets you eat the heat from the promoter.${rematchTag}`,
        rivalryDelta: 9,
        mediaDelta: 10,
        respectDelta: -4,
        hostilityDelta: 7,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'step-up',
      reactionText: `${name} resets their feet instantly and steps right back into your chest, fists balled tight until officials force space.${rematchTag}`,
      rivalryDelta: 12,
      mediaDelta: 12,
      respectDelta: -7,
      hostilityDelta: 10,
      fightStatBonus: 0,
    };
  }

  if (choiceKey === 'middle-finger') {
    if (hotHeaded || (showman && rng.chance(0.55))) {
      return {
        reactionKind: 'middle-finger',
        reactionText: `${name} grins wide and shoots both middle fingers right back in your face as cameras erupt around the stage.${rematchTag}`,
        rivalryDelta: 14,
        mediaDelta: 13,
        respectDelta: -8,
        hostilityDelta: 12,
        fightStatBonus: 0,
      };
    }
    if (respectful && composure >= 60) {
      return {
        reactionKind: 'step-back',
        reactionText: `${name} shakes their head slowly, steps half a pace back, and refuses to stoop to the cameras.${rematchTag}`,
        rivalryDelta: 6,
        mediaDelta: 8,
        respectDelta: -5,
        hostilityDelta: 5,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'aggressive-stare',
      reactionText: `${name} doesn't blink at the gesture, jaw locked tight with pure hostility as the promoter edges closer.${rematchTag}`,
      rivalryDelta: 10,
      mediaDelta: 9,
      respectDelta: -6,
      hostilityDelta: 9,
      fightStatBonus: 0,
    };
  }

  if (choiceKey === 'provoke' || choiceKey === 'talk') {
    if (hotHeaded) {
      return {
        reactionKind: 'provoke-back',
        reactionText: `${name} snaps straight back with a loud stream of trash talk, pointing inches from your nose as the room roars.${rematchTag}`,
        rivalryDelta: 11,
        mediaDelta: 10,
        respectDelta: -5,
        hostilityDelta: 9,
        fightStatBonus: 0,
      };
    }
    if (calm) {
      return {
        reactionKind: 'laugh',
        reactionText: `${name} chuckles quietly, taps a finger to their temple, and holds an effortless deadpan stare while you finish talking.${rematchTag}`,
        rivalryDelta: 5,
        mediaDelta: 6,
        respectDelta: 1,
        hostilityDelta: 3,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'aggressive-stare',
      reactionText: `${name} bites down on the mouthpiece energy, leans forward silently, and replies with an unblinking glare.${rematchTag}`,
      rivalryDelta: 8,
      mediaDelta: 7,
      respectDelta: -2,
      hostilityDelta: 6,
      fightStatBonus: 0,
    };
  }

  if (choiceKey === 'step-in') {
    if (hotHeaded || rivalry >= 45) {
      return {
        reactionKind: 'step-up',
        reactionText: `${name} meets you head-on, forehead pressing hard into yours with zero give until officials separate the stare.${rematchTag}`,
        rivalryDelta: 10,
        mediaDelta: 9,
        respectDelta: -2,
        hostilityDelta: 8,
        fightStatBonus: 0,
      };
    }
    if (calm || respectful) {
      return {
        reactionKind: 'aggressive-stare',
        reactionText: `${name} holds their exact line, chin tucked and breathing steady without yielding an inch.${rematchTag}`,
        rivalryDelta: 4,
        mediaDelta: 5,
        respectDelta: 2,
        hostilityDelta: 2,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'step-back',
      reactionText: `${name} gives half a step to keep punching range clean and nods briefly toward the cameras.${rematchTag}`,
      rivalryDelta: 2,
      mediaDelta: 4,
      respectDelta: 1,
      hostilityDelta: 1,
      fightStatBonus: 0,
    };
  }

  if (choiceKey === 'smile') {
    if (hotHeaded) {
      return {
        reactionKind: 'provoke-back',
        reactionText: `${name} visibly bristles at the smirk and barks a sharp warning as security keeps an eye on the gap.${rematchTag}`,
        rivalryDelta: 7,
        mediaDelta: 6,
        respectDelta: -3,
        hostilityDelta: 6,
        fightStatBonus: 0,
      };
    }
    return {
      reactionKind: 'respect',
      reactionText: `${name} offers a faint nod back, breaks the stare cleanly, and focuses straight ahead toward fight night.${rematchTag}`,
      rivalryDelta: -1,
      mediaDelta: 3,
      respectDelta: 4,
      hostilityDelta: -1,
      fightStatBonus: 0,
    };
  }

  // Default: hold the stare
  if (respectful && rivalry < 30) {
    return {
      reactionKind: 'respect',
      reactionText: `${name} keeps it clean, holds a focused stare, and closes the moment with a subtle nod of respect.${rematchTag}`,
      rivalryDelta: 0,
      mediaDelta: 3,
      respectDelta: 4,
      hostilityDelta: 0,
      fightStatBonus: 0,
    };
  }
  return {
    reactionKind: 'aggressive-stare',
    reactionText: `${name} locks eyes straight through you without flinching, holding the tension until the promoter calls time.${rematchTag}`,
    rivalryDelta: rivalry >= 40 ? 4 : 2,
    mediaDelta: 4,
    respectDelta: 1,
    hostilityDelta: 2,
    fightStatBonus: 0,
  };
}

/**
 * Generates concrete, individualized faceoff behavior driven by personality traits, fame,
 * history, fight stakes, relationship tension, and transient mood.
 */
export function describeFaceoffBehavior(
  opponent: Fighter | null,
  player: Fighter | null,
  rivalry: number,
  isTitleBout = false,
  isMainEvent = false
): string {
  if (!opponent) {
    return 'Both athletes step forward on the stage as cameras move in for the final staredown.';
  }
  const traits = new Set(opponent.personality?.traits ?? []);
  const name = opponent.name;
  const mood = opponent.mood?.mood ?? null;
  const fame = opponent.fame?.recognition ?? opponent.popularity ?? 20;
  const stakes = isTitleBout
    ? ' With the belt sitting between them, the room falls quiet.'
    : isMainEvent
      ? ' The main-event crowd leans in for every movement.'
      : '';

  let action: string;
  if (rivalry >= 65 || (rivalry >= 45 && (traits.has('hot-tempered') || traits.has('aggressive') || mood === 'angry'))) {
    action = `${name} marches right into your space, jaw clenched, forehead nearly brushing yours before security inches closer. They bark a sharp warning under their breath and refuse to break glare.`;
  } else if (traits.has('arrogant') || traits.has('controversial') || traits.has('showman')) {
    action = fame >= 60
      ? `${name} grins at the cameras, flashes a slow point toward the crowd, then drifts close with chin raised and hands loose at their sides to steal the spotlight.`
      : `${name} smirks wide, talks steadily over the flashbulbs, and holds an exaggerated flex to draw a reaction out of you.`;
  } else if (traits.has('friendly') || traits.has('respectful') || traits.has('humble')) {
    action = `${name} steps up with a calm nod, extends a quick appreciative tap to the chest, and keeps the stare clean and focused without any theatrics.`;
  } else if (traits.has('calm') || traits.has('patient') || traits.has('strategic') || traits.has('disciplined')) {
    action = `${name} settles onto their mark with steady breathing, hands clasped cleanly behind their back, eyes locked dead level with zero wasted motion.`;
  } else if (traits.has('fearless') || traits.has('competitive')) {
    action = `${name} plants their feet firmly, leans slightly forward with an intense, unblinking lock, and steps in half a beat closer than expected.`;
  } else if (traits.has('reserved') || traits.has('private')) {
    action = `${name} keeps their expression unreadable, gives a brief tight glance from under the brow, and steps back almost the instant the photographer signals.`;
  } else if (mood === 'nervous' || mood === 'tense') {
    action = `${name} bounces slightly on the heels, rolls one shoulder loose, and flicks their eyes briefly toward the crowd before forcing a stiff staredown.`;
  } else if (rivalry >= 30) {
    action = `${name} holds a hard, lingering look and drops a quiet remark as the promoter steps between you.`;
  } else {
    action = `${name} squares up squarely, chin tucked and fists lightly raised for the final stare.`;
  }

  const playerNote =
    player?.personality?.traits.includes('showman')
      ? ' You feel the crowd waiting for your turn on the mic or pose.'
      : player?.personality?.traits.includes('calm')
        ? ' You keep your pulse flat and stay composed across from them.'
        : '';

  return `${action}${stakes}${playerNote}`;
}

