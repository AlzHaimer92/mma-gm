import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { allocateForBackground } from './config/backgrounds';
import { deriveMovementStyle, deriveSubAttributes } from './config/attributes';
import { availableCombosForBackground, COMBO_BY_ID } from './config/combos';
import { buildCreatedFighter } from './world/newgame';
import { simulateFight } from './sim/engine';
import { STRIKE_PROFILE } from './sim/strikes';
import { FightNarrator } from './narrative/render';
import { DEFAULT_SETTINGS } from './types/save';
import type { SnapshotFile } from './data/snapshot';
import type { Fighter } from './types/fighter';
import type { PersonalityTrait } from './types/identity';
import type { GamePlanKey } from './types/world';

function loadSnapshot(): SnapshotFile {
  const raw = readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8');
  return JSON.parse(raw) as SnapshotFile;
}

function makeFighter(opts: {
  id: string;
  name: string;
  bg: 'stockton-pressure' | 'boxing' | 'jkd' | 'kickboxing' | 'wrestling';
  seed: number;
  budget?: number;
  traits?: PersonalityTrait[];
  cardio?: number;
  durability?: number;
  striking?: number;
  composure?: number;
  fightIq?: number;
}): Fighter {
  const snapshot = loadSnapshot();
  const budget = opts.budget ?? 408;
  const alloc = allocateForBackground(opts.bg, budget);
  if (opts.cardio !== undefined) alloc.cardio = opts.cardio;
  if (opts.durability !== undefined) alloc.durability = opts.durability;
  if (opts.striking !== undefined) alloc.striking = opts.striking;
  const f = buildCreatedFighter(
    {
      firstName: opts.name.split(' ')[0],
      lastName: opts.name.split(' ')[1] ?? 'Fighter',
      nickname: '',
      country: 'United States',
      hometown: 'Stockton',
      age: 27,
      heightIn: 72,
      walkingWeightLb: 170,
      divisionId: 'lightweight',
      build: 'balanced',
      reachIn: 75,
      stance: 'southpaw',
      gymId: 'nick-diaz-academy',
      presetKey: 'balanced-prospect',
      allocation: alloc,
      startingRecord: { wins: 9, losses: 2 },
      fightingBackground: opts.bg,
      personalityTraits: opts.traits ?? ['calm', 'disciplined'],
      signatureTechniques:
        opts.bg === 'stockton-pressure'
          ? ['sig-stockton-slap', 'stk-repeated-straights', 'sig-triangle']
          : [],
      favoriteCombos:
        opts.bg === 'stockton-pressure'
          ? [
              'jab-cross-body-hook-cross-hook',
              'double-jab-cross-lead-hook-body-head',
              'stockton-seven-punch-flurry',
              'stockton-eight-punch-mix',
            ]
          : [],
    },
    opts.seed,
    snapshot.meta.snapshotDate
  );
  f.id = opts.id;
  f.name = opts.name;
  if (f.personality && opts.traits) {
    f.personality.traits = [...opts.traits];
    if (opts.traits.includes('hot-tempered')) f.personality.temper = 85;
    if (opts.traits.includes('calm')) f.personality.temper = 18;
    if (opts.traits.includes('disciplined')) f.personality.discipline = 86;
  }
  f.movementStyle = deriveMovementStyle({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: opts.bg,
    stance: f.stance,
  });
  const subs = deriveSubAttributes({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: opts.bg,
    stance: f.stance,
    ageAtSnapshot: 27,
  });
  if (opts.composure !== undefined) subs.composure = opts.composure;
  if (opts.fightIq !== undefined) subs.fightIq = opts.fightIq;
  f.subAttributes = subs;
  return f;
}

