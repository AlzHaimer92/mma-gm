import { hashString, Rng } from '../rng';
import { addDays, daysBetween, formatMoney, type FighterId, type IsoDate } from '../types/common';
import type { Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { addHypeMoment, escalateRivalry, findRivalry, hypeStore } from './hype';
import { applyRelationship } from './relationships';
import { PROMOTION_MARKETING, PROMOTION_NAME } from '../config/branding';
import { PROVING_GROUND_ID } from '../config/regional';
import { record, sponsorsFor } from './finance';
import { addInboxMessage } from './inbox';
import { fillPronouns, pronouns } from './pronouns';
import { promotionConfig } from './regional';
import { dial } from './identity';
import type { FinishMethod } from '../types/fight';

/**
 * Social and media items that arrive through the inbox.
 *
 * Content is composed rather than written out. A template supplies the shape of an item,
 * context tags decide which templates are eligible, and the fragments that fill it are
 * chosen from banks keyed on tone. A few dozen templates and a few hundred fragments cover
 * many thousands of distinct items, and a rolling signature history stops the same one
 * appearing twice in a row.
 */

export type SocialTone =
  | 'respectful'
  | 'confident'
  | 'aggressive'
  | 'funny'
  | 'dismissive'
  | 'technical'
  | 'emotional'
  | 'honest'
  | 'evasive'
  | 'promotional'
  | 'controversial'
  | 'humble'
  | 'calm'
  | 'diplomatic'
  | 'arrogant'
  | 'provocative'
  | 'silent';

export const TONE_LABEL: Record<SocialTone, string> = {
  respectful: 'Respectful',
  confident: 'Confident',
  aggressive: 'Aggressive',
  funny: 'Funny',
  dismissive: 'Dismissive',
  technical: 'Technical',
  emotional: 'Emotional',
  honest: 'Honest',
  evasive: 'Evasive',
  promotional: 'Promotional',
  controversial: 'Controversial',
  humble: 'Humble',
  calm: 'Calm',
  diplomatic: 'Diplomatic',
  arrogant: 'Arrogant',
  provocative: 'Provocative',
  silent: 'Say nothing',
};

/** Where an item came from. */
export type SocialSource = 'opponent' | 'fans' | 'reporter' | 'teammate' | 'champion' | 'promotion' | 'sponsor' | 'rival' | 'former-opponent';

export type SocialContext =
  | 'fight-booked'
  | 'fight-week'
  | 'callout'
  | 'insult'
  | 'compliment'
  | 'training-footage'
  | 'weight-concern'
  | 'injury-rumor'
  | 'inactivity'
  | 'viral-clip'
  | 'judging-debate'
  | 'title-talk'
  | 'rematch-request'
  | 'promotion-request'
  | 'sponsor-request'
  | 'quote-out-of-context'
  | 'after-win'
  | 'after-loss';

export interface SocialReply {
  key: string;
  tone: SocialTone;
  label: string;
  /** What the player would be posting, composed for this exact item. */
  text: string;
  /** Short warning shown before selection when a choice carries real risk. */
  risk: string | null;
  effects: SocialEffects;
}

export interface SocialEffects {
  hype?: number;
  favorability?: number;
  controversy?: number;
  followers?: number;
  rivalry?: number;
  opponentFocus?: number;
  confidence?: number;
  mediaReputation?: number;
  promotionRelationship?: number;
  sponsorRisk?: number;
  fineRisk?: number;
}

export interface SocialItem {
  id: string;
  date: IsoDate;
  expiresOn: IsoDate;
  source: SocialSource;
  sourceName: string;
  sourceFighterId: FighterId | null;
  targetFighterId: FighterId;
  context: SocialContext;
  headline: string;
  body: string;
  replies: SocialReply[];
  selectedReplyKey: string | null;
  immediateReaction: string | null;
  resolvedOn: IsoDate | null;
  /** Stable identity so the same item is never generated twice. */
  idempotencyKey: string;
  /** Coarse signature used to avoid repeating the same shape of item. */
  signature: string;
  boutId: string | null;
}

// ---------------------------------------------------------------------------
// Fragment banks
// ---------------------------------------------------------------------------

const OPENERS: Record<SocialTone, string[]> = {
  respectful: ['Nothing but respect for {opp}.', 'A real test, and I am glad to have it.', '{opp} has earned every bit of this.'],
  confident: ['I have seen enough. {date} answers it.', 'The work is done. All that is left is the walk.', 'I like where I am at.'],
  aggressive: ['{opp} is going to find out what this level costs.', 'Talk all week. I only need fifteen minutes.', 'Somebody is getting carried out and it is not me.'],
  funny: ['Big words for someone who has to make weight too.', 'I have read the tweets. The grammar worries me more than the wrestling.', 'Sure. Bring a mouthguard.'],
  dismissive: ['Not thinking about it.', 'Next question.', '{He} can say what {he} likes. It does not change the matchup.'],
  technical: ['The read is simple. {He} resets to {his} right every time {he} is pressured.', 'It comes down to whether {he} can hold the center. {He} cannot.', 'Watch the second round of {his} last fight and you have the whole plan.'],
  emotional: ['This one means more than people know.', 'I have given up a lot to be standing here.', 'My family has carried this with me.'],
  honest: ['Honestly, it is a hard fight. That is why I took it.', 'I have doubts like anyone. I just do the work anyway.', '{He} is good. I think I am better.'],
  evasive: ['We will see on the night.', 'I do not want to get into that.', 'The fight is the answer.'],
  promotional: ['{event}. You do not want to miss this one.', 'Tell a friend. This is the one to watch.', 'Two fighters who came to finish. {date}.'],
  controversial: ['Half this division is protected and everyone knows it.', 'I said what I said. Somebody had to.', 'They gave {him} the ranking. I am taking it back.'],
  humble: ['I still have a lot to prove in this sport.', 'Every camp teaches me something new.', 'Credit to my team for keeping me grounded.'],
  calm: ['I am focused on what I can control.', 'No noise changes the game plan.', 'Stay steady and execute when the cage door shuts.'],
  diplomatic: ['Both sides have a job to do here.', 'I understand the business side and respect everyone involved.', 'We will handle it professionally.'],
  arrogant: ['There are levels to this, and {he} is not on mine.', 'They put {him} in front of me because nobody else wanted it.', 'I could beat {him} on my worst night.'],
  provocative: ['Keep smiling until the cage door locks.', 'I hope {he} trained harder than {he} talked this week.', 'Everybody is tough at the microphone until the first clean shot lands.'],
  silent: [],
};

const CLOSERS: Record<SocialTone, string[]> = {
  respectful: ['See you in there.', 'Good luck to {him} on the scale.', 'Let the fight decide it.'],
  confident: ['That is all.', 'See you {date}.', 'Nothing changes.'],
  aggressive: ['Bring whatever you have.', 'I will be waiting.', 'Say it again on Saturday.'],
  funny: ['Anyway, back to training.', 'Love you all.', 'Somebody get {him} a coach.'],
  dismissive: ['Moving on.', 'That is it from me.', ''],
  technical: ['That is the fight.', 'It is not complicated.', 'Simple as that.'],
  emotional: ['Thank you to everyone who stayed.', 'This is for them.', 'I am ready.'],
  honest: ['That is where I am at.', 'No spin.', 'Take it how you want.'],
  evasive: ['That is all I will say.', '', 'We will talk after.'],
  promotional: ['Do not miss it.', 'Tickets are moving.', 'Tune in.'],
  controversial: ['Quote me.', 'Somebody had to say it.', 'I am not apologizing.'],
  humble: ['Back to work on Monday.', 'Grateful for the chance.', 'Nothing is given.'],
  calm: ['We are ready.', 'One round at a time.', 'Keep it simple.'],
  diplomatic: ['Happy to let things play out.', 'Everyone earns their spot.', 'Looking forward to the next step.'],
  arrogant: ['Try to survive round one.', 'Remember who told you first.', 'Easy work.'],
  provocative: ['Show up ready or get embarrassed.', 'See you at the faceoff.', 'Clip that.'],
  silent: [],
};

const CROWD_REACTION = [
  'The clip does numbers by the evening.',
  'It gets picked up by two of the bigger accounts within the hour.',
  'The replies are split down the middle.',
  'Most of the responses are supportive.',
  'A few of the responses are not printable.',
  'It barely registers. The timeline moves on.',
];
/** Only for a fighter who has a last fight on record to argue about. */
const LAST_FIGHT_REACTION = 'The comment section turns into an argument about the last fight.';

// ---------------------------------------------------------------------------
// Item templates
// ---------------------------------------------------------------------------

interface Template {
  key: string;
  context: SocialContext;
  source: SocialSource;
  /** Which situations this template fits. */
  applies: (ctx: GenerationContext) => boolean;
  headline: (ctx: GenerationContext) => string;
  body: (ctx: GenerationContext) => string;
  /** Which tones make sense as a reply here. */
  tones: SocialTone[];
  baseEffects?: SocialEffects;
  /**
   * How long the same item from the same source stays away, in days. The default suits items
   * tied to a fight, which should be able to come round again in the next camp. The evergreen
   * ones (a clip resurfacing, a judging argument) could otherwise appear every three weeks for
   * a whole career.
   */
  cooldownDays?: number;
}

/** The default repeat window for a template that sets none. */
const DEFAULT_COOLDOWN_DAYS = 21;

/** The longest a former opponent's loss stays fresh enough for them to ask for it back. */
const REMATCH_WINDOW_DAYS = 3 * 365;

/** Judged results, the only ones a scorecard argument can be about. */
function isJudged(method: FinishMethod | null): boolean {
  return method !== null && /^(decision|draw|technical-decision|technical-draw)/.test(method);
}

export interface GenerationContext {
  save: SaveGame;
  me: Fighter;
  opponent: Fighter | null;
  eventName: string | null;
  eventDate: IsoDate | null;
  boutId: string | null;
  daysToFight: number | null;
  isTitleFight: boolean;
  rivalryIntensity: number;
  lastResultWasWin: boolean | null;
  /** How the last recorded fight ended, so text about it can be true to it. */
  lastResultMethod: FinishMethod | null;
  daysSinceLastFight: number | null;
  /** The booked card is on the regional circuit. */
  isRegional: boolean;
  /** The booked bout is an amateur one. */
  isAmateur: boolean;
  /** The booked card's promotion id, absent for the main promotion. */
  promotionId: string | null;
  /** The promotion putting on the booked card, or the main promotion. */
  promotionName: string;
  /**
   * The most recent fighter the player beat in this career who is still active in the division
   * and lost within the last three years. A rematch request needs somebody real to come from.
   */
  rematchCandidate: Fighter | null;
  rng: Rng;
}

/**
 * Fills a template. The pronoun tokens belong to whoever the item is about: the opponent by
 * default, or the former opponent or champion for the items that come from them. Everyone the
 * text can mean is in the player's division, so the player's division is the fallback.
 */
function fill(text: string, ctx: GenerationContext, subject: Fighter | null = ctx.opponent): string {
  const filled = text
    .replace(/\{opp\}/g, ctx.opponent?.name ?? 'the opponent')
    .replace(/\{me\}/g, ctx.me.name)
    .replace(/\{event\}/g, ctx.eventName ?? 'the card')
    .replace(/\{date\}/g, ctx.eventDate ?? 'fight night');
  return fillPronouns(filled, pronouns(subject ?? ctx.me));
}

/** The fighter an item's text is about, for its pronouns. */
function subjectOf(template: Template, ctx: GenerationContext): Fighter | null {
  if (template.source === 'former-opponent') return ctx.rematchCandidate;
  if (template.source === 'champion') return championOf(ctx);
  return ctx.opponent;
}

function championOf(ctx: GenerationContext): Fighter | null {
  const table = ctx.save.rankings[ctx.me.divisionId];
  return table?.championId ? ctx.save.fighters[table.championId] ?? null : null;
}

/**
 * Who a promotion's marketing request comes from. A regional card's own promotion asks, not
 * the main promotion that has never signed the fighter. The tryout series is the main
 * promotion's, so its marketing is the main promotion's too.
 */
export function marketingSenderFor(promotionId: string | null | undefined): string {
  if (!promotionId || promotionId === PROVING_GROUND_ID) return PROMOTION_MARKETING;
  return `${promotionConfig(promotionId)?.name ?? 'The promotion'} marketing`;
}

const TEMPLATES: Template[] = [
  {
    key: 'opp-training-footage',
    context: 'training-footage',
    source: 'opponent',
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 60,
    headline: (c) => `${c.opponent!.name} posts training footage`,
    body: (c) =>
      `${c.opponent!.name} put out a clip from camp. ${c.rng.pick([
        'Hard rounds, and the timing looks sharp.',
        'It is mostly pad work, edited well.',
        'The wrestling looks noticeably better than last time out.',
        'It is a highlight reel of one good round.',
      ])} The caption mentions you by name.`,
    tones: ['respectful', 'confident', 'dismissive', 'funny', 'technical', 'calm'],
  },
  {
    key: 'opp-callout',
    context: 'callout',
    source: 'opponent',
    applies: (c) => Boolean(c.opponent),
    headline: (c) => `${c.opponent!.name} calls you out`,
    body: (c) =>
      `${c.opponent!.name} says ${c.rng.pick([
        'you have been ducking the fight for a year',
        'the promotion had to talk you into this',
        '{he} has your number and everyone can see it',
        'you are the easiest name on the list',
      ])}. It is already being written up.`,
    tones: ['aggressive', 'dismissive', 'funny', 'confident', 'diplomatic', 'silent'],
    baseEffects: { rivalry: 6 },
  },
  {
    key: 'opp-insult',
    context: 'insult',
    source: 'opponent',
    applies: (c) => Boolean(c.opponent) && c.rivalryIntensity > 20,
    headline: (c) => `${c.opponent!.name} takes a shot at you`,
    body: (c) =>
      `${c.opponent!.name} posted something ${c.rng.pick(['personal', 'about your last performance', 'about your team', 'about your chin'])}. ${c.rng.pick(
        ['It is getting traction.', 'Your teammates are already replying.', 'The promotion has not commented.']
      )}`,
    tones: ['aggressive', 'controversial', 'dismissive', 'funny', 'silent'],
    baseEffects: { rivalry: 10 },
  },
  {
    key: 'opp-compliment',
    context: 'compliment',
    source: 'opponent',
    applies: (c) => Boolean(c.opponent) && c.rivalryIntensity < 25,
    headline: (c) => `${c.opponent!.name} speaks well of you`,
    body: (c) => `${c.opponent!.name} called you ${c.rng.pick(['the toughest out in the division', 'a problem for anyone', 'the fight {he} wanted'])}. No edge to it.`,
    tones: ['respectful', 'humble', 'confident', 'honest', 'funny'],
  },
  {
    key: 'fans-inactivity',
    context: 'inactivity',
    source: 'fans',
    cooldownDays: 75,
    applies: (c) => (c.daysSinceLastFight ?? 0) > 240 && !c.opponent,
    headline: () => 'Fans are asking where you have been',
    body: (c) => `A thread about the division has turned into an argument about your last ${Math.round((c.daysSinceLastFight ?? 300) / 30)} months out of the cage.`,
    tones: ['honest', 'promotional', 'dismissive', 'emotional'],
  },
  {
    key: 'fans-matchup-criticism',
    context: 'fight-booked',
    source: 'fans',
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 70,
    headline: () => 'Fans are picking the matchup apart',
    body: (c) =>
      `The booking is getting ${c.rng.pick(['a lukewarm reception', 'more attention than expected', 'compared unfavourably to another fight in the division'])}. ${c.rng.pick(
        ['Plenty of people think it is a mismatch.', 'The consensus has you as the underdog.', 'Most people expect a finish.']
      )}`,
    tones: ['promotional', 'confident', 'dismissive', 'funny', 'technical'],
  },
  {
    key: 'reporter-rumor',
    context: 'injury-rumor',
    source: 'reporter',
    // No reporter is chasing camp rumors about an amateur bout.
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 45 && !c.isAmateur,
    headline: () => 'A reporter is chasing an injury rumor',
    body: (c) =>
      `A reporter has asked whether camp has been interrupted. ${c.rng.pick([
        'Nothing has been published yet.',
        'They say two sources mentioned it.',
        'It is already half a story on social media.',
      ])}`,
    tones: ['honest', 'evasive', 'dismissive', 'confident'],
    baseEffects: { mediaReputation: 1 },
  },
  {
    key: 'weight-concern',
    context: 'weight-concern',
    source: 'fans',
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 21 && !c.isAmateur,
    headline: () => 'A weight cut clip is worrying people',
    body: () => 'A short clip from the gym has people speculating about how much is left to come off. It has been reposted with some unkind commentary.',
    tones: ['confident', 'honest', 'dismissive', 'funny'],
  },
  {
    key: 'viral-clip',
    context: 'viral-clip',
    source: 'fans',
    cooldownDays: 95,
    applies: () => true,
    headline: () => 'A clip of yours is going around',
    body: (c) =>
      `An old clip of you ${c.rng.pick(['finishing a sparring round', 'answering a question badly', 'warming up', 'in a scramble'])} has resurfaced and is being shared widely.`,
    tones: ['funny', 'promotional', 'dismissive', 'honest', 'humble'],
  },
  {
    key: 'promotion-promote',
    context: 'promotion-request',
    source: 'promotion',
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 35 && !c.isAmateur,
    headline: (c) => `The promotion wants you promoting ${c.eventName ?? 'the card'}`,
    body: (c) => `Marketing has asked for a post about ${c.eventName ?? 'the event'} on ${c.eventDate ?? 'fight night'}. It is a request, not an obligation.`,
    tones: ['promotional', 'confident', 'funny', 'silent'],
    baseEffects: { promotionRelationship: 2 },
  },
  {
    key: 'champion-dismissal',
    context: 'title-talk',
    source: 'champion',
    cooldownDays: 75,
    applies: (c) => {
      const table = c.save.rankings[c.me.divisionId];
      return Boolean(table?.championId) && table.championId !== c.me.id && (c.me.ranking ?? 99) <= 6;
    },
    headline: (c) => {
      const table = c.save.rankings[c.me.divisionId];
      const champ = table.championId ? c.save.fighters[table.championId] : null;
      return `${champ?.name ?? 'The champion'} does not rate you`;
    },
    body: (c) => {
      const table = c.save.rankings[c.me.divisionId];
      const champ = table.championId ? c.save.fighters[table.championId] : null;
      return `${champ?.name ?? 'The champion'} was asked about you and said ${c.rng.pick([
        'the division has more interesting names',
        'you need another win first',
        '{he} does not think about you at all',
      ])}.`;
    },
    tones: ['aggressive', 'confident', 'respectful', 'controversial'],
    baseEffects: { rivalry: 5 },
  },
  {
    key: 'former-opponent-rematch',
    context: 'rematch-request',
    source: 'former-opponent',
    cooldownDays: 90,
    // Somebody real the player beat in this career, still fighting in the division. It used to
    // fire on any record over four fights, so a fighter with no wins at all heard from
    // "somebody you have already beaten", who was never named.
    applies: (c) => Boolean(c.rematchCandidate) && !c.opponent,
    headline: (c) => `${c.rematchCandidate!.name} wants it again`,
    body: (c) =>
      `${c.rematchCandidate!.name} is publicly asking for a rematch, saying ${c.rng.pick([
        'the first one was close',
        '{he} was hurt going in',
        '{he} has changed camps',
      ])}.`,
    tones: ['dismissive', 'respectful', 'confident', 'funny'],
  },
  {
    key: 'teammate-defense',
    context: 'compliment',
    source: 'teammate',
    cooldownDays: 60,
    applies: (c) => Boolean(c.me.gymId) && c.rivalryIntensity > 15,
    headline: () => 'A teammate has stepped in for you',
    body: () => 'One of your training partners has replied to the noise on your behalf. It is well meant and slightly heated.',
    tones: ['respectful', 'funny', 'honest', 'silent'],
  },
  {
    key: 'judging-debate',
    context: 'judging-debate',
    source: 'fans',
    cooldownDays: 60,
    // Only a fight the judges decided, and only while it is recent. It fired after knockouts and
    // after fights a year old.
    applies: (c) => isJudged(c.lastResultMethod) && (c.daysSinceLastFight ?? 999) < 45,
    headline: () => 'A scorecard argument has your name in it',
    body: (c) => `An argument about judging in the division keeps circling back to your last fight. ${c.rng.pick(['Opinion is divided.', 'Most people agree with the decision.', 'A former judge weighed in.'])}`,
    tones: ['honest', 'technical', 'dismissive', 'controversial'],
  },
  {
    key: 'quote-out-of-context',
    context: 'quote-out-of-context',
    source: 'reporter',
    applies: (c) => (c.daysToFight ?? 99) < 30,
    headline: () => 'A quote of yours has been cut short',
    body: () => 'Something you said in an interview has been clipped so it reads far worse than you meant it. It is spreading faster than the full version.',
    tones: ['honest', 'funny', 'dismissive', 'emotional', 'silent'],
    baseEffects: { controversy: 3 },
  },
  {
    key: 'after-win-praise',
    context: 'after-win',
    source: 'fans',
    applies: (c) => c.lastResultWasWin === true && (c.daysSinceLastFight ?? 99) < 12,
    headline: () => 'The win is getting attention',
    body: (c) => `The performance is being replayed and picked apart. ${c.rng.pick(['People want to know who is next.', 'The finish is doing the rounds.', 'A few of the bigger names have commented.'])}`,
    tones: ['confident', 'humble', 'respectful', 'promotional', 'emotional', 'aggressive'],
  },
  {
    key: 'after-loss-criticism',
    context: 'after-loss',
    source: 'fans',
    applies: (c) => c.lastResultWasWin === false && (c.daysSinceLastFight ?? 99) < 12,
    headline: () => 'The loss is being dissected',
    body: (c) =>
      `The result has people questioning ${c.rng.pick([
        'your gas tank',
        'the game plan',
        'the corner',
        // Only a ranked fighter has a ranking to doubt.
        ...(c.me.ranking !== null ? ['whether the ranking was ever right'] : []),
      ])}.`,
    tones: ['honest', 'emotional', 'dismissive', 'confident', 'silent'],
  },
  {
    key: 'sponsor-post',
    context: 'sponsor-request',
    source: 'sponsor',
    cooldownDays: 60,
    applies: (c) => c.me.popularity > 25 && !c.isAmateur,
    headline: () => 'A sponsor wants a post',
    body: () => 'A brand you work with has asked for one post before the fight. It is straightforward and it pays.',
    tones: ['promotional', 'diplomatic', 'funny', 'honest', 'silent'],
    baseEffects: { sponsorRisk: -2 },
  },
  {
    key: 'fans-streak-buzz',
    context: 'after-win',
    source: 'fans',
    cooldownDays: 90,
    applies: (c) => c.me.winStreak >= 3,
    headline: (c) => `Fans are talking about your ${c.me.winStreak}-fight win streak`,
    body: (c) =>
      `With ${c.me.winStreak} straight wins, threads across the division are debating whether you are ready for a steeper step up next.`,
    tones: ['humble', 'confident', 'promotional', 'calm', 'aggressive'],
    baseEffects: { hype: 3, favorability: 2 },
  },
  {
    key: 'ranking-milestone-buzz',
    context: 'title-talk',
    source: 'reporter',
    cooldownDays: 100,
    applies: (c) => c.me.ranking !== null && c.me.ranking <= 10 && !c.isAmateur,
    headline: () => `Media round-up puts you in the top ten conversation`,
    body: (c) =>
      `Several analysts ranked your division this week and singled out number ${c.me.ranking} as a name that cannot be ignored much longer.`,
    tones: ['calm', 'humble', 'technical', 'diplomatic', 'controversial'],
    baseEffects: { mediaReputation: 2 },
  },
  {
    key: 'rival-reacts-win',
    context: 'callout',
    source: 'rival',
    cooldownDays: 60,
    applies: (c) => c.lastResultWasWin === true && (c.daysSinceLastFight ?? 999) < 35 && Boolean(c.rematchCandidate) && c.rivalryIntensity >= 25,
    headline: (c) => `${c.rematchCandidate?.name ?? 'A rival'} downplays your win`,
    body: () =>
      `A familiar rival was quick to comment after the result, insisting you still have not solved the matchup they represent.`,
    tones: ['calm', 'diplomatic', 'aggressive', 'funny', 'controversial', 'silent'],
    baseEffects: { rivalry: 5 },
  },
  {
    key: 'rival-reacts-loss',
    context: 'insult',
    source: 'rival',
    cooldownDays: 60,
    applies: (c) => c.lastResultWasWin === false && (c.daysSinceLastFight ?? 999) < 35 && Boolean(c.rematchCandidate),
    headline: (c) => `${c.rematchCandidate?.name ?? 'A rival'} piles on after the loss`,
    body: () =>
      `Within days of the setback, an old rival told reporters the result proved everything they had been saying all along.`,
    tones: ['humble', 'calm', 'honest', 'aggressive', 'dismissive', 'silent'],
    baseEffects: { rivalry: 7 },
  },
  {
    key: 'promotion-interest-hint',
    context: 'promotion-request',
    source: 'promotion',
    cooldownDays: 120,
    applies: (c) => c.me.winStreak >= 2 && !c.isAmateur && c.me.popularity >= 30,
    headline: (c) => `${c.promotionName} sees momentum building`,
    body: () =>
      `A matchmaker's assistant hinted that active media presence and a professional tone are helping your leverage heading into future bookings.`,
    tones: ['diplomatic', 'promotional', 'humble', 'confident', 'silent'],
    baseEffects: { promotionRelationship: 3 },
  },
  {
    key: 'coach-tactical-note',
    context: 'training-footage',
    source: 'teammate',
    cooldownDays: 75,
    applies: (c) => Boolean(c.opponent) && (c.daysToFight ?? 99) < 50,
    headline: () => 'Corner notes after sparring',
    body: () =>
      `Your coach pulled you aside after live rounds and suggested keeping the outside noise quiet until you have locked down your adjustments.`,
    tones: ['calm', 'technical', 'humble', 'confident', 'honest'],
    baseEffects: { confidence: 2 },
  },
];

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

const EFFECT_BY_TONE: Record<SocialTone, SocialEffects> = {
  respectful: { favorability: 3, hype: 1, mediaReputation: 2, rivalry: -3 },
  confident: { favorability: 2, hype: 3, confidence: 2 },
  aggressive: { hype: 6, controversy: 4, rivalry: 8, favorability: -1, opponentFocus: 3 },
  funny: { favorability: 4, followers: 400, hype: 2 },
  dismissive: { hype: -1, rivalry: 2, favorability: -1, opponentFocus: 2 },
  technical: { mediaReputation: 3, favorability: 1, hype: 1 },
  emotional: { favorability: 5, followers: 300, confidence: -1 },
  honest: { favorability: 4, mediaReputation: 3 },
  evasive: { mediaReputation: -2, hype: -1 },
  promotional: { hype: 5, promotionRelationship: 4, followers: 200 },
  controversial: { hype: 8, controversy: 9, favorability: -4, fineRisk: 6, sponsorRisk: 5, rivalry: 6 },
  humble: { favorability: 5, mediaReputation: 3, rivalry: -2 },
  calm: { mediaReputation: 3, confidence: 2, favorability: 2 },
  diplomatic: { mediaReputation: 4, promotionRelationship: 3, favorability: 2, rivalry: -2 },
  arrogant: { hype: 7, favorability: -4, controversy: 6, rivalry: 7, opponentFocus: 5, followers: 350 },
  provocative: { hype: 9, favorability: -2, controversy: 7, rivalry: 10, opponentFocus: 4, sponsorRisk: 4, followers: 450 },
  silent: { hype: -2, mediaReputation: -1, followers: -50 },
};

const RISK_TEXT: Partial<Record<SocialTone, string>> = {
  controversial: 'Likely to draw a fine or a sponsor complaint.',
  aggressive: 'Raises the temperature. The opponent will respond.',
  arrogant: 'Fans either love the swagger or root against you.',
  provocative: 'Directly baits the opponent and heats up the rivalry.',
  dismissive: 'Reads as disrespect to some of the audience.',
  silent: 'Saying nothing costs a little attention.',
  evasive: 'Reporters notice when a question is dodged.',
};

const CONTEXT_OPENERS: Partial<Record<SocialContext, Partial<Record<SocialTone, string[]>>>> = {
  'after-win': {
    confident: ['I told you what would happen once the cage door shut.', 'That was the performance we trained for all camp.'],
    humble: ['I am just glad the work showed up on fight night.', 'Still plenty to tighten up before the next one.'],
    respectful: ['Credit to a tough opponent who made me earn every minute.', 'Always appreciate sharing the cage with a competitor.'],
    promotional: ['If you liked that finish, wait until you see what is next.', 'Keep watching. We are just getting started.'],
    emotional: ['That win carried months of sacrifice with it.', 'My team and family felt every second of that walk.'],
    aggressive: ['That is what happens when people doubt my level.', 'Line up the next name and we will do it again.'],
    calm: ['Good result, now it is back to film and fundamentals.', 'Enjoyed the night, already thinking about the next camp.'],
  },
  'after-loss': {
    honest: ['No excuses. I came up short and I own every minute of it.', 'I fell short on the night and the tape will tell us why.'],
    emotional: ['That one stings more than I can put into words.', 'Hurts to let down the people who put everything into this camp.'],
    dismissive: ['People talk loud after one night. I know who I am.', 'Everyone has opinions from the couch.'],
    confident: ['A setback does not erase what I can do. I will be back sharper.', 'I know the adjustments and I will prove it next time out.'],
    calm: ['We took the lesson on the chin and we rebuild from Monday.', 'Losses happen at this level. Time to get back to work.'],
  },
  callout: {
    aggressive: ['Be careful what you ask for when you put my name in your mouth.', 'Sign the bout agreement and we can settle that talk fast.'],
    dismissive: ['Everybody drops my name when they want headlines.', 'You do not get a fight just by posting about me.'],
    funny: ['Glad to see I am still living rent free in your timeline.', 'Send the link to that post to the matchmakers too.'],
    confident: ['Say my name to the office, not just the camera.', 'If that fight gets offered, I will be ready on the date.'],
    diplomatic: ['If the matchmakers think it makes sense, my team will listen.', 'Let the rankings and the office decide what is next.'],
  },
  insult: {
    aggressive: ['Keep that exact energy when the doors lock.', 'Easy to type from behind a screen. Save it for fight night.'],
    controversial: ['Funny hearing that from someone whose last camp had more excuses than rounds.', 'Half the roster talks tough until the contract arrives.'],
    dismissive: ['Not giving that the reaction you are fishing for.', 'Cute line. Still does not win you rounds.'],
    funny: ['Must be a slow week in camp if you are writing material about me.', 'Hope the wrestling improves faster than the jokes.'],
    humble: ['I will let the work inside the cage do the answering.', 'No need to trade insults online.'],
    calm: ['Noise does not bother me. I focus on the fight in front of me.', 'Heard it. Does not change how I prepare.'],
  },
  compliment: {
    respectful: ['Appreciate that coming from someone who knows what this takes.', 'Always respect good energy in a tough sport.'],
    humble: ['Kind words. I still feel like I have a lot left to prove.', 'Thanks, just trying to keep getting better every camp.'],
    confident: ['I know what I bring in there, and glad others see it too.', 'Respect appreciated. The standard stays the same.'],
    honest: ['Nice to hear some honest perspective instead of the usual noise.', 'Means a lot. Everyone here is grinding for the same goal.'],
    funny: ['Appreciate it. Still not going to go easy if we ever meet in there.', 'Trying to keep the compliments coming with the performances.'],
  },
  'training-footage': {
    respectful: ['Looks like solid work in that clip. Good camp to both sides.', 'Sharp rounds. Expecting the best version on fight night.'],
    confident: ['A highlight clip does not change what happens over three or five rounds.', 'Nice pad work. Fight night feels very different.'],
    dismissive: ['Clips are easy to edit. Live rounds tell the truth.', 'Show me that when someone hits back.'],
    funny: ['Good lighting on that montage. See you at the weigh-ins.', 'Hope they saved some gas for the actual fight.'],
    technical: ['Notice how the hips sit back on that exchange. We already have a read on it.', 'Good speed on the entries, though the recovery line stays open.'],
    calm: ['Every fighter looks sharp in camp clips. We stick to our plan.', 'Quiet work matters more than what goes online.'],
  },
  'weight-concern': {
    confident: ['Scale will be on point like always. Zero concern on my end.', 'Weight is right on schedule.'],
    honest: ['Making weight is never comfortable, but we are right where we planned to be.', 'It takes discipline every single day, and my team tracks every ounce.'],
    dismissive: ['People panic over a ten-second clip every fight week.', 'Save the worry until I miss a mark.'],
    funny: ['Good to know everyone is suddenly my nutritionist this week.', 'Eating fine, cutting fine, fighting fine.'],
  },
  'injury-rumor': {
    honest: ['Every camp has bumps and bruises. I am healthy and fighting on schedule.', 'Nothing to hide here. Ready to make the walk.'],
    evasive: ['I do not discuss camp details with reporters before fight night.', 'My team handles medical updates, not Twitter.'],
    dismissive: ['Anonymous sources love inventing stories during fight week.', 'Fake drama. See you on the card.'],
    confident: ['No rumor slows me down. I will be in the cage on time.', 'Two sources are guessing. I am focused on winning.'],
  },
  'judging-debate': {
    honest: ['When it goes to the scorecards you always leave room for debate. That is on me to finish.', 'Close rounds get read differently by different eyes.'],
    technical: ['Control time only means so much without damage. Look at the significant exchanges round by round.', 'Judge the cleaner shots and ring pressure, not just the final minute.'],
    dismissive: ['Re-litigating old scorecards does not change the official record.', 'The judges scored it and I have moved on.'],
    controversial: ['Some judges watch a completely different fight than everyone sitting cageside.', 'The scoring criteria need real consistency across cards.'],
  },
  'promotion-request': {
    promotional: ['Happy to push the card. This matchup deserves every eye on it.', 'Lock in the date and share the clip. Let us build it properly.'],
    confident: ['People tune in to see real fights, and I will deliver on the night.', 'Put me under the lights and the performance sells itself.'],
    funny: ['Only if the poster gets my good side this time.', 'Consider it posted. Save me a bonus check.'],
    diplomatic: ['Glad to help promote the event alongside my team.', 'All about building the card for the fans.'],
    humble: ['Thankful for the platform and happy to do my part for the event.', 'Always appreciate the push from the promotion.'],
  },
  'sponsor-request': {
    promotional: ['Happy to give a shoutout to partners who back this camp.', 'Post is up. Appreciate the support behind the scenes.'],
    diplomatic: ['Glad we could knock that out quickly during a busy camp.', 'Professional partnership works both ways.'],
    funny: ['Check clears and the shoutout practically writes itself.', 'Keep the gear coming and I will keep wearing it.'],
    honest: ['I only post about brands I actually use in training.', 'Fair deal for a straightforward post.'],
  },
  'rematch-request': {
    dismissive: ['Already answered that question in the cage. Time to move forward.', 'I am looking ahead in the division, not backwards.'],
    respectful: ['I respect the drive to get one back. If it makes sense later, we can talk.', 'We had a real battle the first time. Nothing against running it back someday.'],
    confident: ['Run it back and the result only gets cleaner the second time.', 'You had your shot. Earn the next one and I will be waiting.'],
    funny: ['Maybe wait until you forget how the first one ended.', 'Change camps all you want, the habits still show up in round two.'],
  },
};

function composeReply(tone: SocialTone, ctx: GenerationContext, template: Template): SocialReply {
  const subject = subjectOf(template, ctx);
  const contextBank = CONTEXT_OPENERS[template.context]?.[tone];
  const openerPool = contextBank && contextBank.length > 0 ? contextBank : OPENERS[tone];
  const opener = openerPool.length > 0 ? fill(ctx.rng.pick(openerPool), ctx, subject) : '';
  const closer = CLOSERS[tone].length > 0 ? fill(ctx.rng.pick(CLOSERS[tone]), ctx, subject) : '';
  const text = tone === 'silent' ? 'No reply.' : [opener, closer].filter(Boolean).join(' ');
  const base = template.baseEffects ?? {};
  const toneEffects = EFFECT_BY_TONE[tone];
  const effects: SocialEffects = { ...toneEffects };
  for (const [k, v] of Object.entries(base)) {
    const key = k as keyof SocialEffects;
    effects[key] = (effects[key] ?? 0) + (v ?? 0);
  }
  return {
    key: `${template.key}-${tone}`,
    tone,
    label: TONE_LABEL[tone],
    text,
    risk: RISK_TEXT[tone] ?? null,
    effects,
  };
}

/** How many meaningful social items this week is allowed to produce. */
export function weeklySocialBudget(ctx: GenerationContext): number {
  // A promoted camp should produce two to five meaningful social interactions across six
  // to eight weeks, so roughly one every week or two while a fight is booked.
  const days = ctx.daysToFight;
  let budget = 0;
  if (days !== null && days <= 7) budget = 2;
  else if (days !== null && days <= 60) budget = 1;
  else if (days !== null) budget = 1;
  else budget = ctx.rng.chance(0.35) ? 1 : 0;
  if (ctx.rivalryIntensity > 55) budget += 1;
  // The dial is stored 0 to 100. Read raw against a 0 to 1 threshold, no fighter was ever shy.
  const openness = dial(ctx.me.personality, 'mediaComfort');
  if (openness < 0.3) budget = Math.max(0, budget - 1);
  if (ctx.me.popularity > 65) budget += 1;
  return Math.min(3, budget);
}

export function buildContext(save: SaveGame, me: Fighter, rng: Rng): GenerationContext {
  const bout = me.nextBoutId ? save.bouts[me.nextBoutId] : null;
  const live = bout && bout.status === 'scheduled' ? bout : null;
  const opponent = live ? save.fighters[live.fighterAId === me.id ? live.fighterBId : live.fighterAId] ?? null : null;
  const event = live ? save.events[live.eventId] ?? null : null;
  const lastResultId = me.boutIds.filter((id) => save.history.results[id]).pop();
  const lastResult = lastResultId ? save.history.results[lastResultId] : null;
  const rivalry = opponent ? findRivalry(save, me.id, opponent.id)?.intensity ?? 0 : 0;
  const promotionId = event?.promotionId ?? null;
  return {
    save,
    me,
    opponent,
    eventName: event?.name ?? null,
    eventDate: live?.date ?? null,
    boutId: live?.id ?? null,
    daysToFight: live ? daysBetween(save.date, live.date) : null,
    isTitleFight: Boolean(live?.isTitleFight || live?.isInterimTitleFight),
    rivalryIntensity: rivalry,
    lastResultWasWin: lastResult ? lastResult.winnerId === me.id : null,
    lastResultMethod: lastResult?.method ?? null,
    daysSinceLastFight: me.lastFightDate ? daysBetween(me.lastFightDate, save.date) : null,
    isRegional: Boolean(promotionId),
    isAmateur: Boolean(live?.isAmateur),
    promotionId,
    promotionName: promotionConfig(promotionId)?.name ?? PROMOTION_NAME,
    rematchCandidate: rematchCandidate(save, me),
    rng,
  };
}

function rematchCandidate(save: SaveGame, me: Fighter): Fighter | null {
  for (let i = me.boutIds.length - 1; i >= 0; i--) {
    const result = save.history.results[me.boutIds[i]];
    if (!result || result.winnerId !== me.id || !result.loserId) continue;
    if (daysBetween(result.date, save.date) > REMATCH_WINDOW_DAYS) break;
    const loser = save.fighters[result.loserId];
    if (!loser || loser.retired || loser.activityStatus !== 'active' || loser.divisionId !== me.divisionId) continue;
    return loser;
  }
  return null;
}

/**
 * Generates this week's social items for the player, respecting the budget and the
 * anti-repetition history. Returns only newly created items.
 */
export function generateSocialItems(save: SaveGame, me: Fighter, rng: Rng): SocialItem[] {
  if (!save.socialFeed) save.socialFeed = {};
  const ctx = buildContext(save, me, rng);
  const budget = weeklySocialBudget(ctx);
  if (budget === 0) return [];

  // The same archetype from the same source is blocked for its cooldown: three weeks for items
  // tied to a fight, longer for the evergreen ones.
  const lastSeen = new Map<string, number>();
  for (const i of Object.values(save.socialFeed)) {
    const sig = `${i.signature}|${i.sourceFighterId ?? 'none'}`;
    const days = daysBetween(i.date, save.date);
    if (!lastSeen.has(sig) || days < lastSeen.get(sig)!) lastSeen.set(sig, days);
  }
  const openCount = Object.values(save.socialFeed).filter((i) => i.resolvedOn === null && i.expiresOn >= save.date).length;
  if (openCount >= 4) return [];
  // One optional item a week, across the social feed and career life together.
  const createdThisWeek = Object.values(save.socialFeed).some(
    (i) => i.targetFighterId === me.id && daysBetween(i.date, save.date) < 7
  );
  if (createdThisWeek) return [];

  const eligible = TEMPLATES.filter((t) => {
    const sourceId = sourceFighterIdFor(t, ctx) ?? 'none';
    const seen = lastSeen.get(`${t.key}|${sourceId}`);
    if (seen !== undefined && seen < (t.cooldownDays ?? DEFAULT_COOLDOWN_DAYS)) return false;
    try {
      return t.applies(ctx);
    } catch {
      return false;
    }
  });
  if (eligible.length === 0) return [];

  const created: SocialItem[] = [];
  const want = Math.min(budget - openCount, eligible.length, OPTIONAL_SOCIAL_ITEMS_PER_WEEK);
  for (let i = 0; i < want; i++) {
    const template = rng.weighted(eligible, () => 1);
    if (created.some((c) => c.signature === template.key)) continue;
    const key = `social-${me.id}-${template.key}-${save.date}`;
    if (save.socialFeed[key]) continue;
    // An item about a booked fight cannot outlive the fight. It used to stay answerable for up
    // to nine days after the event, still saying all that was left was the walk.
    const tenDays = addDays(save.date, 10);
    const expiresOn = ctx.boutId && ctx.eventDate && ctx.eventDate < tenDays ? ctx.eventDate : tenDays;
    const subject = subjectOf(template, ctx);
    const item: SocialItem = {
      id: key,
      date: save.date,
      expiresOn,
      source: template.source,
      sourceName: sourceNameFor(template, ctx),
      sourceFighterId: sourceFighterIdFor(template, ctx),
      targetFighterId: me.id,
      context: template.context,
      headline: fill(template.headline(ctx), ctx, subject),
      body: fill(template.body(ctx), ctx, subject),
      replies: template.tones.map((tone) => composeReply(tone, ctx, template)),
      selectedReplyKey: null,
      immediateReaction: null,
      resolvedOn: null,
      idempotencyKey: key,
      signature: template.key,
      boutId: ctx.boutId,
    };
    save.socialFeed[key] = item;
    created.push(item);
  }
  return created;
}

/** Optional social items one weekly pass may create. */
export const OPTIONAL_SOCIAL_ITEMS_PER_WEEK = 1;

/** The fighter an item comes from, when it comes from one, so replies move that relationship. */
function sourceFighterIdFor(template: Template, ctx: GenerationContext): FighterId | null {
  if (template.source === 'opponent') return ctx.opponent?.id ?? null;
  if (template.source === 'former-opponent' || template.source === 'rival') return ctx.rematchCandidate?.id ?? null;
  return null;
}

function sourceNameFor(template: Template, ctx: GenerationContext): string {
  switch (template.source) {
    case 'opponent':
      return ctx.opponent?.name ?? 'Your opponent';
    case 'fans':
      return 'Fan reaction';
    case 'reporter':
      return 'Media';
    case 'teammate':
      return 'Teammate';
    case 'champion': {
      const table = ctx.save.rankings[ctx.me.divisionId];
      return table.championId ? ctx.save.fighters[table.championId]?.name ?? 'The champion' : 'The champion';
    }
    case 'promotion':
      return marketingSenderFor(ctx.promotionId);
    case 'sponsor':
      return 'Sponsor';
    case 'rival':
      return 'Rival';
    case 'former-opponent':
      return ctx.rematchCandidate?.name ?? 'Former opponent';
  }
}

/**
 * Applies a reply, exactly once. Returns the immediate reaction text, or null when the
 * item was already answered or does not exist.
 */
export function replyToSocialItem(save: SaveGame, itemId: string, replyKey: string, rng: Rng): string | null {
  const item = save.socialFeed?.[itemId];
  if (!item) return null;
  if (item.resolvedOn) return item.immediateReaction;
  const reply = item.replies.find((r) => r.key === replyKey);
  if (!reply) return null;
  // A pre fight item whose fight has happened, or fallen through, is closed rather than answered.
  // A stale screen could otherwise still apply its effects, hype included, to a finished bout.
  if (boutIsOver(save, item)) {
    closeAsFightHappened(save, item);
    return item.immediateReaction;
  }

  const me = save.fighters[item.targetFighterId];
  if (me) applySocialEffects(save, me, item, reply, rng);

  item.selectedReplyKey = replyKey;
  item.resolvedOn = save.date;
  // The argument about the last fight needs a last fight on record to argue about.
  const hasRecordedFight = Boolean(me?.boutIds.some((id) => save.history.results[id]));
  const reaction = rng.pick(hasRecordedFight ? [...CROWD_REACTION, LAST_FIGHT_REACTION] : CROWD_REACTION);
  const opponentLine =
    item.sourceFighterId && reply.tone !== 'silent'
      ? ` ${save.fighters[item.sourceFighterId]?.name ?? 'The other camp'} ${
          reply.tone === 'aggressive' || reply.tone === 'controversial' ? 'replies within the hour.' : 'does not respond.'
        }`
      : '';
  item.immediateReaction = `${reaction}${opponentLine}`;
  return item.immediateReaction;
}

/**
 * The follower effect a reply's declared figure is measured against.
 *
 * The effect tables express follower change as a rough count. This converts that into a rate, so
 * the numbers written in the tables are actually read rather than being decoration.
 */
export const SOCIAL_FOLLOWER_REFERENCE = 4000;
/** What ignoring a public question costs in media standing. */
export const IGNORED_ITEM_MEDIA_COST = 1;
/** Maximum proportional gain from one reply. */
export const SOCIAL_FOLLOWER_GAIN = 0.006;
/** Maximum proportional loss from one reply. Smaller, because reach is stickier than it looks. */
export const SOCIAL_FOLLOWER_LOSS = 0.003;

function applySocialEffects(save: SaveGame, me: Fighter, item: SocialItem, reply: SocialReply, rng: Rng): void {
  const e = reply.effects;
  if (me.fame) {
    me.fame.favorability = clampPct(me.fame.favorability + (e.favorability ?? 0));
    me.fame.controversy = clampPct(me.fame.controversy + (e.controversy ?? 0));
    // Recognition follows attention, and attention is what a reply generates whether the reaction
    // is good or bad, so the absolute value is right for a reply that lands. A reply that damages
    // the fight's hype does not make the fighter better known, so a negative effect is worth much
    // less than a positive one rather than the same.
    const hype = e.hype ?? 0;
    me.fame.recognition = clampPct(me.fame.recognition + (hype > 0 ? hype * 0.2 : hype * -0.05));
    me.fame.promotionalTrust = clampPct(me.fame.promotionalTrust + (e.promotionRelationship ?? 0));
    me.fame.mediaFriendliness = clampPct(me.fame.mediaFriendliness + (e.mediaReputation ?? 0));
  }
  if (me.social && e.followers) {
    // The per tone figures were written for every reply and then discarded: only the sign was
    // read, so a reply worth ten times another moved followers by exactly the same amount. The
    // magnitude now scales the rate, bounded so a single reply cannot transform an account.
    const magnitude = Math.min(1, Math.abs(e.followers) / SOCIAL_FOLLOWER_REFERENCE);
    const rate = e.followers > 0 ? SOCIAL_FOLLOWER_GAIN * magnitude : -SOCIAL_FOLLOWER_LOSS * magnitude;
    for (const key of Object.keys(me.social.followers) as (keyof typeof me.social.followers)[]) {
      me.social.followers[key] = Math.max(0, Math.round(me.social.followers[key] * (1 + rate)));
    }
  }
  if (e.confidence) me.momentum = clampPct(me.momentum + e.confidence);
  if (e.promotionRelationship) me.relationships.matchmaker = clampPct(me.relationships.matchmaker + e.promotionRelationship);

  if (item.sourceFighterId) {
    // Social exchanges move the full relationship, not just a rivalry counter. A respectful
    // or funny reply builds friendship; an aggressive one builds hostility.
    const friendly =
      reply.tone === 'respectful' ||
      reply.tone === 'funny' ||
      reply.tone === 'emotional' ||
      reply.tone === 'honest' ||
      reply.tone === 'humble' ||
      reply.tone === 'diplomatic';
    const hostile = reply.tone === 'aggressive' || reply.tone === 'controversial' || reply.tone === 'dismissive';
    applyRelationship(
      save,
      me.id,
      item.sourceFighterId,
      {
        friendship: friendly ? 7 : hostile ? -6 : 0,
        respect:
          reply.tone === 'respectful' || reply.tone === 'humble'
            ? 8
            : reply.tone === 'technical' || reply.tone === 'calm' || reply.tone === 'diplomatic'
              ? 5
              : hostile
                ? -3
                : 1,
        rivalry: e.rivalry ?? 0,
        publicHostility: hostile ? 8 : friendly ? -4 : 0,
        privateHostility: reply.tone === 'controversial' ? 6 : 0,
        trust: friendly ? 4 : hostile ? -3 : 0,
      },
      friendly ? 'social-friendly' : hostile ? 'social-hostile' : 'compliment',
      `${me.name} replied ${reply.label.toLowerCase()} to ${save.fighters[item.sourceFighterId]?.name ?? 'them'}.`
    );
    if (e.rivalry && e.rivalry > 0) {
      escalateRivalry(save, me.id, item.sourceFighterId, 'personal', e.rivalry, 'an exchange on social media');
    }
  }

  if (item.boutId && e.hype) {
    const store = hypeStore(save);
    const h = store[item.boutId];
    if (h) {
      h.total = clampPct(h.total + e.hype);
      h.hardcore = clampPct(h.hardcore + e.hype * 0.6);
      h.casual = clampPct(h.casual + e.hype * 1.1);
      h.media = clampPct(h.media + e.hype * 0.9);
      addHypeMoment(save, item.boutId, `${me.name}: ${shortQuote(reply.text, 80)}`, e.hype);
    }
  }

  // Winding an opponent up sharpens their camp, and saying something a sponsor cannot stand puts
  // the agreement at risk. Both are declared on social replies exactly as they are on press
  // conference answers, and both were read by nothing here, so the same words cost the player
  // something from a podium and nothing from a phone.
  if (item.sourceFighterId && e.opponentFocus) {
    const other = save.fighters[item.sourceFighterId];
    if (other) {
      other.campSharpness = clampPct(other.campSharpness + e.opponentFocus);
      for (const camp of Object.values(save.camps)) {
        if (camp.fighterId !== other.id || camp.resultingSharpness === null) continue;
        if (item.boutId && camp.boutId !== item.boutId) continue;
        camp.resultingSharpness = Math.max(0, Math.min(1, camp.resultingSharpness + e.opponentFocus * 0.01));
      }
    }
  }
  // The same handling as a press conference: the player's own agreements only, a note on the
  // sponsor and a letter in the inbox. A termination used to happen in silence, so the player
  // found a sponsor missing with no idea why.
  if (e.sponsorRisk && e.sponsorRisk > 0) {
    for (const sponsor of sponsorsFor(save, me.id)) {
      if (sponsor.status !== 'active' || !sponsor.moralityClause) continue;
      const exposure = (e.sponsorRisk / 100) * (1 - sponsor.satisfaction / 100);
      if (!rng.chance(exposure)) continue;
      sponsor.status = 'terminated';
      sponsor.note = 'Terminated after a social media post.';
      addInboxMessage(save, {
        sender: 'manager',
        senderName: sponsor.name,
        subject: `${sponsor.name} has ended the agreement`,
        body: `${sponsor.name} has terminated the sponsorship over your post. The morality clause was invoked.`,
        category: 'career',
        requiresAction: false,
        deadline: null,
        choices: [],
        linkedFighterId: me.id,
      });
    }
  }

  // Risk is realized here rather than being a label with no consequence.
  if (e.fineRisk && rng.chance(e.fineRisk / 100)) {
    const fine = Math.round(2000 + rng.range(0, 8000));
    record(save, me.id, 'out', 'fine', fine, 'Fine for a social media post');
    addInboxMessage(save, {
      sender: 'commission',
      senderName: 'Athletic commission',
      subject: 'A fine for a post',
      body: `The commission has fined you ${formatMoney(fine)} over a social media post.`,
      category: 'career',
      requiresAction: false,
      deadline: null,
      choices: [],
      linkedFighterId: me.id,
    });
  }
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/** Shortens a quote at a word boundary, so a hype moment never ends in half a word. */
function shortQuote(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, '')}...`;
}

/** The item belongs to a bout that is no longer coming up: fought, cancelled or gone. */
function boutIsOver(save: SaveGame, item: SocialItem): boolean {
  if (!item.boutId) return false;
  return save.bouts[item.boutId]?.status !== 'scheduled';
}

function closeAsFightHappened(save: SaveGame, item: SocialItem): void {
  item.resolvedOn = save.date;
  item.immediateReaction = save.bouts[item.boutId ?? '']?.status === 'completed' ? 'The fight has happened.' : 'The fight is off.';
}

/** Items awaiting a reply that have not expired. */
export function openSocialItems(save: SaveGame): SocialItem[] {
  if (!save.socialFeed) return [];
  return Object.values(save.socialFeed)
    .filter((i) => i.resolvedOn === null && i.expiresOn >= save.date)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Expires unanswered items and drops old resolved ones. */
export function pruneSocial(save: SaveGame, keepDays = 200): number {
  if (!save.socialFeed) return 0;
  let removed = 0;
  for (const id of Object.keys(save.socialFeed)) {
    const item = save.socialFeed[id];
    // An item about a fight that has happened is closed without the cost of ignoring it. Nobody
    // answers a pre fight question after the fight, and the player was never asked to.
    if (item.resolvedOn === null && boutIsOver(save, item)) closeAsFightHappened(save, item);
    if (item.resolvedOn === null && item.expiresOn < save.date) {
      item.resolvedOn = save.date;
      item.immediateReaction = 'The moment passed without a reply.';
      // Ignoring an item was strictly cheaper than answering it with the silent reply, so the
      // dominant strategy was to never open the inbox. Letting a question go unanswered in public
      // costs a little media standing, which is what the silent reply also costs.
      const me = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
      if (me?.fame && item.sourceFighterId !== me.id) {
        me.fame.mediaFriendliness = clampPct(me.fame.mediaFriendliness - IGNORED_ITEM_MEDIA_COST);
      }
    }
    if (item.resolvedOn && daysBetween(item.resolvedOn, save.date) > keepDays) {
      delete save.socialFeed[id];
      removed++;
    }
  }
  return removed;
}

/** Deterministic per fighter seed so social generation never touches the shared stream. */
export function socialRng(save: SaveGame, fighterId: FighterId): Rng {
  return new Rng(hashString(`social-${fighterId}-${save.date}-${save.seed}`));
}
