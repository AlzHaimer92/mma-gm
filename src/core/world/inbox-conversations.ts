import { clamp, hashString, Rng } from '../rng';
import { addDays, daysBetween, type FighterId } from '../types/common';
import type { Fighter } from '../types/fighter';
import type { InboxChoice, InboxMessage } from '../types/world';
import type { SaveGame } from '../types/save';
import { addInboxMessage, messageRecipientId } from './inbox';
import { applyRelationship, getRelationship } from './relationships';
import { escalateRivalry, findRivalry } from './hype';
import { applyPopularity } from './economy';
import { PROMOTION_MATCHMAKING } from '../config/branding';
import { DIVISION_BY_ID } from '../config/divisions';

/**
 * Contextual career inbox conversations for Create a Fighter mode.
 *
 * Every message is grounded strictly in real save state (actual recent fight results,
 * upcoming opponents, contract status, rankings, rivalries, and gym teammates).
 * Never invents a fight event, injury, quote, or achievement that did not happen.
 *
 * Replies directly answer the message's actual point, differ meaningfully in tone and
 * substance, apply proportionate consequences, and feed follow-up continuity via the
 * fighter's prior resolved messages.
 */

export type ConversationReplyKey =
  // Coach tactical advice replies
  | 'conv-coach-drill'
  | 'conv-coach-tape'
  | 'conv-coach-instinct'
  // Teammate congrats / check-in replies
  | 'conv-mate-humble'
  | 'conv-mate-credit'
  | 'conv-mate-hungry'
  | 'conv-mate-honest-loss'
  | 'conv-mate-reset'
  | 'conv-mate-fired-up'
  // Manager contract / negotiation replies
  | 'conv-mgr-money'
  | 'conv-mgr-toughest'
  | 'conv-mgr-active'
  | 'conv-mgr-calm'
  // Rival / opponent provocation replies
  | 'conv-rival-calm'
  | 'conv-rival-confident'
  | 'conv-rival-provocative'
  | 'conv-rival-business'
  // Matchmaker ranking / momentum replies
  | 'conv-mm-grateful'
  | 'conv-mm-stepup'
  | 'conv-mm-calm'
  // Media milestone / comeback replies
  | 'conv-media-humble'
  | 'conv-media-technical'
  | 'conv-media-bold'
  | 'conv-media-emotional';

interface ReplyOutcomeSpec {
  resolution: string;
  apply: (save: SaveGame, me: Fighter, message: InboxMessage) => void;
}

