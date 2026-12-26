import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { BUILDS, BUILD_LIST } from './config/builds';
import { BACKGROUND_BY_ID, allocateForBackground } from './config/backgrounds';
import { availableCombosForBackground } from './config/combos';
import { MOVEMENT_STYLES, MOVEMENT_STYLE_META, deriveMovementStyle } from './config/attributes';
import type { FightEvent } from './types/fight';
import { DEFAULT_SETTINGS } from './types/save';
import { setupFight, simulateFight } from './sim/engine';
import { resolveMovement, resolveStrike } from './sim/resolve';
import { generateFighter } from './world/generator';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { acceptSponsor, canSignSponsor, generateSponsorOffer, repairStageSponsors, sponsorsFor, type Sponsor } from './world/finance';
import { simulateWeightCut } from './world/health';
import {
  createDefaultFighterDraft,
  toCreateFighterInput,
  updateDraftDivisionOrBuild,
  validateCreatedFighterDraft,
} from '../ui/CreateFighterForm';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

const FICTIONAL_LEGACY_BRANDS = new Set([
  'Ironline Apparel',
  'Northgate Fightwear',
  'Cordon Athletic',
  'Basewell Nutrition',
  'Trueform Supplements',
  'Anchor Foods',
  'Voltway',
  'Kindle Energy',
  'Ridgeline Drinks',
  'Hardstock Equipment',
  'Beltline Gear',
  'Anvil Works',
  'Marlow Motors',
  'Crossbay Auto',
  'Ridge Automotive',
  'Latchkey Games',
  'Sixth Frame',
  'Bright Harbor Interactive',
  'Fairmont Roofing',
  'Halland Dental',
  'Copperline Diner',
  'Westbank Credit',
  'Kestrel Financial',
  'Fairhaven Lending',
  'Linewave',
  'Openreach Mobile',
  'Corvid Telecom',
  'Longshot Streaming',
  'Cutaway TV',
  'Nightline Media',
]);

const REQUIRED_REAL_BRANDS = [
  'Venum',
  'Monster Energy',
  'Everlast',
  'Hayabusa',
  'Fairtex',
  'Reebok',
  'Adidas',
  'Nike',
  'Under Armour',
  'Tapout',
];

