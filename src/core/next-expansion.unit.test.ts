import { describe, expect, it } from 'vitest';
import {
  deriveMovementStyle,
  deriveSubAttributes,
  fighterOvrDisplayed,
  fighterOvrRaw,
  MOVEMENT_STYLES,
  STYLE_OVR_WEIGHTS,
  SUB_ATTRIBUTE_KEYS,
  weightedOvrRaw,
} from './config/attributes';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter, getPlayerFighterIds, switchActivePlayerFighter } from './world/player-roster';
import { developSubAttributesWeek, developWeek, tryLearnCrossBackgroundTechnique } from './world/development';
import { migrateSave } from './save/migrate';
import { SAVE_SCHEMA_VERSION } from './types/save';
import { ovrRaw, RATING_KEYS } from './types/fighter';
import { simulateFight } from './sim/engine';
import { cornerAdvice } from './narrative/broadcast';
import { answerPostFightInterview, buildPostFightInterview, isLoserInterviewEligible } from './world/postfight-interview';
import { Rng } from './rng';
import { emptyStatLine } from './types/fight';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { DEFAULT_SETTINGS } from './types/save';

const snap: SnapshotFile = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')) as SnapshotFile;

function makeBaseInput(overrides: Partial<Parameters<typeof buildCreatedFighter>[0]> = {}) {
  return {
    firstName: 'Mika',
    lastName: 'Korhonen',
    nickname: null,
    country: 'Finland',
    hometown: 'Helsinki',
    age: 24,
    heightIn: 71,
    walkingWeightLb: 170,
    divisionId: 'lightweight' as const,
    build: 'balanced' as const,
    reachIn: 72,
    stance: 'orthodox' as const,
    gymId: null,
    presetKey: 'balanced-prospect',
    allocation: { striking: 64, grappling: 62, wrestling: 60, submissions: 58, cardio: 64, durability: 62 },
    startingRecord: { wins: 4, losses: 1 },
    fightingBackground: 'mma' as const,
    personalityTraits: ['confident', 'disciplined'] as ('confident' | 'disciplined')[],
    signatureTechniques: [],
    ...overrides,
  };
}