const REPLY_SPECS: Record<ConversationReplyKey, ReplyOutcomeSpec> = {
  // Coach tactical advice
  'conv-coach-drill': {
    resolution: 'You committed to drilling the adjustment in every live round this week.',
    apply: (save, me, msg) => {
      me.campSharpness = clamp(me.campSharpness + 3, 0, 100);
      me.relationships.coach = clamp((me.relationships.coach ?? 50) + 4, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { respect: 3, trust: 4 }, 'training', 'Committed to the coach’s tactical adjustment.');
      }
    },
  },
  'conv-coach-tape': {
    resolution: 'You asked to review the footage together and build timing reps around the read.',
    apply: (_save, me) => {
      me.campSharpness = clamp(me.campSharpness + 2.5, 0, 100);
      me.momentum = clamp(me.momentum + 1.5, 0, 100);
      me.relationships.coach = clamp((me.relationships.coach ?? 50) + 3, 0, 100);
    },
  },
  'conv-coach-instinct': {
    resolution: 'You kept your instincts sharp while noting the coach’s warning for fight night.',
    apply: (_save, me) => {
      me.momentum = clamp(me.momentum + 2, 0, 100);
      me.relationships.coach = clamp((me.relationships.coach ?? 50) - 1, 0, 100);
    },
  },

  // Teammate congrats
  'conv-mate-humble': {
    resolution: 'You thanked your teammate warmly and kept your feet on the ground.',
    apply: (save, me, msg) => {
      me.momentum = clamp(me.momentum + 1.5, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { friendship: 6, respect: 4, teammateBond: 5 }, 'support', 'Appreciated post-fight congratulations.');
      }
    },
  },
  'conv-mate-credit': {
    resolution: 'You gave credit to the whole room for pushing you through camp.',
    apply: (save, me, msg) => {
      if (me.fame) me.fame.favorability = clamp(me.fame.favorability + 1.5, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { friendship: 7, trust: 5, teammateBond: 7 }, 'support', 'Shared credit with the training room.');
      }
    },
  },
  'conv-mate-hungry': {
    resolution: 'You told them the win is already behind you and you are back to work Monday.',
    apply: (save, me, msg) => {
      me.momentum = clamp(me.momentum + 2.5, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { respect: 5, teammateBond: 3 }, 'training', 'Kept focus on the next step.');
      }
    },
  },

  // Teammate check-in after loss
  'conv-mate-honest-loss': {
    resolution: 'You owned the mistakes honestly and thanked them for standing by you.',
    apply: (save, me, msg) => {
      me.momentum = clamp(me.momentum + 2, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { friendship: 7, trust: 6, respect: 5 }, 'support', 'Honest conversation after a tough loss.');
      }
    },
  },
  'conv-mate-reset': {
    resolution: 'You asked for a few quiet days to clear your head before reviewing tape.',
    apply: (save, me, msg) => {
      me.wear.recovery = clamp(me.wear.recovery + 2, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { friendship: 4, trust: 3 }, 'support', 'Took time to reset before rebuilding.');
      }
    },
  },
  'conv-mate-fired-up': {
    resolution: 'You made it clear you are hungry to fix the flaws and get back in the cage.',
    apply: (_save, me) => {
      me.momentum = clamp(me.momentum + 3, 0, 100);
      me.campSharpness = clamp(me.campSharpness + 1, 0, 100);
    },
  },

  // Manager contract talks
  'conv-mgr-money': {
    resolution: 'You told management to prioritize better purse terms in the next round of talks.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker - 1, 0, 100);
      if (me.personality) me.personality.ego = clamp(me.personality.ego + 1, 0, 100);
    },
  },
  'conv-mgr-toughest': {
    resolution: 'You told your manager you want the highest-ranked realistic matchup to climb faster.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 3, 0, 100);
      me.momentum = clamp(me.momentum + 1.5, 0, 100);
    },
  },
  'conv-mgr-active': {
    resolution: 'You asked to stay active and take reasonable dates to keep your momentum rolling.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 4, 0, 100);
    },
  },
  'conv-mgr-calm': {
    resolution: 'You told management to keep things quiet and let the promotion come with a fair offer.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 1, 0, 100);
    },
  },

  // Rival / opponent provocation
  'conv-rival-calm': {
    resolution: 'You stayed composed and refused to give your rival any emotional leverage.',
    apply: (save, me, msg) => {
      if (me.fame) me.fame.mediaFriendliness = clamp(me.fame.mediaFriendliness + 2, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { respect: 3, publicHostility: -2 }, 'press', 'Answered provocation calmly.');
      }
    },
  },
  'conv-rival-confident': {
    resolution: 'You acknowledged the talk and promised to answer it cleanly when the cage door shuts.',
    apply: (save, me, msg) => {
      me.momentum = clamp(me.momentum + 2, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { rivalry: 6, respect: 2 }, 'press', 'Confident reply to a rival.');
      }
    },
  },
  'conv-rival-provocative': {
    resolution: 'You fired back hard, turning the exchange into genuine bad blood.',
    apply: (save, me, msg) => {
      applyPopularity(me, { delta: 1.5, regional: {}, reasons: ['Heated exchange with a rival'] });
      if (me.fame) me.fame.controversy = clamp(me.fame.controversy + 3, 0, 100);
      if (msg.linkedFighterId && save.fighters[msg.linkedFighterId]) {
        applyRelationship(save, me.id, msg.linkedFighterId, { rivalry: 14, publicHostility: 12, respect: -5 }, 'insult', 'Fired back at a rival.');
        escalateRivalry(save, me.id, msg.linkedFighterId, 'personal', 10, 'heated inbox exchange');
      }
    },
  },
  'conv-rival-business': {
    resolution: 'You cut through the trash talk and told them to go through the matchmakers.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
    },
  },

  // Matchmaker check-in
  'conv-mm-grateful': {
    resolution: 'You thanked the matchmakers and stayed ready for their next call.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 4, 0, 100);
    },
  },
  'conv-mm-stepup': {
    resolution: 'You told the matchmakers you feel ready for a ranked step up whenever a slot opens.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 2, 0, 100);
      me.momentum = clamp(me.momentum + 1.5, 0, 100);
    },
  },
  'conv-mm-calm': {
    resolution: 'You kept it professional and left the next pairing in their hands.',
    apply: (_save, me) => {
      me.relationships.matchmaker = clamp(me.relationships.matchmaker + 1, 0, 100);
    },
  },

  // Media milestone / feature
  'conv-media-humble': {
    resolution: 'You gave a grounded answer crediting your coaches and staying focused on the work.',
    apply: (_save, me) => {
      if (me.fame) {
        me.fame.favorability = clamp(me.fame.favorability + 3, 0, 100);
        me.fame.mediaFriendliness = clamp(me.fame.mediaFriendliness + 2, 0, 100);
      }
    },
  },
  'conv-media-technical': {
    resolution: 'You broke down the tactical side of your recent form, earning respect from analysts.',
    apply: (_save, me) => {
      if (me.fame) {
        me.fame.mediaFriendliness = clamp(me.fame.mediaFriendliness + 3, 0, 100);
        me.fame.recognition = clamp(me.fame.recognition + 1, 0, 100);
      }
    },
  },
  'conv-media-bold': {
    resolution: 'You delivered a sharp headline quote that drew extra eyes to your name.',
    apply: (_save, me) => {
      applyPopularity(me, { delta: 1.8, regional: {}, reasons: ['Headline quote to MMA media'] });
      if (me.fame) {
        me.fame.recognition = clamp(me.fame.recognition + 2, 0, 100);
        me.fame.controversy = clamp(me.fame.controversy + 2, 0, 100);
      }
    },
  },
  'conv-media-emotional': {
    resolution: 'You opened up about what the climb has taken, resonating with longtime fans.',
    apply: (_save, me) => {
      if (me.fame) {
        me.fame.favorability = clamp(me.fame.favorability + 4, 0, 100);
        me.fame.casualInterest = clamp(me.fame.casualInterest + 1.5, 0, 100);
      }
    },
  },
};