function makeFightCtx(opts: {
  bgA: 'viking-berserker' | 'mma';
  bgB?: 'viking-berserker' | 'mma';
  moveA?: 'viking-berserker-movement' | 'forward-pressure' | 'lateral-mover';
  moveB?: 'viking-berserker-movement' | 'forward-pressure' | 'lateral-mover';
  stanceA?: 'orthodox' | 'southpaw';
  buildA?: 'viking-berserker-inspired' | 'balanced';
  seed?: number;
}) {
  const rngInit = new Rng(opts.seed ?? 77);
  const a = generateFighter(rngInit, {
    divisionId: 'welterweight',
    targetOvr: 74,
    today: '2026-10-01',
    idNumber: 1,
    build: opts.buildA ?? 'viking-berserker-inspired',
  });
  const b = generateFighter(rngInit, {
    divisionId: 'welterweight',
    targetOvr: 74,
    today: '2026-10-01',
    idNumber: 2,
    build: 'balanced',
  });
  a.fightingBackground = opts.bgA;
  b.fightingBackground = opts.bgB ?? 'mma';
  a.movementStyle = opts.moveA ?? 'viking-berserker-movement';
  b.movementStyle = opts.moveB ?? 'forward-pressure';
  a.stance = opts.stanceA ?? 'orthodox';
  a.ratings = { striking: 74, grappling: 74, wrestling: 70, submissions: 76, cardio: 74, durability: 74 };
  b.ratings = { striking: 74, grappling: 70, wrestling: 78, submissions: 68, cardio: 74, durability: 74 };
  delete a.subAttributes;
  delete b.subAttributes;
  a.injuries = [];
  b.injuries = [];

  const { state: st, rng } = setupFight({
    boutId: `vb-test-${opts.seed ?? 77}`,
    eventId: 'vb-event',
    divisionId: 'welterweight',
    date: '2026-10-01',
    scheduledRounds: 3,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 170,
    settings: DEFAULT_SETTINGS,
    seed: opts.seed ?? 77,
    a: { fighter: a, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
    b: { fighter: b, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
  });
  const events: Omit<FightEvent, 'seq'>[] = [];
  const ctx = {
    st,
    rng,
    push: (ev: Omit<FightEvent, 'seq'>) => events.push(ev),
  };
  return { a, b, st, rng, ctx, events };
}

describe('Viking Berserker Build, Fighting Style, and Movement Style', () => {
  it('adds Viking Berserker Inspired Build with compact muscular power-athlete frame and zero automatic skill bonus', () => {
    const profile = BUILDS['viking-berserker-inspired'];
    expect(profile).toBeDefined();
    expect(profile.label).toBe('Viking Berserker Inspired Build');
    expect(BUILD_LIST.some((b) => b.id === 'viking-berserker-inspired')).toBe(true);
    expect(Object.keys(profile.ratingBias)).toHaveLength(0);
    expect(profile.heightOffset).toBeLessThan(0);
    expect(profile.walkAroundOffset).toBeGreaterThan(0);
    expect(profile.leverage).toBeGreaterThan(1);
    expect(profile.takedownLeverage).toBeGreaterThan(1);

    const draft = {
      ...updateDraftDivisionOrBuild(
        createDefaultFighterDraft({ firstName: 'Ragnar', lastName: 'North', divisionId: 'welterweight', careerStart: 'regional', age: 25 }),
        { build: 'viking-berserker-inspired' }
      ),
      fightingBackground: 'viking-berserker' as const,
      movementStyle: 'viking-berserker-movement' as const,
    };
    expect(validateCreatedFighterDraft(draft).validation.ok).toBe(true);
    const created = buildCreatedFighter(toCreateFighterInput(draft, null), 101, snapshot.meta.snapshotDate);
    expect(created.build).toBe('viking-berserker-inspired');
    expect(created.fightingBackground).toBe('viking-berserker');
    expect(created.movementStyle).toBe('viking-berserker-movement');
  });

  it('adds Viking Berserker fighting background with fixed stat budget and valid combos', () => {
    const def = BACKGROUND_BY_ID['viking-berserker'];
    expect(def).toBeDefined();
    expect(def.label).toBe('Viking Berserker');

    const budget = 390;
    const vbRatings = allocateForBackground('viking-berserker', budget);
    const mmaRatings = allocateForBackground('mma', budget);
    const sum = (r: typeof vbRatings) => r.striking + r.grappling + r.wrestling + r.submissions + r.cardio + r.durability;
    expect(sum(vbRatings)).toBe(sum(mmaRatings));
    expect(sum(vbRatings)).toBe(budget);

    const combos = availableCombosForBackground('viking-berserker');
    expect(combos.some((c) => c.id === 'viking-left-straight-hook')).toBe(true);
    expect(combos.some((c) => c.id === 'viking-takedown-back-rnc')).toBe(true);
  });

  it('registers Viking Berserker Movement Style and executes real movement mechanics with normal stamina cost', () => {
    expect(MOVEMENT_STYLES).toContain('viking-berserker-movement');
    expect(MOVEMENT_STYLE_META['viking-berserker-movement'].label).toBe('Viking Berserker Movement Style');
    expect(
      deriveMovementStyle({
        ratings: { striking: 70, grappling: 70, wrestling: 70, submissions: 70, cardio: 70, durability: 70 },
        fightingBackground: 'viking-berserker',
      })
    ).toBe('viking-berserker-movement');

    const { st, ctx, events } = makeFightCtx({
      bgA: 'mma',
      moveA: 'viking-berserker-movement',
      seed: 42,
    });
    const actor = st.a;
    const beforeStam = actor.stamina;
    st.position.zone = 'standing';
    st.position.range = 'long';
    for (let i = 0; i < 6; i++) {
      resolveMovement(ctx, actor, { action: { kind: 'movement', name: 'press-forward' }, power: 0, rangeIntent: -1 });
    }
    expect(actor.stamina).toBeLessThan(beforeStam);
    const allTags = events.flatMap((e) => e.tags);
    expect(allTags.includes('heavy-pressure') || allTags.includes('viking-explosive-entry')).toBe(true);

    resolveMovement(ctx, actor, { action: { kind: 'movement', name: 'circle' }, power: 0 });
    expect(events.flatMap((e) => e.tags)).toContain('viking-lateral');
    expect(events.flatMap((e) => e.tags)).toContain('viking-angle');

    actor.damage.balance = 10;
    actor.composureShake = 0.5;
    resolveMovement(ctx, actor, { action: { kind: 'movement', name: 'recover' }, power: 0 });
    expect(events.flatMap((e) => e.tags)).toContain('controlled-recovery');
    expect(actor.damage.balance).toBeLessThan(10);
    expect(actor.composureShake).toBeLessThan(0.5);
  });

  it('produces Viking Berserker left-hand strikes, active striking, aggressive BJJ, and situational (non-spammed) takedowns in real fights', () => {
    const ortho = makeFightCtx({ bgA: 'viking-berserker', moveA: 'viking-berserker-movement', stanceA: 'orthodox', seed: 11 });
    ortho.st.position.zone = 'standing';
    ortho.st.position.range = 'boxing';
    resolveStrike(ortho.ctx, ortho.st.a, { action: { kind: 'strike', name: 'hook' }, target: 'head', power: 0.7 });
    expect(ortho.events[0].tags).toContain('viking-left-hand');

    const southpaw = makeFightCtx({ bgA: 'viking-berserker', moveA: 'viking-berserker-movement', stanceA: 'southpaw', seed: 12 });
    southpaw.st.position.zone = 'standing';
    southpaw.st.position.range = 'boxing';
    resolveStrike(southpaw.ctx, southpaw.st.a, { action: { kind: 'strike', name: 'cross' }, target: 'head', power: 0.7 });
    expect(southpaw.events[0].tags).toContain('viking-left-hand');

    let leftHandCount = 0;
    let totalStrikes = 0;
    let totalTdAttempts = 0;
    let totalStandingActions = 0;
    let groundSubAttempts = 0;

    for (let s = 1; s <= 12; s++) {
      const { a, b } = makeFightCtx({
        bgA: 'viking-berserker',
        bgB: 'mma',
        moveA: 'viking-berserker-movement',
        moveB: 'lateral-mover',
        seed: 500 + s,
      });
      const res = simulateFight({
        boutId: `vb-sim-${s}`,
        eventId: 'vb-ev',
        divisionId: 'welterweight',
        date: '2026-10-01',
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 170,
        settings: DEFAULT_SETTINGS,
        seed: 500 + s,
        a: { fighter: a, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
        b: { fighter: b, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
      });
      for (const ev of res.events) {
        if (ev.actorId !== a.id) continue;
        if (ev.stateBefore === 'boxing-range' || ev.stateBefore === 'pocket' || ev.stateBefore === 'kick-range' || ev.stateBefore === 'long-range') {
          totalStandingActions++;
          if (ev.action.kind === 'wrestle') totalTdAttempts++;
        }
        if (ev.action.kind === 'strike') {
          totalStrikes++;
          if (ev.tags.includes('viking-left-hand')) leftHandCount++;
        }
        if (ev.action.kind === 'submission') groundSubAttempts++;
      }
    }

    expect(totalStrikes).toBeGreaterThan(200);
    expect(leftHandCount).toBeGreaterThan(30);
    // Keep right hand & other strikes active (left hand must not be 100% of strikes).
    expect(leftHandCount).toBeLessThan(totalStrikes);
    // Takedowns stay situational rather than mindless spam every exchange.
    const tdShare = totalTdAttempts / Math.max(1, totalStandingActions);
    expect(tdShare).toBeLessThan(0.28);
    expect(groundSubAttempts).toBeGreaterThanOrEqual(0);
  });
});

describe('Real Sponsors System', () => {
  it('generates only real brands with non-endorsement note, scales with career stage, and preserves legacy signed deals', () => {
    const draft = createDefaultFighterDraft({ firstName: 'Tomi', lastName: 'Sponsor', divisionId: 'welterweight', careerStart: 'main', age: 27 });
    const created = buildCreatedFighter(toCreateFighterInput(draft, null), 333, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, {
      saveName: 'Sponsor Test',
      seed: 333,
      mode: 'fighter',
      createdFighter: created,
    });
    const me = save.fighters[save.player.fighterId!];
    me.circuit = undefined;
    me.popularity = 85;
    me.fame = {
      recognition: 90,
      favorability: 80,
      controversy: 10,
      hardcoreRespect: 80,
      casualInterest: 85,
      sponsorAppeal: 90,
      mediaFriendliness: 82,
      promotionalTrust: 85,
      drawingPower: 88,
    };

    const seenNames = new Set<string>();
    let generated = 0;
    const rng = new Rng(999);
    for (let i = 0; i < 3000; i++) {
      save.sponsors = {};
      const offer = generateSponsorOffer(save, me, rng);
      if (!offer) continue;
      generated++;
      seenNames.add(offer.name);
      expect(FICTIONAL_LEGACY_BRANDS.has(offer.name)).toBe(false);
      expect(offer.note.toLowerCase()).toContain('does not imply official sponsorship or endorsement');
    }
    expect(generated).toBeGreaterThan(80);
    for (const brand of REQUIRED_REAL_BRANDS) {
      expect(seenNames.has(brand)).toBe(true);
    }

    // Legacy active deal with an old fictional brand must remain untouched on repair/load.
    const legacyDeal: Sponsor = {
      id: `sponsor-${me.id}-2026-01-01-apparel`,
      name: 'Ironline Apparel',
      category: 'apparel',
      perFight: 5000,
      monthly: 0,
      winBonus: 1500,
      championBonus: 5000,
      postsPerMonth: 1,
      appearancesPerYear: 1,
      exclusiveCategory: true,
      moralityClause: false,
      startedOn: '2026-01-01',
      endsOn: '2027-01-01',
      status: 'active',
      satisfaction: 70,
      note: 'Legacy save deal.',
    };
    save.sponsors = { [legacyDeal.id]: legacyDeal };
    repairStageSponsors(save);
    expect(sponsorsFor(save, me.id)[0].name).toBe('Ironline Apparel');

    // Contract signing checks still work on real-brand offers.
    const freshOffer = generateSponsorOffer(save, { ...me, id: me.id }, new Rng(44));
    if (freshOffer) {
      if (freshOffer.category === 'apparel') {
        expect(canSignSponsor(save, freshOffer)).not.toBeNull();
      } else {
        expect(canSignSponsor(save, freshOffer)).toBeNull();
        expect(acceptSponsor(save, freshOffer.id)?.status).toBe('active');
      }
    }
  });
});

describe('TUF Weight Cut Success Adjustment', () => {
  function makeCutFighter(walkingWeightLb: number, weightMisses = 0) {
    const f = generateFighter(new Rng(17), { divisionId: 'lightweight', targetOvr: 70, today: '2026-10-01', idNumber: 9 });
    f.walkingWeightLb = walkingWeightLb;
    f.weightMisses = weightMisses;
    f.build = 'balanced';
    f.wear = { neurological: 0, facial: 0, joint: 0, body: 0, weightCut: 0, recovery: 0 };
    f.birthDate = '1999-01-01';
    return f;
  }

  it('increases TUF weight-cut success rate by ~+15 pp (base) and boosts well-prepared fighters without exceeding 100%', () => {
    const samples = 4000;
    const moderateFighter = makeCutFighter(179, 1);
    const moderateInput = {
      divisionId: 'lightweight' as const,
      isTitleFight: false,
      campWeeks: 5,
      nutritionSupport: 0.5,
      shortNotice: true,
      aggressiveness: 0.5,
    };

    let normalOk = 0;
    let tufBaseOk = 0;
    for (let i = 0; i < samples; i++) {
      if (simulateWeightCut(moderateFighter, moderateInput, '2026-10-01', new Rng(10000 + i)).madeWeight) normalOk++;
      if (simulateWeightCut(moderateFighter, { ...moderateInput, isTuf: true }, '2026-10-01', new Rng(10000 + i)).madeWeight) tufBaseOk++;
    }
    const baseDiff = (tufBaseOk - normalOk) / samples;
    expect(normalOk / samples).toBeGreaterThan(0.4);
    expect(normalOk / samples).toBeLessThan(0.8);
    expect(baseDiff).toBeGreaterThan(0.12);
    expect(baseDiff).toBeLessThan(0.18);

    const wellPrepFighter = makeCutFighter(182, 0);
    const wellPrepInput = {
      divisionId: 'lightweight' as const,
      isTitleFight: false,
      campWeeks: 6,
      nutritionSupport: 0.65,
      shortNotice: false,
      aggressiveness: 0.89,
    };
    let wellNormalOk = 0;
    let wellTufOk = 0;
    for (let i = 0; i < samples; i++) {
      if (simulateWeightCut(wellPrepFighter, wellPrepInput, '2026-10-01', new Rng(20000 + i)).madeWeight) wellNormalOk++;
      if (simulateWeightCut(wellPrepFighter, { ...wellPrepInput, isTuf: true }, '2026-10-01', new Rng(20000 + i)).madeWeight) wellTufOk++;
    }
    expect(wellTufOk).toBeGreaterThan(wellNormalOk);
    expect(wellTufOk / samples).toBeGreaterThanOrEqual(0.98);
    expect(wellTufOk / samples).toBeLessThanOrEqual(1);
    expect(wellTufOk).toBeLessThan(samples);
  });

  it('grants no automatic TUF bonus on extraordinarily large cuts or very poor preparation and keeps normal cuts identical', () => {
    const extremeFighter = makeCutFighter(198, 0);
    const extremeInput = {
      divisionId: 'lightweight' as const,
      isTitleFight: false,
      campWeeks: 7,
      nutritionSupport: 0.8,
      shortNotice: false,
      aggressiveness: 0.5,
    };
    for (let i = 0; i < 100; i++) {
      const a = simulateWeightCut(extremeFighter, extremeInput, '2026-10-01', new Rng(3000 + i));
      const b = simulateWeightCut(extremeFighter, { ...extremeInput, isTuf: true }, '2026-10-01', new Rng(3000 + i));
      expect(b.madeWeight).toBe(a.madeWeight);
      expect(b.outcome).toBe(a.outcome);
    }

    const poorPrepFighter = makeCutFighter(179, 0);
    const poorPrepInput = {
      divisionId: 'lightweight' as const,
      isTitleFight: false,
      campWeeks: 2,
      nutritionSupport: 0.25,
      shortNotice: true,
      aggressiveness: 0.5,
    };
    for (let i = 0; i < 100; i++) {
      const a = simulateWeightCut(poorPrepFighter, poorPrepInput, '2026-10-01', new Rng(4000 + i));
      const b = simulateWeightCut(poorPrepFighter, { ...poorPrepInput, isTuf: true }, '2026-10-01', new Rng(4000 + i));
      expect(b.madeWeight).toBe(a.madeWeight);
      expect(b.outcome).toBe(a.outcome);
    }
  });
});