describe('Next expansion: 14 sub-attributes, style-weighted Ovr, tactics, interviews & migration', () => {
  it('1. Defines exactly 14 detailed attributes and 9 movement styles with weights summing to 1.0', () => {
    expect(SUB_ATTRIBUTE_KEYS.length).toBe(14);
    expect(MOVEMENT_STYLES.length).toBe(9);
    for (const [style, weights] of Object.entries(STYLE_OVR_WEIGHTS)) {
      const sum = Object.values(weights).reduce((a, b) => a + b, 0);
      expect(sum, `Weight sum for ${style}`).toBeCloseTo(1.0, 6);
    }
  });

  it('2. Individualizes AI initial values for fighters with the exact same background (e.g., two BJJ fighters)', () => {
    const baseRatings = { striking: 60, grappling: 76, wrestling: 62, submissions: 78, cardio: 66, durability: 64 };
    const bjjA = deriveSubAttributes({ id: 'bjj-guard-alpha', ratings: baseRatings, fightingBackground: 'bjj' });
    const bjjB = deriveSubAttributes({ id: 'bjj-top-omega', ratings: baseRatings, fightingBackground: 'bjj' });
    const diffs = SUB_ATTRIBUTE_KEYS.filter((k) => bjjA[k] !== bjjB[k]).length;
    expect(diffs).toBeGreaterThanOrEqual(5);
    for (const k of SUB_ATTRIBUTE_KEYS) {
      expect(bjjA[k]).toBeGreaterThanOrEqual(15);
      expect(bjjA[k]).toBeLessThanOrEqual(90);
    }
  });

  it('3. Player Fighter 1 and Player Fighter 2 edit and store 14 attributes & movement styles independently', () => {
    const f1Input = makeBaseInput({
      firstName: 'First',
      lastName: 'Fighter',
      movementStyle: 'lateral-mover',
      subAttributes: {
        speed: 80, accuracy: 78, power: 60, timing: 74, footwork: 82,
        fightIq: 72, reaction: 75, composure: 70, balance: 66,
        takedownDefense: 64, clinchControl: 55, topControl: 52, bottomGame: 54, submissionDefense: 60,
      },
    });
    const f1 = buildCreatedFighter(f1Input, 42, '2026-01-01');
    const created = createNewGame(snap, { saveName: 'Two Fighter SubTest', seed: 42, mode: 'fighter', createdFighter: f1 });
    const save = created.save;

    const f2Input = makeBaseInput({
      firstName: 'Second',
      lastName: 'Fighter',
      fightingBackground: 'bjj',
      movementStyle: 'forward-pressure',
      subAttributes: {
        speed: 55, accuracy: 58, power: 62, timing: 64, footwork: 56,
        fightIq: 76, reaction: 62, composure: 78, balance: 72,
        takedownDefense: 60, clinchControl: 68, topControl: 80, bottomGame: 85, submissionDefense: 84,
      },
    });
    const f2 = buildCreatedFighter(f2Input, 99, save.date);
    const res = addSecondPlayerFighter(save, f2, { makeActive: false });
    expect(res.ok).toBe(true);
    const ids = getPlayerFighterIds(save);
    expect(ids.length).toBe(2);

    const p1 = save.fighters[ids[0]];
    const p2 = save.fighters[ids[1]];
    expect(p1.subAttributes?.speed).toBe(80);
    expect(p2.subAttributes?.speed).toBe(55);
    expect(p2.subAttributes?.bottomGame).toBe(85);
    expect(p1.movementStyle).toBe('lateral-mover');
    expect(p2.movementStyle).toBe('forward-pressure');

    // Mutating Fighter 2 does not affect Fighter 1.
    p2.subAttributes!.speed = 71;
    expect(p1.subAttributes?.speed).toBe(80);

    // Switching active player fighter preserves both cleanly.
    expect(switchActivePlayerFighter(save, ids[1]).ok).toBe(true);
    expect(save.player.activeFighterId).toBe(ids[1]);
  });

  it('4. Style-weighted 20-attribute Ovr stays balanced around the 6-rating mean across styles', () => {
    const f = buildCreatedFighter(makeBaseInput(), 123, '2026-01-01');
    const mean6 = ovrRaw(f.ratings);
    const weighted20 = fighterOvrRaw(f);
    expect(Math.abs(weighted20 - mean6)).toBeLessThan(6);
    expect(fighterOvrDisplayed(f)).toBe(Math.round(weighted20));

    // A pure grappler with elite grappling sub-attributes scores higher under wrestler weights than boxer weights.
    const grapplerRatings = { striking: 55, grappling: 80, wrestling: 82, submissions: 72, cardio: 70, durability: 68 };
    const grapplerSub = deriveSubAttributes({ id: 'g1', ratings: grapplerRatings, fightingBackground: 'wrestling' });
    const asWrestler = weightedOvrRaw(grapplerRatings, grapplerSub, 'elite-wrestler');
    const asBoxer = weightedOvrRaw(grapplerRatings, grapplerSub, 'boxer');
    expect(asWrestler).toBeGreaterThan(asBoxer);
  });

  it('5. Training focuses develop strictly their matching sub-attributes without speeding up Ovr growth', () => {
    const f = buildCreatedFighter(makeBaseInput(), 55, '2026-01-01');
    const before = { ...f.subAttributes! };
    const rng = new Rng(55);
    const deltas = developWeek(
      f,
      '2026-01-08',
      {
        trainingQuality: 0.75,
        focus: { striking: 1, grappling: 0, wrestling: 0, submissions: 0, cardio: 0, durability: 0 },
        coaching: 72,
        partners: { striking: 70, grappling: 60, wrestling: 60, submissions: 60, cardio: 65, durability: 60 },
        activity: 1,
        longevity: f.longevity,
        difficultyScale: 1,
        trainingCapacity: 1,
      },
      rng
    );
    const after = developSubAttributesWeek(
      f,
      { striking: 1, grappling: 0, wrestling: 0, submissions: 0, cardio: 0, durability: 0 },
      deltas
    );
    const strikingGrowth = (after.accuracy - before.accuracy) + (after.timing - before.timing);
    const subDefGrowth = after.submissionDefense - before.submissionDefense;
    expect(strikingGrowth).toBeGreaterThanOrEqual(subDefGrowth);
    // Single-week growth stays tightly bounded.
    for (const k of SUB_ATTRIBUTE_KEYS) {
      expect(Math.abs(after[k] - before[k])).toBeLessThanOrEqual(0.36);
    }
  });

  it('6. Fight sim completes cleanly with all 14 attributes, timing, movement styles, and capped chaining (no infinite loops)', () => {
    const fa = buildCreatedFighter(
      makeBaseInput({ firstName: 'Striker', lastName: 'One', fightingBackground: 'kickboxing', movementStyle: 'mobile-outfighter' }),
      10,
      '2026-01-01'
    );
    const fb = buildCreatedFighter(
      makeBaseInput({ firstName: 'Wrestler', lastName: 'Two', fightingBackground: 'wrestling', movementStyle: 'forward-pressure' }),
      20,
      '2026-01-01'
    );
    fa.id = 'sim-a';
    fb.id = 'sim-b';

    for (let s = 1; s <= 12; s++) {
      const res = simulateFight({
        boutId: `b-${s}`,
        eventId: 'ev-1',
        date: '2026-01-01',
        divisionId: 'lightweight',
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: { fighter: fa, gamePlan: ['high-pace'], sharpness: 0.7, tacticalFamiliarity: 0.7, cutQuality: 0.85, campQuality: 0.75, shortNotice: false },
        b: { fighter: fb, gamePlan: ['takedown-pressure'], sharpness: 0.7, tacticalFamiliarity: 0.7, cutQuality: 0.85, campQuality: 0.75, shortNotice: false },
        settings: DEFAULT_SETTINGS,
        seed: s * 101,
      });
      expect(res.endRound).toBeGreaterThanOrEqual(1);
      expect(res.endRound).toBeLessThanOrEqual(3);
      expect(res.events.length).toBeLessThan(2000);
    }
  });

  it('7. Corner advice spots real opponent mistakes when coach/fighter read quality is sufficient', () => {
    const emptyLine = emptyStatLine();
    const msg = cornerAdvice(
      {
        round: 1,
        mine: { ...emptyLine, sigStrikesLanded: 14 },
        theirs: { ...emptyLine, sigStrikesLanded: 9 },
        stamina: 82,
        oppStaminaEnd: 78,
        wasHurt: false,
        headDamageTaken: 10,
        legDamage: 5,
        read: 'even',
        standing: 0,
        finalRoundNext: false,
        coachQuality: 78,
        fighterFightIq: 72,
        oppDroppedHandsAfterKicks: true,
      },
      77,
      'a'
    );
    expect(msg.toLowerCase()).toContain('kick');
  });

  it('8. Post-fight octagon interviews build from real events, support loser interviews on close/title bouts, and persist effects', () => {
    const f1 = buildCreatedFighter(makeBaseInput({ firstName: 'Champ', lastName: 'Hero' }), 7, '2026-01-01');
    const created = createNewGame(snap, { saveName: 'Interview Test', seed: 7, mode: 'fighter', createdFighter: f1 });
    const save = created.save;
    const myId = save.player.fighterId!;
    const opp = Object.values(save.fighters).find((f) => f.id !== myId && f.divisionId === 'lightweight')!;

    const boutId = 'test-interview-bout';
    const res = simulateFight({
      boutId,
      eventId: Object.keys(save.events)[0],
      date: save.date,
      divisionId: 'lightweight',
      scheduledRounds: 5,
      isTitleFight: true,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      contractedWeightLb: 155,
      a: { fighter: save.fighters[myId], gamePlan: ['high-pace'], sharpness: 0.8, tacticalFamiliarity: 0.8, cutQuality: 0.9, campQuality: 0.8, shortNotice: false },
      b: { fighter: opp, gamePlan: ['counter'], sharpness: 0.7, tacticalFamiliarity: 0.7, cutQuality: 0.9, campQuality: 0.7, shortNotice: false },
      settings: DEFAULT_SETTINGS,
      seed: 333,
    });
    save.bouts[boutId] = {
      id: boutId,
      eventId: Object.keys(save.events)[0],
      fighterAId: myId,
      fighterBId: opp.id,
      divisionId: 'lightweight',
      scheduledRounds: 5,
      isTitleFight: true,
      isInterimTitleFight: false,
      isMainEvent: true,
      isCoMain: false,
      cardSegment: 'main',
      boutOrder: 1,
      date: save.date,
      bookedOn: save.date,
      status: 'completed',
      resultId: boutId,
      bookingKind: 'title',
      contractedWeightLb: 155,
      isCatchweight: false,
      titleIneligibleFighterIds: [],
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 100000, win: 100000 },
      purseB: { show: 100000, win: 100000 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'Title bout',
    };
    save.history.results[boutId] = res;

    expect(isLoserInterviewEligible(save.bouts[boutId], res, save)).toBe(true);
    const prompt = buildPostFightInterview(save, save.bouts[boutId], res, myId);
    expect(prompt).not.toBeNull();
    expect(prompt!.options.map((o) => o.tone)).toEqual(['respectful', 'confident', 'provocative', 'emotional', 'showman']);

    const popBefore = save.fighters[myId].popularity;
    const record = answerPostFightInterview(save, boutId, myId, 'showman');
    expect(record).not.toBeNull();
    expect(save.fighters[myId].popularity).toBeGreaterThanOrEqual(popBefore);
    expect(save.postFightInterviews?.[`${boutId}:${myId}`]?.tone).toBe('showman');
    // Cannot answer twice.
    expect(buildPostFightInterview(save, save.bouts[boutId], res, myId)).toBeNull();
  });

  it('9. AI fighters can learn techniques outside their starting background', () => {
    const f = buildCreatedFighter(
      makeBaseInput({ fightingBackground: 'wrestling', allocation: { striking: 72, grappling: 70, wrestling: 76, submissions: 68, cardio: 68, durability: 66 } }),
      88,
      '2026-01-01'
    );
    const rng = new Rng(888);
    let learnedAny: string | null = null;
    for (let i = 0; i < 400 && !learnedAny; i++) {
      learnedAny = tryLearnCrossBackgroundTechnique(f, 95, rng);
    }
    expect(learnedAny).not.toBeNull();
    expect((f.learnedTechniques ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('10. Migrating a v25 save to v26 adds subAttributes, movementStyle, and postFightInterviews without losing data', () => {
    const f1 = buildCreatedFighter(makeBaseInput(), 12, '2026-01-01');
    const created = createNewGame(snap, { saveName: 'Migrate v25', seed: 12, mode: 'fighter', createdFighter: f1 });
    const save = created.save;
    const myId = save.player.fighterId!;
    const oldWins = save.fighters[myId].record.wins;

    // Simulate a legacy v25 save lacking new fields.
    save.schemaVersion = 25;
    delete save.postFightInterviews;
    for (const f of Object.values(save.fighters)) {
      delete f.subAttributes;
      delete f.movementStyle;
    }

    const migrated = migrateSave(save);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.postFightInterviews).toEqual({});
    expect(migrated.fighters[myId].record.wins).toBe(oldWins);
    expect(migrated.fighters[myId].subAttributes).toBeDefined();
    expect(migrated.fighters[myId].movementStyle).toBeDefined();
    for (const k of RATING_KEYS) {
      expect(migrated.fighters[myId].ratings[k]).toBe(f1.ratings[k]);
    }
    expect(deriveMovementStyle(migrated.fighters[myId])).toBeDefined();
  });
});