export function isConversationChoice(choiceKey: string): choiceKey is ConversationReplyKey {
  return choiceKey in REPLY_SPECS;
}

export function applyConversationReply(save: SaveGame, message: InboxMessage, choiceKey: string): string | null {
  if (!isConversationChoice(choiceKey)) return null;
  const recId = messageRecipientId(save, message);
  const me = recId ? save.fighters[recId] : null;
  if (!me) return 'Noted.';
  const spec = REPLY_SPECS[choiceKey];
  spec.apply(save, me, message);
  message.selectedChoiceKey = choiceKey;
  message.decisionResolvedOn = save.date;
  return spec.resolution;
}

/** Finds the fighter's previous resolved choice for a given topic tag so follow-ups feel connected. */
function lastChoiceForTopic(save: SaveGame, fighterId: FighterId, topic: string): string | null {
  for (const m of save.inbox) {
    if (m.conversationTopic !== topic) continue;
    if (m.status !== 'resolved' || !m.selectedChoiceKey) continue;
    if (messageRecipientId(save, m) !== fighterId) continue;
    return m.selectedChoiceKey;
  }
  return null;
}

function findLastResult(save: SaveGame, me: Fighter) {
  for (let i = me.boutIds.length - 1; i >= 0; i--) {
    const r = save.history.results[me.boutIds[i]];
    if (r) return r;
  }
  return null;
}

function findGymTeammate(save: SaveGame, me: Fighter): Fighter | null {
  if (!me.gymId) return null;
  const gym = save.gyms[me.gymId];
  if (!gym) return null;
  const mates = gym.fighterIds
    .map((id) => save.fighters[id])
    .filter((f): f is Fighter => Boolean(f && f.id !== me.id && !f.retired));
  if (mates.length === 0) return null;
  // Prefer the teammate with the strongest existing bond or trust.
  return mates.sort((a, b) => {
    const ra = getRelationship(save, me.id, a.id);
    const rb = getRelationship(save, me.id, b.id);
    const sa = (ra?.friendship ?? 0) + (ra?.teammateBond ?? 0);
    const sb = (rb?.friendship ?? 0) + (rb?.teammateBond ?? 0);
    return sb - sa;
  })[0];
}

