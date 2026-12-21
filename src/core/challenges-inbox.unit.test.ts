import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { SAVE_SCHEMA_VERSION, type SaveGame } from './types/save';
import { addDays, daysBetween, type FighterId } from './types/common';
import { emptyStatLine, type Bout, type FightResult } from './types/fight';
import { migrateSave } from './save/migrate';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter, getPlayerFighterIds, switchActivePlayerFighter } from './world/player-roster';
import { selectRealisticCalloutTarget } from './world/postfight-interview';
import { assessCallout, makeCallout, openCallouts } from './world/relationships';
import { evaluateInterest } from './world/matchup-interest';
import { createFightOffer } from './world/offers';
import { createContractOffer } from './world/economy';
import { addInboxMessage, messageRecipientId } from './world/inbox';
import { applyConversationReply, generateContextualCareerMessage } from './world/inbox-conversations';
import { generateSocialItems } from './world/social';
import { advance } from './world/tick';
import { createDefaultFighterDraft, toCreateFighterInput } from '../ui/CreateFighterForm';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeDualSave(seed = 4242) {
  const d1 = createDefaultFighterDraft({
    presetKey: 'balanced-prospect',
    firstName: 'Kai',
    lastName: 'Lindqvist',
    nickname: '"North"',
    country: 'Finland',
    hometown: 'Turku',
    age: 24,
    divisionId: 'lightweight',
    careerStart: 'main',
  });
  const d2 = createDefaultFighterDraft({
    presetKey: 'balanced-prospect',
    firstName: 'Tomas',
    lastName: 'Niemi',
    nickname: '"Granite"',
    country: 'Finland',
    hometown: 'Tampere',
    age: 25,
    divisionId: 'welterweight',
    careerStart: 'main',
  });
  const f1Built = buildCreatedFighter(toCreateFighterInput(d1, null), seed, snapshot.meta.snapshotDate);
  const { save } = createNewGame(snapshot, {
    saveName: 'Dual Test',
    mode: 'fighter',
    seed,
    createdFighter: f1Built,
  });
  const f2Built = buildCreatedFighter(toCreateFighterInput(d2, null), seed + 77, snapshot.meta.snapshotDate);
  const added = addSecondPlayerFighter(save, f2Built);
  expect(added.ok).toBe(true);
  const [f1Id, f2Id] = getPlayerFighterIds(save);
  expect(f1Id).toBeTruthy();
  expect(f2Id).toBeTruthy();
  return { save, f1Id, f2Id };
}

function makeUpcomingEvent(save: SaveGame, daysAhead = 45) {
  const date = addDays(save.date, daysAhead);
  const id = `ev-test-${date}-${Object.keys(save.events).length}`;
  save.events[id] = {
    id,
    name: `UFC Fight Night ${id}`,
    date,
    city: 'Helsinki',
    country: 'Finland',
    countryCode: 'FI',
    venue: 'Test Arena',
    tier: 'fight-night',
    status: 'announced',
    boutIds: [],
    attendance: null,
    drawScore: 0,
    fightOfTheNightBoutId: null,
    performanceBonusFighterIds: [],
    bonusAmount: 0,
    plannedBouts: 10,
    plannedMain: 5,
    plannedPrelim: 3,
    plannedEarly: 2,
    announcedBoutIds: [],
    weighInBoutIds: [],
    contestedBoutIds: [],
    canceledBoutIds: [],
  };
  return save.events[id];
}

function findAvailableOpponent(save: SaveGame, divisionId: string, exclude: Set<FighterId>) {
  return Object.values(save.fighters).find(
    (f) =>
      !exclude.has(f.id) &&
      f.divisionId === divisionId &&
      !f.retired &&
      f.activityStatus === 'active' &&
      !f.circuit &&
      !f.nextBoutId
  )!;
}