function runBout(
  a: Fighter,
  b: Fighter,
  opts: {
    seed: number;
    scheduledRounds: 3 | 5;
    planA?: GamePlanKey[];
    planB?: GamePlanKey[];
  }
) {
  return simulateFight({
    boutId: `stk7-${opts.seed}`,
    eventId: 'evt-stk7',
    date: '2026-10-01',
    divisionId: 'lightweight',
    scheduledRounds: opts.scheduledRounds,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 155,
    a: {
      fighter: a,
      gamePlan: opts.planA ?? ['pressure', 'body-attack'],
      sharpness: 82,
      tacticalFamiliarity: 80,
      cutQuality: 85,
      campQuality: 82,
      shortNotice: false,
    },
    b: {
      fighter: b,
      gamePlan: opts.planB ?? ['pressure'],
      sharpness: 82,
      tacticalFamiliarity: 80,
      cutQuality: 85,
      campQuality: 82,
      shortNotice: false,
    },
    settings: DEFAULT_SETTINGS,
    seed: opts.seed,
  });
}

describe('Stockton Pressure Fighting - 7 new in-fight features', () => {
  it('registers 5-8 punch combinations in combos config and strike profiles with real energy cost and counter risk', () => {
    const combos = availableCombosForBackground('stockton-pressure').map((c) => c.id);
    expect(combos).toContain('stockton-eight-punch-mix');
    expect(COMBO_BY_ID['stockton-eight-punch-mix'].steps).toHaveLength(8);
    expect(STRIKE_PROFILE['stockton-eight-punch-mix'].strikeCount).toBe(8);
    expect(STRIKE_PROFILE['stockton-eight-punch-mix'].counterExposure).toBeGreaterThan(
      STRIKE_PROFILE['jab-cross'].counterExposure
    );
    expect(STRIKE_PROFILE['stockton-seven-punch-flurry'].counterExposure).toBeGreaterThan(
      STRIKE_PROFILE['jab-cross'].counterExposure
    );
  });

  it('frustrates aggressive hot-headed opponents non-automatically without mutating fighter personality', () => {
    let frustrationEvents = 0;
    let calmFrustrationEvents = 0;
    for (let i = 0; i < 20; i++) {
      const stk = makeFighter({
        id: 'a',
        name: 'Stockton Pressure',
        bg: 'stockton-pressure',
        seed: 100 + i,
        traits: ['calm', 'disciplined'],
      });
      const hotOpp = makeFighter({
        id: 'b',
        name: 'Hot Brawler',
        bg: 'boxing',
        seed: 200 + i,
        traits: ['hot-tempered', 'emotional', 'aggressive'],
        composure: 42,
        fightIq: 44,
      });
      const savedTraits = [...(hotOpp.personality?.traits ?? [])];
      const savedTemper = hotOpp.personality?.temper;
      const resHot = runBout(stk, hotOpp, { seed: 3000 + i, scheduledRounds: 3, planB: ['pressure'] });
      expect(hotOpp.personality?.traits).toEqual(savedTraits);
      expect(hotOpp.personality?.temper).toBe(savedTemper);
      frustrationEvents += resHot.events.filter((e) => e.tags.includes('opponent-frustrated')).length;

      const calmOpp = makeFighter({
        id: 'b',
        name: 'Calm Veteran',
        bg: 'boxing',
        seed: 200 + i,
        traits: ['calm', 'disciplined', 'patient'],
        composure: 88,
        fightIq: 86,
      });
      const resCalm = runBout(stk, calmOpp, { seed: 3000 + i, scheduledRounds: 3, planB: ['counter'] });
      calmFrustrationEvents += resCalm.events.filter((e) => e.tags.includes('opponent-frustrated')).length;
    }

    expect(frustrationEvents).toBeGreaterThan(0);
    // High-composure, calm opponents frustrate significantly less often (not automatic).
    expect(frustrationEvents).toBeGreaterThan(calmFrustrationEvents);
  });

  it('allows technical counter-strikers to punish long combos and beat Stockton fighters', () => {
    let counterEvents = 0;
    let stocktonLosses = 0;
    let koLosses = 0;
    let fatiguedCount = 0;

    for (let i = 0; i < 22; i++) {
      const stk = makeFighter({
        id: 'a',
        name: 'Stockton Fighter',
        bg: 'stockton-pressure',
        seed: 400 + i,
        budget: 402,
      });
      const counterStriker = makeFighter({
        id: 'b',
        name: 'Counter Technician',
        bg: 'jkd',
        seed: 500 + i,
        budget: 432,
        striking: 84,
        composure: 80,
        fightIq: 82,
      });
      const res = runBout(stk, counterStriker, { seed: 4000 + i, scheduledRounds: 5, planB: ['counter', 'outside-range'] });
      if (res.winnerId === 'b') {
        stocktonLosses += 1;
        if (res.method === 'ko' || res.method === 'tko-strikes' || res.method === 'tko-ground-strikes') koLosses += 1;
      }
      counterEvents += res.events.filter((e) => e.tags.includes('counter') && e.actorId === 'b').length;
      if (res.rounds.some((r) => (r.staminaEndA ?? 100) < 60)) fatiguedCount += 1;
    }

    expect(counterEvents).toBeGreaterThan(10);
    expect(stocktonLosses).toBeGreaterThan(0);
    expect(koLosses + fatiguedCount).toBeGreaterThan(0);
  });

  it('uses varied 5-8 punch boxing combinations that cost real stamina and avoids spamming one combo', () => {
    const comboCounts: Record<string, number> = {};
    let totalLongStaminaCost = 0;
    let totalLongThrows = 0;
    let totalJabStaminaCost = 0;
    let totalJabs = 0;
    for (let i = 0; i < 18; i++) {
      const stk = makeFighter({
        id: 'a',
        name: 'Stockton Volume',
        bg: 'stockton-pressure',
        seed: 600 + i,
        cardio: 86,
      });
      const opp = makeFighter({
        id: 'b',
        name: 'Boxing Rival',
        bg: 'boxing',
        seed: 700 + i,
      });
      const res = runBout(stk, opp, { seed: 5000 + i, scheduledRounds: 5 });
      for (const e of res.events) {
        if (e.actorId === 'a' && e.action.kind === 'strike' && e.action.name === 'jab') {
          totalJabStaminaCost += e.staminaCost;
          totalJabs += 1;
        }
        if (
          e.actorId === 'a' &&
          e.action.kind === 'strike' &&
          (e.action.name === 'jab-cross-body-hook-cross-hook' ||
            e.action.name === 'double-jab-cross-lead-hook-body-head' ||
            e.action.name === 'stockton-seven-punch-flurry' ||
            e.action.name === 'stockton-eight-punch-mix')
        ) {
          comboCounts[e.action.name] = (comboCounts[e.action.name] ?? 0) + 1;
          totalLongStaminaCost += e.staminaCost;
          totalLongThrows += 1;
        }
      }
    }

    expect(Object.keys(comboCounts).length).toBeGreaterThanOrEqual(3);
    expect(totalLongThrows).toBeGreaterThan(8);
    expect(totalLongStaminaCost / totalLongThrows).toBeGreaterThan(0.75);
    expect(totalLongStaminaCost / totalLongThrows).toBeGreaterThan((totalJabStaminaCost / Math.max(1, totalJabs)) * 1.8);
  });

  it('builds cumulative body punishment, drains stamina/recovery, steers to fence, handles fence clinch & escapes', () => {
    let bodyDrainEvents = 0;
    let fencePinEvents = 0;
    let fenceClinchCount = 0;
    let fenceEscapeEvents = 0;
    let fenceCutoffEvents = 0;
    let pressedThroughEvents = 0;
    let setbackResetEvents = 0;
    let lateSurgeEvents = 0;

    for (let i = 0; i < 24; i++) {
      const stk = makeFighter({
        id: 'a',
        name: 'Stockton Diaz',
        bg: 'stockton-pressure',
        seed: 800 + i,
        cardio: 86,
        durability: 80,
        composure: 82,
        fightIq: 78,
      });
      const opp = makeFighter({
        id: 'b',
        name: 'Mobile Striker',
        bg: 'kickboxing',
        seed: 900 + i,
        composure: 68,
      });
      const res = runBout(stk, opp, { seed: 6000 + i, scheduledRounds: 5, planA: ['pressure', 'body-attack', 'clinch-attack'], planB: ['outside-range', 'pressure'] });
      for (const e of res.events) {
        if (e.tags.includes('body-drain')) bodyDrainEvents += 1;
        if (e.tags.includes('fence-pin')) fencePinEvents += 1;
        if (e.stateAfter === 'fence-clinch' || e.stateBefore === 'fence-clinch') fenceClinchCount += 1;
        if (e.tags.includes('fence-escape')) fenceEscapeEvents += 1;
        if (e.tags.includes('fence-cutoff')) fenceCutoffEvents += 1;
        if (e.tags.includes('pressed-through-damage')) pressedThroughEvents += 1;
        if (e.tags.includes('setback-reset')) setbackResetEvents += 1;
        if (e.tags.includes('late-round-surge')) lateSurgeEvents += 1;
      }
    }

    expect(bodyDrainEvents).toBeGreaterThan(0);
    expect(fencePinEvents).toBeGreaterThan(0);
    expect(fenceClinchCount).toBeGreaterThan(0);
    expect(fenceEscapeEvents).toBeGreaterThan(0);
    expect(fenceCutoffEvents).toBeGreaterThan(0);
    expect(pressedThroughEvents).toBeGreaterThan(0);
    expect(setbackResetEvents).toBeGreaterThan(0);
    expect(lateSurgeEvents).toBeGreaterThan(0);
  });

  it('sustains late-round output in both 3-round and 5-round bouts for AI and player roles, with grounded commentary only', () => {
    let sawR3Output = false;
    let sawR5Output = false;
    let fabricatedReset = false;
    let fabricatedBodyDrain = false;
    let sawGroundedReset = false;

    for (let i = 0; i < 12; i++) {
      // AI fighter uses Stockton style on side B (verifies parity with player on side A).
      const player = makeFighter({ id: 'a', name: 'Player Boxer', bg: 'boxing', seed: 1100 + i });
      const aiStockton = makeFighter({
        id: 'b',
        name: 'AI Stockton',
        bg: 'stockton-pressure',
        seed: 1200 + i,
        cardio: 88,
        composure: 82,
        fightIq: 78,
      });

      const rounds: 3 | 5 = i % 2 === 0 ? 3 : 5;
      const res = runBout(player, aiStockton, { seed: 7000 + i, scheduledRounds: rounds, planB: ['pressure', 'body-attack'] });
      const narrator = new FightNarrator(
        { id: player.id, name: player.name, lastName: 'Boxer', nickname: null },
        { id: aiStockton.id, name: aiStockton.name, lastName: 'Stockton', nickname: null },
        8000 + i
      );

      for (const r of res.rounds) {
        if (r.round === 3 && (r.statsB?.totalStrikesAttempted ?? 0) > 10) sawR3Output = true;
        if (r.round === 5 && (r.statsB?.totalStrikesAttempted ?? 0) > 10) sawR5Output = true;
      }

      for (const e of res.events) {
        const line = narrator.render(e);
        if (e.tags.includes('setback-reset')) {
          if (line && line.toLowerCase().includes('steadies between rounds')) sawGroundedReset = true;
        } else if (line && line.toLowerCase().includes('steadies between rounds')) {
          fabricatedReset = true;
        }
        if (!e.tags.includes('body-drain') && line && line.toLowerCase().includes('cumulative wear starts taxing')) {
          fabricatedBodyDrain = true;
        }
      }
    }

    expect(sawR3Output).toBe(true);
    expect(sawR5Output).toBe(true);
    expect(fabricatedReset).toBe(false);
    expect(fabricatedBodyDrain).toBe(false);
    expect(sawGroundedReset).toBe(true);
  });

  it('preserves Stockton style and 8-punch favorite combo across JSON save/load round-trip', () => {
    const f = makeFighter({ id: 'save-stk', name: 'Save Stockton', bg: 'stockton-pressure', seed: 1300 });
    const roundTripped = JSON.parse(JSON.stringify(f)) as Fighter;
    expect(roundTripped.fightingBackground).toBe('stockton-pressure');
    expect(roundTripped.movementStyle).toBe('stockton-pressure-movement');
    expect(roundTripped.favoriteCombos).toContain('stockton-eight-punch-mix');
  });
});