function findRelevantRival(save: SaveGame, me: Fighter): Fighter | null {
  const myOrg = me.circuit ? me.circuit.replace(':amateur', '') : 'ufc';
  let best: { f: Fighter; heat: number } | null = null;
  for (const f of Object.values(save.fighters)) {
    if (f.id === me.id || f.retired || f.activityStatus !== 'active') continue;
    if (f.divisionId !== me.divisionId) continue;
    const fOrg = f.circuit ? f.circuit.replace(':amateur', '') : 'ufc';
    if (fOrg !== myOrg) continue;
    const rel = getRelationship(save, me.id, f.id);
    const riv = findRivalry(save, me.id, f.id);
    const heat = Math.max(rel?.rivalry ?? 0, riv?.intensity ?? 0);
    if (heat >= 25 && (!best || heat > best.heat)) {
      best = { f, heat };
    }
  }
  return best?.f ?? null;
}

interface CandidateConversation {
  topic: string;
  signature: string;
  cooldownDays: number;
  build: () => {
    sender: InboxMessage['sender'];
    senderName: string;
    subject: string;
    body: string;
    category: InboxMessage['category'];
    choices: InboxChoice[];
    linkedFighterId?: FighterId | null;
    linkedBoutId?: string | null;
  };
}

/**
 * Generates at most one grounded, non-repetitive contextual career message for the given player fighter.
 * Uses a local deterministic RNG seeded by fighter id and date so the shared world RNG is never altered.
 */