describe('Realistic challenges, independent player careers, and improved inbox', () => {
  it('1. unranked newcomer cannot casually challenge the division champion', () => {
    const { save, f1Id } = makeDualSave(1001);
    const me = save.fighters[f1Id];
    me.ranking = null;
    me.isChampion = false;
    me.winStreak = 1;
    me.record = { wins: 1, losses: 0, draws: 0, noContests: 0 };

    const champId = save.rankings[me.divisionId].championId;
    expect(champId).toBeTruthy();
    const targetId = selectRealisticCalloutTarget(save, me, null);
    expect(targetId).not.toBe(champId);
    if (targetId) {
      const target = save.fighters[targetId];
      expect(target.ranking === null || target.ranking > 5).toBe(true);
    }

    const assessment = assessCallout(save, me.id, champId!, null);
    expect(assessment.acceptanceChance).toBeLessThan(0.25);
    expect(assessment.promotionInterest).toBeLessThan(0.45);
  });

  it('2. challenges prioritize same organization and block cross-org matchup interest', () => {
    const { save, f1Id } = makeDualSave(1002);
    const me = save.fighters[f1Id];
    me.circuit = 'regional-eu';
    me.ranking = null;
    me.isChampion = false;

    const ufcChampId = save.rankings[me.divisionId].championId!;
    const regionalMate = findAvailableOpponent(save, me.divisionId, new Set([me.id, ufcChampId]));
    regionalMate.circuit = 'regional-eu';
    regionalMate.ranking = null;
    regionalMate.isChampion = false;

    const targetId = selectRealisticCalloutTarget(save, me, null);
    expect(targetId).toBeTruthy();
    expect(save.fighters[targetId!].circuit).toBe('regional-eu');

    const crossOrg = assessCallout(save, me.id, ufcChampId, null);
    expect(crossOrg.warnings.some((w) => /organization/i.test(w))).toBe(true);

    const interest = evaluateInterest(save, {
      id: 'int-cross-org',
      callerId: me.id,
      targetId: ufcChampId,
      divisionId: me.divisionId,
      source: 'callout',
      createdOn: save.date,
      expiresOn: addDays(save.date, 60),
      requestedConditions: 'Cross-org test',
      opponentResponse: 'accepted',
      fanResponse: null,
      promotionResponse: null,
      interestScore: 80,
      priority: 80,
      rivalryEffect: 0,
      eligibility: 'eligible',
      blockers: [],
      linkedOfferId: null,
      linkedBoutId: null,
      resolution: null,
      lastReportedState: null,
    });
    expect(interest.blockers).toContain('different-organizations');
    expect(interest.eligibility).toBe('blocked');
  });

  it('3. ranking and recent form guide eligible targets (ranked #12 vs top 5)', () => {
    const { save, f1Id } = makeDualSave(1003);
    const me = save.fighters[f1Id];
    const table = save.rankings[me.divisionId];
    const champId = table.championId!;

    // Ranked #12 on a modest 2-fight streak should stay near their band, not target champion.
    me.ranking = 12;
    me.winStreak = 2;
    const midTargetId = selectRealisticCalloutTarget(save, me, null);
    expect(midTargetId).toBeTruthy();
    expect(midTargetId).not.toBe(champId);

    // Top 3 contender on a 4-fight streak can legitimately target elite / champion.
    me.ranking = 2;
    me.winStreak = 4;
    const topTargetId = selectRealisticCalloutTarget(save, me, null);
    expect(topTargetId).toBeTruthy();
    const topTarget = save.fighters[topTargetId!];
    expect(topTarget.isChampion || (topTarget.ranking !== null && topTarget.ranking <= 6)).toBe(true);
  });

  it('4. injured, booked, retired, and inactive opponents are excluded from challenges', () => {
    const { save, f1Id } = makeDualSave(1004);
    const me = save.fighters[f1Id];
    me.ranking = null;
    me.isChampion = false;

    const divFighters = Object.values(save.fighters).filter(
      (f) => f.id !== me.id && f.divisionId === me.divisionId && !f.circuit && f.id !== save.rankings[me.divisionId].championId
    );
    const [eligible, injured, booked, retired, inactive] = divFighters;
    for (const f of divFighters) {
      f.retired = true;
      f.activityStatus = 'retired';
    }
    const champ = save.fighters[save.rankings[me.divisionId].championId!];
    if (champ) {
      champ.retired = true;
      champ.activityStatus = 'retired';
    }
    eligible.retired = false;
    eligible.activityStatus = 'active';
    eligible.ranking = null;
    eligible.isChampion = false;
    eligible.nextBoutId = null;
    eligible.injuries = [];
    eligible.medicalSuspension = null;

    injured.retired = false;
    injured.activityStatus = 'active';
    injured.ranking = null;
    injured.injuries = [
      {
        id: 'inj-test',
        type: 'torn ACL',
        area: 'knee',
        severity: 4,
        startedAt: save.date,
        expectedReturn: addDays(save.date, 180),
        actualReturn: null,
        cause: 'training',
        trainingCapacity: 0.2,
        blocksCompetition: true,
        recurrenceChance: 0.3,
        treatment: 'surgery',
        note: 'Test injury',
      },
    ];

    booked.retired = false;
    booked.activityStatus = 'active';
    booked.ranking = null;
    booked.nextBoutId = 'bout-fake-live';

    retired.retired = true;
    retired.activityStatus = 'retired';

    inactive.retired = false;
    inactive.activityStatus = 'inactive';

    expect(selectRealisticCalloutTarget(save, me, null)).toBe(eligible.id);
    expect(makeCallout(save, me.id, retired.id, 'respectful', new Rng(11))).toBeNull();
  });

  it('5. challenges never auto-create fights and prevent duplicate open callouts', () => {
    const { save, f1Id } = makeDualSave(1005);
    const me = save.fighters[f1Id];
    const target = findAvailableOpponent(save, me.divisionId, new Set([me.id]));
    const boutsBefore = Object.keys(save.bouts).length;

    const first = makeCallout(save, me.id, target.id, 'confident', new Rng(22));
    expect(first).toBeTruthy();
    expect(Object.keys(save.bouts).length).toBe(boutsBefore);
    expect(me.nextBoutId).toBeNull();
    expect(target.nextBoutId).toBeNull();

    // Duplicate open callout to the same fighter is blocked.
    const dup = makeCallout(save, me.id, target.id, 'aggressive', new Rng(23));
    expect(dup).toBeNull();
    expect(openCallouts(save).filter((c) => c.fromId === me.id && c.toId === target.id)).toHaveLength(1);
  });

  it('6. Fighter 2 receives a contract offer while Fighter 1 is active (no silent auto-renew or release)', () => {
    const { save, f1Id, f2Id } = makeDualSave(1006);
    expect(switchActivePlayerFighter(save, f1Id).ok).toBe(true);
    expect(save.player.fighterId).toBe(f1Id);
    const f2 = save.fighters[f2Id];
    f2.winStreak = 2;
    f2.lossStreak = 0;
    const oldContract = save.contracts[f2.contractId!]!;
    oldContract.status = 'expired';
    oldContract.fightsRemaining = 0;

    advance(save, { mode: 'week', stopOnDecision: false });

    const f2Offers = Object.values(save.contractOffers).filter((o) => o.fighterId === f2Id);
    expect(f2Offers.length).toBeGreaterThanOrEqual(1);
    expect(f2Offers[0].status).toBe('open');
    expect(f2.contractId).toBe(oldContract.id);
    expect(f2.activityStatus).toBe('active');

    const msg = save.inbox.find((m) => m.linkedOfferId === f2Offers[0].id);
    expect(msg).toBeTruthy();
    expect(messageRecipientId(save, msg!)).toBe(f2Id);
  });

  it('7. Fighter 2 fight offers are never auto-accepted or silently booked while Fighter 1 is active', () => {
    const { save, f1Id, f2Id } = makeDualSave(1007);
    expect(switchActivePlayerFighter(save, f1Id).ok).toBe(true);
    expect(save.player.fighterId).toBe(f1Id);
    const f2 = save.fighters[f2Id];
    const opp = findAvailableOpponent(save, f2.divisionId, new Set([f1Id, f2Id]));
    const ev = makeUpcomingEvent(save, 50);
    const offer = createFightOffer(save, f2, opp, ev, new Rng(33), {
      isMainEvent: false,
      isTitleFight: false,
      isInterimTitleFight: false,
      scheduledRounds: 3,
      reason: 'Ranked matchup',
      isReplacementSlot: false,
    });
    expect(offer).toBeTruthy();

    advance(save, { mode: 'week', stopOnDecision: false });
    expect(save.fightOffers[offer!.id].status).toBe('open');
    expect(f2.nextBoutId).toBeNull();
    expect(f2.activityStatus).toBe('active');
  });

  it('8. reverse direction works: Fighter 1 receives contract offer without auto-renew while Fighter 2 is active', () => {
    const { save, f1Id, f2Id } = makeDualSave(1008);
    expect(switchActivePlayerFighter(save, f2Id).ok).toBe(true);
    expect(save.player.fighterId).toBe(f2Id);

    const f1 = save.fighters[f1Id];
    f1.winStreak = 2;
    f1.lossStreak = 0;
    const oldContract = save.contracts[f1.contractId!]!;
    oldContract.status = 'expired';
    oldContract.fightsRemaining = 0;

    advance(save, { mode: 'week', stopOnDecision: false });

    const f1Offers = Object.values(save.contractOffers).filter((o) => o.fighterId === f1Id);
    expect(f1Offers.length).toBeGreaterThanOrEqual(1);
    expect(f1Offers[0].status).toBe('open');
    expect(f1.contractId).toBe(oldContract.id);
    const msg = save.inbox.find((m) => m.linkedOfferId === f1Offers[0].id);
    expect(msg).toBeTruthy();
    expect(messageRecipientId(save, msg!)).toBe(f1Id);
  });

  it('9. both fighters hold independent pending fight and contract offers simultaneously', () => {
    const { save, f1Id, f2Id } = makeDualSave(1009);
    const f1 = save.fighters[f1Id];
    const f2 = save.fighters[f2Id];
    const opp1 = findAvailableOpponent(save, f1.divisionId, new Set([f1Id, f2Id]));
    const opp2 = findAvailableOpponent(save, f2.divisionId, new Set([f1Id, f2Id, opp1.id]));
    const ev = makeUpcomingEvent(save, 55);

    const fo1 = createFightOffer(save, f1, opp1, ev, new Rng(41), {
      isMainEvent: false,
      isTitleFight: false,
      isInterimTitleFight: false,
      scheduledRounds: 3,
      reason: 'Bout 1',
      isReplacementSlot: false,
    })!;
    const fo2 = createFightOffer(save, f2, opp2, ev, new Rng(42), {
      isMainEvent: false,
      isTitleFight: false,
      isInterimTitleFight: false,
      scheduledRounds: 3,
      reason: 'Bout 2',
      isReplacementSlot: false,
    })!;
    const co1 = createContractOffer(f1, save, new Rng(43));
    const co2 = createContractOffer(f2, save, new Rng(44));
    save.contractOffers[co1.id] = co1;
    save.contractOffers[co2.id] = co2;

    expect(fo1.fighterId).toBe(f1Id);
    expect(fo2.fighterId).toBe(f2Id);
    expect(co1.fighterId).toBe(f1Id);
    expect(co2.fighterId).toBe(f2Id);
    expect(save.fightOffers[fo1.id].status).toBe('open');
    expect(save.fightOffers[fo2.id].status).toBe('open');
    expect(save.contractOffers[co1.id].status).toBe('open');
    expect(save.contractOffers[co2.id].status).toBe('open');
  });

  it('10. messageRecipientId routes offers, contracts, social items, callouts, and conversations to the exact player fighter', () => {
    const { save, f1Id, f2Id } = makeDualSave(1010);
    const f1 = save.fighters[f1Id];
    const f2 = save.fighters[f2Id];
    const opp = findAvailableOpponent(save, f2.divisionId, new Set([f1Id, f2Id]));
    const ev = makeUpcomingEvent(save, 40);

    const fo2 = createFightOffer(save, f2, opp, ev, new Rng(51), {
      isMainEvent: false,
      isTitleFight: false,
      isInterimTitleFight: false,
      scheduledRounds: 3,
      reason: 'Routing check',
      isReplacementSlot: false,
    })!;
    const offerMsg = save.inbox.find((m) => m.linkedOfferId === fo2.id)!;
    // Even though linkedFighterId is the opponent, recipient resolves to Fighter 2.
    expect(offerMsg.linkedFighterId).toBe(opp.id);
    expect(messageRecipientId(save, offerMsg)).toBe(f2Id);

    const callout = makeCallout(save, f2Id, opp.id, 'confident', new Rng(52))!;
    const calloutMsg = addInboxMessage(save, {
      sender: 'media',
      senderName: opp.name,
      subject: 'Callout answer',
      body: 'Response',
      category: 'career',
      requiresAction: false,
      choices: [],
      linkedFighterId: opp.id,
    });
    calloutMsg.linkedCalloutId = callout.id;
    expect(messageRecipientId(save, calloutMsg)).toBe(f2Id);

    const socialItems = generateSocialItems(save, f2, new Rng(53));
    if (socialItems.length > 0) {
      const socialMsg = addInboxMessage(save, {
        sender: 'media',
        senderName: socialItems[0].sourceName,
        subject: socialItems[0].headline,
        body: socialItems[0].body,
        category: 'news',
        requiresAction: true,
        choices: [],
        linkedFighterId: socialItems[0].sourceFighterId,
      });
      socialMsg.linkedSocialId = socialItems[0].id;
      expect(messageRecipientId(save, socialMsg)).toBe(f2Id);
    }

    expect(f1.id).not.toBe(f2.id);
  });

  it('11. legacy inbox messages without recipientFighterId still resolve safely', () => {
    const { save, f1Id, f2Id } = makeDualSave(1011);
    expect(switchActivePlayerFighter(save, f1Id).ok).toBe(true);
    const legacy = addInboxMessage(save, {
      sender: 'system',
      senderName: 'Old News',
      subject: 'Legacy update',
      body: 'Before recipientFighterId existed.',
      category: 'news',
      requiresAction: false,
      choices: [],
    });
    delete legacy.recipientFighterId;
    expect(messageRecipientId(save, legacy)).toBe(f1Id);

    switchActivePlayerFighter(save, f2Id);
    expect(messageRecipientId(save, legacy)).toBe(f2Id);
  });

  it('12. contextual conversation replies directly address real upcoming bout or recent fight state', () => {
    const { save, f1Id } = makeDualSave(1012);
    const me = save.fighters[f1Id];
    const opp = findAvailableOpponent(save, me.divisionId, new Set([f1Id]));
    const ev = makeUpcomingEvent(save, 18);
    const boutId = `bout-conv-${me.id}`;
    const bout: Bout = {
      id: boutId,
      eventId: ev.id,
      date: ev.date,
      divisionId: me.divisionId,
      contractedWeightLb: 155,
      fighterAId: me.id,
      fighterBId: opp.id,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      isMainEvent: false,
      isCoMain: false,
      cardSegment: 'prelim',
      boutOrder: 3,
      isCatchweight: false,
      status: 'scheduled',
      resultId: null,
      bookedOn: save.date,
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 20000, win: 20000 },
      purseB: { show: 20000, win: 20000 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'Test matchup',
    };
    save.bouts[boutId] = bout;
    me.nextBoutId = boutId;
    opp.nextBoutId = boutId;
    me.winStreak = 3;
    me.ranking = 9;

    // Try a few dates deterministically to trigger a real grounded conversation.
    let generated = null;
    for (let i = 0; i < 10 && !generated; i++) {
      save.date = addDays(save.date, 1);
      generated = generateContextualCareerMessage(save, me);
    }
    expect(generated).toBeTruthy();
    expect(generated!.recipientFighterId).toBe(me.id);
    expect(generated!.choices.length).toBeGreaterThanOrEqual(3);
    expect(generated!.choices.length).toBeLessThanOrEqual(4);
    expect(generated!.conversationTopic).toBeTruthy();
  });

  it('13. different conversation reply styles produce distinct wording and proportionate consequences', () => {
    const { save: saveA, f1Id: f1A } = makeDualSave(1013);
    const { save: saveB, f1Id: f1B } = makeDualSave(1013);
    const meA = saveA.fighters[f1A];
    const meB = saveB.fighters[f1B];
    const oppA = findAvailableOpponent(saveA, meA.divisionId, new Set([f1A]));
    const oppB = findAvailableOpponent(saveB, meB.divisionId, new Set([f1B]));

    const buildMsg = (s: SaveGame, meId: FighterId, oppId: FighterId) =>
      addInboxMessage(s, {
        sender: 'fighter',
        senderName: s.fighters[oppId].name,
        subject: 'Pre-fight jab',
        body: 'Testing reply styles.',
        category: 'career',
        requiresAction: true,
        choices: [
          { key: 'conv-rival-calm', label: 'Keep it calm' },
          { key: 'conv-rival-provocative', label: 'Fire back' },
        ],
        linkedFighterId: oppId,
        recipientFighterId: meId,
        conversationTopic: 'rival-needle',
      });

    const msgA = buildMsg(saveA, f1A, oppA.id);
    const msgB = buildMsg(saveB, f1B, oppB.id);
    const textCalm = applyConversationReply(saveA, msgA, 'conv-rival-calm');
    const textProv = applyConversationReply(saveB, msgB, 'conv-rival-provocative');

    expect(textCalm).toBeTruthy();
    expect(textProv).toBeTruthy();
    expect(textCalm).not.toBe(textProv);
    expect(meA.fame?.controversy ?? 0).toBeLessThan(meB.fame?.controversy ?? 0);
  });

  it('14. follow-up contextual conversations reflect the prior resolved reply on the same topic', () => {
    const { save, f1Id } = makeDualSave(1014);
    const me = save.fighters[f1Id];
    const opp = findAvailableOpponent(save, me.divisionId, new Set([f1Id]));
    const ev = makeUpcomingEvent(save, 20);
    const boutId = `bout-followup-${me.id}`;
    save.bouts[boutId] = {
      id: boutId,
      eventId: ev.id,
      date: ev.date,
      divisionId: me.divisionId,
      contractedWeightLb: 155,
      fighterAId: me.id,
      fighterBId: opp.id,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      isMainEvent: false,
      isCoMain: false,
      cardSegment: 'prelim',
      boutOrder: 2,
      isCatchweight: false,
      status: 'scheduled',
      resultId: null,
      bookedOn: save.date,
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 20000, win: 20000 },
      purseB: { show: 20000, win: 20000 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'Follow-up test',
    };
    me.nextBoutId = boutId;

    // Seed an older resolved coach-tactics message with 'conv-coach-drill'.
    const prior = addInboxMessage(save, {
      sender: 'head-coach',
      senderName: 'Coach',
      subject: 'Prior camp note',
      body: 'Old advice.',
      category: 'gym',
      requiresAction: true,
      choices: [{ key: 'conv-coach-drill', label: 'Drill it' }],
      recipientFighterId: me.id,
      conversationTopic: 'coach-tactics',
    });
    prior.date = addDays(save.date, -45);
    prior.status = 'resolved';
    prior.selectedChoiceKey = 'conv-coach-drill';

    let nextCoach = null;
    for (let i = 0; i < 12 && !nextCoach; i++) {
      save.date = addDays(save.date, 1);
      // Clear non-coach messages so we quickly reach coach-tactics.
      save.inbox = save.inbox.filter((m) => m.id === prior.id);
      const m = generateContextualCareerMessage(save, me);
      if (m?.conversationTopic === 'coach-tactics') nextCoach = m;
    }
    expect(nextCoach).toBeTruthy();
    expect(nextCoach!.body).toContain('extra drilling last time');
    expect(daysBetween(prior.date, nextCoach!.date)).toBeGreaterThanOrEqual(45);
  });

  it('15. old v25 save loads and migrates cleanly without losing fighter records, offers, contracts, or messages', () => {
    const { save, f1Id, f2Id } = makeDualSave(1015);
    const f1 = save.fighters[f1Id];
    const f2 = save.fighters[f2Id];
    const opp = findAvailableOpponent(save, f1.divisionId, new Set([f1Id, f2Id]));
    const ev = makeUpcomingEvent(save, 35);
    const offer = createFightOffer(save, f2, findAvailableOpponent(save, f2.divisionId, new Set([f1Id, f2Id])), ev, new Rng(61), {
      isMainEvent: false,
      isTitleFight: false,
      isInterimTitleFight: false,
      scheduledRounds: 3,
      reason: 'Migration test offer',
      isReplacementSlot: false,
    })!;
    const msg = addInboxMessage(save, {
      sender: 'system',
      senderName: 'Test Desk',
      subject: 'Keep me',
      body: 'Preserved across migration.',
      category: 'news',
      requiresAction: false,
      choices: [],
      linkedFighterId: f2Id,
    });
    // Simulate a legacy v25 payload missing optional new inbox fields.
    const raw = JSON.parse(JSON.stringify(save)) as SaveGame;
    raw.schemaVersion = 25;
    for (const m of raw.inbox) {
      delete m.recipientFighterId;
      delete m.conversationTopic;
    }
    const zeroStats = {
      ...emptyStatLine(),
      sigStrikesAttempted: 20,
      sigStrikesLanded: 10,
      totalStrikesAttempted: 22,
      totalStrikesLanded: 12,
      headLanded: 6,
      bodyLanded: 2,
      legLanded: 2,
      distanceLanded: 8,
      clinchLanded: 1,
      groundLanded: 1,
      takedownsAttempted: 2,
      takedownsLanded: 1,
      controlSeconds: 60,
    };
    const zeroDmg = { head: 0, body: 0, legLeft: 0, legRight: 0, cut: 0, swelling: 0, balance: 0, joint: 0 };
    const result: FightResult = {
      boutId: 'bout-hist-1',
      eventId: ev.id,
      date: addDays(save.date, -10),
      divisionId: f1.divisionId,
      fighterAId: f1.id,
      fighterBId: opp.id,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      contractedWeightLb: 155,
      winnerId: f1.id,
      loserId: opp.id,
      method: 'decision-unanimous',
      endRound: 3,
      endTimeSeconds: 300,
      submissionName: null,
      finishingStrike: null,
      scorecards: [],
      rounds: [],
      events: [],
      totalsA: zeroStats,
      totalsB: { ...zeroStats, sigStrikesLanded: 8, takedownsLanded: 0, controlSeconds: 20 },
      pointDeductionsA: 0,
      pointDeductionsB: 0,
      finalDamageA: zeroDmg,
      finalDamageB: zeroDmg,
      finalStaminaA: 70,
      finalStaminaB: 65,
      longevityCostA: 0.2,
      longevityCostB: 0.3,
      injuriesA: [],
      injuriesB: [],
      performanceBonusIds: [],
      fightOfTheNight: false,
      fightQuality: 50,
      narrativeSummary: 'Test win',
      seed: 1,
    };
    raw.history.results[result.boutId] = result;

    const migrated = migrateSave(raw);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(getPlayerFighterIds(migrated)).toEqual([f1Id, f2Id]);
    expect(migrated.fightOffers[offer.id]?.status).toBe('open');
    expect(migrated.contracts[f1.contractId!]).toBeTruthy();
    expect(migrated.contracts[f2.contractId!]).toBeTruthy();
    expect(migrated.inbox.some((m) => m.id === msg.id)).toBe(true);
    expect(migrated.history.results['bout-hist-1']?.winnerId).toBe(f1Id);
  });
});