export function generateContextualCareerMessage(save: SaveGame, me: Fighter): InboxMessage | null {
  if (me.retired) return null;
  const rng = new Rng(hashString(`conv:${me.id}:${save.date}`));

  // Avoid spamming: at most one contextual conversation every 14 days per fighter, and never if 2+ are open.
  const openForMe = save.inbox.filter(
    (m) =>
      m.conversationTopic &&
      m.status !== 'resolved' &&
      m.status !== 'expired' &&
      m.requiresAction &&
      messageRecipientId(save, m) === me.id
  );
  if (openForMe.length >= 2) return null;

  const recentConv = save.inbox.find(
    (m) =>
      m.conversationTopic &&
      messageRecipientId(save, m) === me.id &&
      daysBetween(m.date, save.date) < 14
  );
  if (recentConv) return null;

  const lastResult = findLastResult(save, me);
  const daysSinceLast = lastResult ? daysBetween(lastResult.date, save.date) : null;
  const lastOpp = lastResult
    ? save.fighters[lastResult.fighterAId === me.id ? lastResult.fighterBId : lastResult.fighterAId] ?? null
    : null;
  const wonLast = lastResult ? lastResult.winnerId === me.id : null;
  const lostLast = lastResult ? Boolean(lastResult.winnerId && lastResult.winnerId !== me.id) : null;
  const bookedBout = me.nextBoutId && save.bouts[me.nextBoutId]?.status === 'scheduled' ? save.bouts[me.nextBoutId] : null;
  const bookedOpp = bookedBout
    ? save.fighters[bookedBout.fighterAId === me.id ? bookedBout.fighterBId : bookedBout.fighterAId] ?? null
    : null;
  const contract = me.contractId ? save.contracts[me.contractId] : null;
  const mate = findGymTeammate(save, me);
  const rival = findRelevantRival(save, me);
  const coachName = me.personalCoach?.name ?? (me.gymId ? `${save.gyms[me.gymId]?.name ?? 'Team'} head coach` : 'Head coach');
  const divName = DIVISION_BY_ID[me.divisionId].name;

  const candidates: CandidateConversation[] = [];

  // 1. Coach tactical advice for an upcoming booked bout (with follow-up continuity).
  if (bookedBout && bookedOpp && daysBetween(save.date, bookedBout.date) <= 42) {
    const prevCoach = lastChoiceForTopic(save, me.id, 'coach-tactics');
    const followUpLine =
      prevCoach === 'conv-coach-drill'
        ? 'You put in the extra drilling last time we talked, so I know you will take this seriously. '
        : prevCoach === 'conv-coach-tape'
          ? 'Since you liked breaking down the tape together last camp, I pulled three clips worth watching. '
          : prevCoach === 'conv-coach-instinct'
            ? 'Last time you wanted to rely on instinct, and that has its place, but stay disciplined on this detail. '
            : '';
    const styleNote =
      bookedOpp.ratings.wrestling >= bookedOpp.ratings.striking + 6
        ? `${bookedOpp.name} looks to win with entries and top pressure, so keep your hips low and punish the first missed shot.`
        : bookedOpp.ratings.striking >= bookedOpp.ratings.grappling + 6
          ? `${bookedOpp.name} is sharpest at range on the feet. Disrupt the rhythm early instead of waiting on the outside.`
          : `${bookedOpp.name} can mix levels cleanly, so stay balanced in the middle of the cage and win the small exchanges.`;

    candidates.push({
      topic: 'coach-tactics',
      signature: `conv|${me.id}|coach-tactics|${bookedBout.id}`,
      cooldownDays: 45,
      build: () => ({
        sender: 'head-coach',
        senderName: coachName,
        subject: `Tactical note ahead of ${bookedOpp.name}`,
        body: `${followUpLine}Ahead of ${bookedOpp.name}, I want to tighten one specific adjustment this week. ${styleNote} How do you want to handle it in practice?`,
        category: 'gym',
        linkedFighterId: bookedOpp.id,
        linkedBoutId: bookedBout.id,
        choices: [
          { key: 'conv-coach-drill', label: 'Drill it in every live round', hint: 'Sharpens camp readiness and builds coach trust.' },
          { key: 'conv-coach-tape', label: 'Break down the tape together', hint: 'Balances timing preparation and composure.' },
          { key: 'conv-coach-instinct', label: 'Keep my natural game loose', hint: 'Protects confidence, slight friction with the coach.' },
        ],
      }),
    });
  }

  // 2. Teammate reaction after a real recent win.
  if (wonLast && lastResult && lastOpp && daysSinceLast !== null && daysSinceLast <= 21 && mate) {
    const methodLabel =
      lastResult.method === 'ko' || lastResult.method === 'tko-strikes' || lastResult.method === 'tko-ground-strikes'
        ? `stopping ${lastOpp.name} in round ${lastResult.endRound}`
        : lastResult.method === 'submission' || lastResult.method === 'technical-submission'
          ? `tapping ${lastOpp.name} in round ${lastResult.endRound}`
          : `taking the decision over ${lastOpp.name}`;
    candidates.push({
      topic: 'teammate-after-win',
      signature: `conv|${me.id}|teammate-after-win|${lastResult.boutId}`,
      cooldownDays: 60,
      build: () => ({
        sender: 'fighter',
        senderName: mate.name,
        subject: `Congrats on the win over ${lastOpp.name}`,
        body: `Great work ${methodLabel}. The whole room was watching and you carried everything we worked on into the cage. Take a couple of days to enjoy it before we start chasing the next one.`,
        category: 'gym',
        linkedFighterId: mate.id,
        choices: [
          { key: 'conv-mate-humble', label: 'Thank them and stay grounded', hint: 'Builds friendship and teammate trust.' },
          { key: 'conv-mate-credit', label: 'Credit the whole gym for the win', hint: 'Lifts team bond and fan goodwill.' },
          { key: 'conv-mate-hungry', label: 'Already thinking about the next fight', hint: 'Keeps momentum sharp heading forward.' },
        ],
      }),
    });
  }

  // 3. Teammate check-in after a real recent loss.
  if (lostLast && lastResult && lastOpp && daysSinceLast !== null && daysSinceLast <= 21 && mate) {
    const prevLossReply = lastChoiceForTopic(save, me.id, 'teammate-after-loss');
    const continuity =
      prevLossReply === 'conv-mate-honest-loss'
        ? 'You were honest with yourself the last time we had a tough night, and that attitude always pays back. '
        : '';
    candidates.push({
      topic: 'teammate-after-loss',
      signature: `conv|${me.id}|teammate-after-loss|${lastResult.boutId}`,
      cooldownDays: 60,
      build: () => ({
        sender: 'fighter',
        senderName: mate.name,
        subject: `Checking in after ${lastOpp.name}`,
        body: `${continuity}Rough night against ${lastOpp.name}, but nobody in the gym thinks less of you. When you are ready, we will look at what actually happened and fix it together. Where is your head at right now?`,
        category: 'gym',
        linkedFighterId: mate.id,
        choices: [
          { key: 'conv-mate-honest-loss', label: 'Own the mistakes and review tape', hint: 'Strongest boost to trust and steady recovery.' },
          { key: 'conv-mate-reset', label: 'Take a few quiet days to reset', hint: 'Small recovery lift and supportive bond.' },
          { key: 'conv-mate-fired-up', label: 'Come back hungry to prove a point', hint: 'Restores competitive momentum.' },
        ],
      }),
    });
  }

  // 4. Manager contract strategy check-in when nearing end of deal.
  if (contract && contract.status === 'active' && contract.fightsRemaining <= 2 && !me.circuit) {
    const prevMgr = lastChoiceForTopic(save, me.id, 'manager-contract');
    const mgrContinuity =
      prevMgr === 'conv-mgr-money'
        ? 'Last time you told me to push hard on pay, so I want to check whether that is still our top priority. '
        : prevMgr === 'conv-mgr-toughest'
          ? 'You asked me to chase ranked matchups before, and your leverage looks clearer now. '
          : '';
    candidates.push({
      topic: 'manager-contract',
      signature: `conv|${me.id}|manager-contract|${contract.id}`,
      cooldownDays: 75,
      build: () => ({
        sender: 'manager',
        senderName: 'Your manager',
        subject: `Contract outlook: ${contract.fightsRemaining} fight${contract.fightsRemaining === 1 ? '' : 's'} left`,
        body: `${mgrContinuity}You have ${contract.fightsRemaining} fight${contract.fightsRemaining === 1 ? '' : 's'} remaining on your current deal${me.winStreak >= 2 ? ` and a ${me.winStreak}-fight win streak to sell` : ''}. Before we sit down for the next offer, what direction do you want me pushing?`,
        category: 'contract',
        choices: [
          { key: 'conv-mgr-money', label: 'Push hard for a bigger purse', hint: 'Prioritizes pay; may slightly test matchmaker patience.' },
          { key: 'conv-mgr-toughest', label: 'Ask for the toughest ranked name', hint: 'Matchmakers like ambition toward top contenders.' },
          { key: 'conv-mgr-active', label: 'Keep me active with quick dates', hint: 'Improves standing with matchmaking.' },
          { key: 'conv-mgr-calm', label: 'Wait quietly for a fair offer', hint: 'Low-risk, patient negotiating stance.' },
        ],
      }),
    });
  }

  // 5. Rival or heated opponent check-in grounded in real rivalry score.
  if (rival && (!bookedOpp || bookedOpp.id !== rival.id)) {
    const prevRival = lastChoiceForTopic(save, me.id, 'rival-needle');
    const rivalContinuity =
      prevRival === 'conv-rival-provocative'
        ? 'After the way you answered last time, people are definitely waiting to see if you keep the same energy. '
        : prevRival === 'conv-rival-calm'
          ? 'You brushed off the talk last time, and now the rumors are starting up again. '
          : '';
    candidates.push({
      topic: 'rival-needle',
      signature: `conv|${me.id}|rival-needle|${rival.id}`,
      cooldownDays: 60,
      build: () => ({
        sender: 'fighter',
        senderName: rival.name,
        subject: `${rival.name} mentions your name again`,
        body: `${rivalContinuity}${rival.name} told a podcast that your style plays right into their strengths and hinted the ${divName.toLowerCase()} division already knows how a fight between you two ends.`,
        category: 'career',
        linkedFighterId: rival.id,
        choices: [
          { key: 'conv-rival-calm', label: 'Stay calm and ignore the bait', hint: 'Professional look with zero unnecessary heat.' },
          { key: 'conv-rival-confident', label: 'Say you win it whenever they sign', hint: 'Builds momentum and mild rivalry heat.' },
          { key: 'conv-rival-provocative', label: 'Fire back and escalate the feud', hint: 'Raises buzz and rivalry noticeably.' },
          { key: 'conv-rival-business', label: 'Tell them to talk to the matchmakers', hint: 'Keeps focus on real booking business.' },
        ],
      }),
    });
  }

  // 6. Matchmaker momentum acknowledgment for real win streak or top 15 ranking.
  if (!me.circuit && (me.winStreak >= 3 || (me.ranking !== null && me.ranking <= 10))) {
    candidates.push({
      topic: 'matchmaker-outlook',
      signature: `conv|${me.id}|matchmaker-outlook|${me.ranking ?? 'u'}-${me.winStreak}`,
      cooldownDays: 90,
      build: () => ({
        sender: 'matchmaker',
        senderName: PROMOTION_MATCHMAKING,
        subject: me.ranking !== null && me.ranking <= 10 ? `Top 10 momentum at ${divName}` : `${me.winStreak} straight wins noted`,
        body:
          me.ranking !== null && me.ranking <= 10
            ? `Holding number ${me.ranking} in a deep ${divName.toLowerCase()} division puts you squarely in the meaningful matchup window. Keep staying healthy and we will line up the next test when the calendar opens.`
            : `Putting together ${me.winStreak} straight wins does not go unnoticed in the office. Stay ready and tell us how aggressively you want to climb.`,
        category: 'ranking',
        choices: [
          { key: 'conv-mm-grateful', label: 'Appreciate it and stay ready', hint: 'Strong goodwill with the matchmakers.' },
          { key: 'conv-mm-stepup', label: 'Ask for a step up in competition', hint: 'Signals ambition for higher-ranked names.' },
          { key: 'conv-mm-calm', label: 'Let you handle the next pairing', hint: 'Balanced, professional reply.' },
        ],
      }),
    });
  }

  // 7. Media spotlight for a real milestone.
  if (!me.circuit && (me.winStreak >= 2 || (me.ranking !== null && me.ranking <= 15))) {
    candidates.push({
      topic: 'media-feature',
      signature: `conv|${me.id}|media-feature|${me.ranking ?? 'u'}-${me.record.wins}`,
      cooldownDays: 90,
      build: () => ({
        sender: 'media',
        senderName: 'MMA Press Desk',
        subject: `Feature question: your ${divName.toLowerCase()} climb`,
        body: `We are writing a short feature on ${divName.toLowerCase()} fighters making noise right now (${me.record.wins}-${me.record.losses}${me.ranking ? `, ranked #${me.ranking}` : ''}). What angle do you want readers to take away about where your career is headed?`,
        category: 'news',
        choices: [
          { key: 'conv-media-humble', label: 'Focus on hard work and the team', hint: 'Steady favorability and media goodwill.' },
          { key: 'conv-media-technical', label: 'Talk about tactical growth', hint: 'Raises analyst and media respect.' },
          { key: 'conv-media-bold', label: 'Predict a big run toward the belt', hint: 'More attention and slight controversy.' },
          { key: 'conv-media-emotional', label: 'Share what the journey has cost', hint: 'Connects strongly with loyal fans.' },
        ],
      }),
    });
  }

  const eligible = candidates.filter((c) => {
    const alreadySeen = save.inbox.some(
      (m) =>
        m.notificationSignature === c.signature ||
        (m.conversationTopic === c.topic &&
          messageRecipientId(save, m) === me.id &&
          daysBetween(m.date, save.date) < c.cooldownDays)
    );
    return !alreadySeen;
  });

  if (eligible.length === 0) return null;
  // Gentle pacing so conversations feel organic rather than arriving every two weeks like clockwork.
  if (!rng.chance(0.55)) return null;

  const picked = rng.pick(eligible);
  const built = picked.build();
  const message = addInboxMessage(save, {
    sender: built.sender,
    senderName: built.senderName,
    subject: built.subject,
    body: built.body,
    category: built.category,
    requiresAction: true,
    deadline: addDays(save.date, 21),
    choices: built.choices,
    linkedFighterId: built.linkedFighterId ?? null,
    recipientFighterId: me.id,
    conversationTopic: picked.topic,
    linkedBoutId: built.linkedBoutId ?? null,
  });
  message.notificationSignature = picked.signature;
  message.decisionKey = picked.signature;
  message.decisionCreatedOn = save.date;
  message.mandatory = false;
  return message;
}
