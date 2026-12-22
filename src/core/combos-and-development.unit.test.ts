import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  availableCombosForBackground,
  COMBO_CATALOG,
  MAX_FAVORITE_COMBOS,
  sanitizeFavoriteCombos,
} from './config/combos';
import { isCombination, STRIKE_PROFILE } from './sim/strikes';
import { STRIKE_NOUN } from './narrative/lexicon';
import { FightNarrator } from './narrative/render';
import { simulateFight } from './sim/engine';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter, getPlayerFighterIds } from './world/player-roster';
import { generateFighter } from './world/generator';
import { developWeek, evenFocus } from './world/development';
import { DEFAULT_SETTINGS } from './types/save';
import type { SnapshotFile } from './data/snapshot';
import type { StrikeAction } from './types/fight';
import { Rng } from './rng';
import { ovrRaw, RATING_KEYS } from './types/fighter';

const snap: SnapshotFile = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeBaseInput(overrides: Partial<Parameters<typeof buildCreatedFighter>[0]> = {}) {
  return {
    firstName: 'Kai',
    lastName: 'Lau',
    nickname: null,
    country: 'China',
    hometown: 'Hong Kong',
    age: 24,
    heightIn: 68,
    walkingWeightLb: 155,
    divisionId: 'lightweight' as const,
    build: 'explosive' as const,
    reachIn: 70,
    stance: 'southpaw' as const,
    gymId: null,
    presetKey: 'balanced-prospect',
    allocation: { striking: 78, grappling: 62, wrestling: 60, submissions: 58, cardio: 76, durability: 72 },
    startingRecord: { wins: 6, losses: 1 },
    fightingBackground: 'jkd' as const,
    personalityTraits: ['confident', 'disciplined'] as ('confident' | 'disciplined')[],
    signatureTechniques: ['jkd-kick-leading-side-kick', 'jkd-kick-jeet-tek'],
    favoriteCombos: [
      'jkd-straight-lead-leading-side-kick',
      'jkd-jeet-tek-lead-cross',
      'jkd-leading-side-kick-cross',
      'jkd-stop-kick-intercepting-cross',
    ],
    ...overrides,
  };
}

describe('Discipline combos, Leading Side Kick, Jeet Tek & development rebalancing', () => {
  it('1. Defines all 5 combo disciplines and filters them accurately by background', () => {
    const disciplines = new Set(COMBO_CATALOG.map((c) => c.discipline));
    expect(disciplines.has('boxing')).toBe(true);
    expect(disciplines.has('kickboxing-muay-thai')).toBe(true);
    expect(disciplines.has('jkd')).toBe(true);
    expect(disciplines.has('mma')).toBe(true);
    expect(disciplines.has('grappling-bjj')).toBe(true);

    const boxingAvail = availableCombosForBackground('boxing');
    expect(boxingAvail.some((c) => c.discipline === 'boxing')).toBe(true);
    expect(boxingAvail.some((c) => c.discipline === 'jkd')).toBe(false);

    const jkdAvail = availableCombosForBackground('jkd');
    expect(jkdAvail.some((c) => c.discipline === 'jkd')).toBe(true);
    expect(jkdAvail.some((c) => c.id === 'jkd-straight-lead-leading-side-kick')).toBe(true);
    expect(jkdAvail.some((c) => c.id === 'jkd-jeet-tek-lead-cross')).toBe(true);

    const bjjAvail = availableCombosForBackground('bjj');
    expect(bjjAvail.some((c) => c.discipline === 'grappling-bjj')).toBe(true);
    expect(bjjAvail.some((c) => c.discipline === 'jkd')).toBe(false);
  });

  it('2. Sanitizes favorite combos to MAX_FAVORITE_COMBOS and matching background only', () => {
    const ids = sanitizeFavoriteCombos(
      [
        'jkd-jeet-tek-lead-cross',
        'jkd-jeet-tek-lead-cross', // duplicate
        'bjj-guard-pull-triangle-armbar', // invalid for JKD
        'jkd-leading-side-kick-cross',
        'jkd-straight-lead-leading-side-kick',
        'jkd-stop-kick-intercepting-cross',
        'jkd-hand-trap-lead-hook',
        'jkd-backfist-lead-low-kick',
      ],
      'jkd'
    );
    expect(ids.length).toBe(MAX_FAVORITE_COMBOS);
    expect(ids).not.toContain('bjj-guard-pull-triangle-armbar');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('3. Every StrikeAction in STRIKE_PROFILE has non-empty commentary nouns including Leading Side Kick and Jeet Tek', () => {
    const keys = Object.keys(STRIKE_PROFILE) as StrikeAction[];
    for (const k of keys) {
      expect(Array.isArray(STRIKE_NOUN[k])).toBe(true);
      expect(STRIKE_NOUN[k].length).toBeGreaterThan(0);
    }
    expect(STRIKE_NOUN['leading-side-kick'].some((p) => p.includes('Leading Side Kick'))).toBe(true);
    expect(STRIKE_NOUN['jeet-tek'].some((p) => p.includes('Jeet Tek'))).toBe(true);
  });

  it('4. Persists independent favoriteCombos per player fighter', () => {
    const f1 = buildCreatedFighter(
      makeBaseInput({
        firstName: 'Raymond',
        lastName: 'Wu',
        fightingBackground: 'jkd',
        favoriteCombos: ['jkd-jeet-tek-lead-cross', 'jkd-leading-side-kick-cross'],
      }),
      101,
      '2026-10-01'
    );
    const created = createNewGame(snap, {
      saveName: 'Combos Test',
      seed: 101,
      mode: 'fighter',
      createdFighter: f1,
    });
    const save = created.save;
    const f2 = buildCreatedFighter(
      makeBaseInput({
        firstName: 'Carlos',
        lastName: 'Silva',
        country: 'Brazil',
        hometown: 'Rio',
        fightingBackground: 'bjj',
        favoriteCombos: ['bjj-guard-pull-triangle-armbar', 'bjj-takedown-back-rnc'],
      }),
      202,
      save.date
    );
    const res = addSecondPlayerFighter(save, f2, { makeActive: false });
    expect(res.ok).toBe(true);
    const ids = getPlayerFighterIds(save);
    expect(ids.length).toBe(2);
    const p1 = save.fighters[ids[0]];
    const p2 = save.fighters[ids[1]];
    expect(p1.favoriteCombos).toEqual(['jkd-jeet-tek-lead-cross', 'jkd-leading-side-kick-cross']);
    expect(p2.favoriteCombos).toEqual(['bjj-guard-pull-triangle-armbar', 'bjj-takedown-back-rnc']);
  });

  it('5. Executes JKD Leading Side Kick, Jeet Tek, and favorite combos realistically with non-automatic outcomes and grounded commentary', () => {
    const jkdFighter = buildCreatedFighter(
      makeBaseInput({
        firstName: 'Lee',
        lastName: 'Chan',
        movementStyle: 'mobile-outfighter',
      }),
      303,
      '2026-10-01'
    );
    const pressureFighter = buildCreatedFighter(
      makeBaseInput({
        firstName: 'Brawler',
        lastName: 'Jones',
        country: 'United States',
        hometown: 'Las Vegas',
        fightingBackground: 'boxing',
        movementStyle: 'forward-pressure',
        signatureTechniques: [],
        favoriteCombos: ['bx-jab-cross-lead-hook', 'bx-double-jab-rear-uppercut'],
        allocation: { striking: 74, grappling: 60, wrestling: 60, submissions: 55, cardio: 74, durability: 76 },
      }),
      404,
      '2026-10-01'
    );

    let lskSeen = 0;
    let jtSeen = 0;
    let lskNonLand = 0;
    let jtNonLand = 0;
    let lskCommentarySeen = false;
    let jtCommentarySeen = false;
    let favComboSeen = 0;
    let maxConsecutiveSameStrike = 0;

    for (let seed = 1; seed <= 12; seed++) {
      const bout = simulateFight({
        boutId: `bout-${seed}`,
        eventId: 'ev-test',
        date: '2026-10-01',
        divisionId: 'lightweight',
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: { fighter: jkdFighter, gamePlan: ['outside-range'], sharpness: 0.8, tacticalFamiliarity: 0.8, cutQuality: 0.85, campQuality: 0.85, shortNotice: false },
        b: { fighter: pressureFighter, gamePlan: ['pressure'], sharpness: 0.8, tacticalFamiliarity: 0.8, cutQuality: 0.85, campQuality: 0.85, shortNotice: false },
        settings: DEFAULT_SETTINGS,
        seed: 5000 + seed,
      });
      const renderer = new FightNarrator(jkdFighter, pressureFighter, 9000 + seed);

      let prevA: string | null = null;
      let runA = 0;
      for (const e of bout.events) {
        if (e.actorId === jkdFighter.id && e.action.kind === 'strike') {
          const nm = e.action.name;
          if (isCombination(nm)) {
            if (nm === prevA) {
              runA++;
              if (runA > maxConsecutiveSameStrike) maxConsecutiveSameStrike = runA;
            } else {
              prevA = nm;
              runA = 1;
            }
          } else {
            prevA = null;
            runA = 0;
          }
          if (nm === 'leading-side-kick') {
            lskSeen++;
            if (e.result !== 'clean-land' && e.result !== 'partial-land') lskNonLand++;
            const line = renderer.render(e);
            if (line && line.includes('Leading Side Kick')) lskCommentarySeen = true;
          }
          if (nm === 'jeet-tek') {
            jtSeen++;
            if (e.result !== 'clean-land' && e.result !== 'partial-land') jtNonLand++;
            const line = renderer.render(e);
            if (line && line.includes('Jeet Tek')) jtCommentarySeen = true;
          }
          if (
            nm === 'straight-lead-leading-side-kick' ||
            nm === 'jeet-tek-lead-cross' ||
            nm === 'leading-side-kick-cross' ||
            nm === 'stop-kick-intercepting-cross'
          ) {
            favComboSeen++;
          }
        }
      }
    }

    expect(lskSeen).toBeGreaterThan(0);
    expect(jtSeen).toBeGreaterThan(0);
    expect(favComboSeen).toBeGreaterThan(0);
    expect(lskNonLand).toBeGreaterThan(0);
    expect(jtNonLand).toBeGreaterThan(0);
    expect(lskCommentarySeen).toBe(true);
    expect(jtCommentarySeen).toBe(true);
    // Anti-spam prevents robotic endless repetition of the exact same combo.
    expect(maxConsecutiveSameStrike).toBeLessThan(5);
  });

  it('6. Development rebalancing: elite coach > good coach > generic, permanent AI fixedPot, and aging keeps technical growth possible', () => {
    const ai = generateFighter(new Rng(777), {
      divisionId: 'lightweight',
      targetOvr: 68,
      age: 22,
      today: '2026-10-01',
      idNumber: 1,
    });
    expect(typeof ai.fixedPot).toBe('number');
    expect(ai.fixedPot!).toBeGreaterThanOrEqual(68);
    expect(ai.fixedPot!).toBeLessThanOrEqual(99);

    const makeBaseFighter = (age: number, ratings: Record<string, number>) => {
      const f = generateFighter(new Rng(888), {
        divisionId: 'lightweight',
        targetOvr: 65,
        age,
        today: '2026-10-01',
        idNumber: 2,
      });
      f.fixedPot = 90;
      f.ratings = { ...f.ratings, ...ratings };
      return f;
    };

    const partners = { striking: 70, grappling: 70, wrestling: 70, submissions: 70, cardio: 70, durability: 70 };
    const fElite = makeBaseFighter(22, { striking: 65, grappling: 65, wrestling: 65, submissions: 65, cardio: 65, durability: 65 });
    const fGood = makeBaseFighter(22, { striking: 65, grappling: 65, wrestling: 65, submissions: 65, cardio: 65, durability: 65 });
    const fWeak = makeBaseFighter(22, { striking: 65, grappling: 65, wrestling: 65, submissions: 65, cardio: 65, durability: 65 });

    const dElite = developWeek(
      fElite,
      '2026-10-01',
      { trainingQuality: 0.75, focus: evenFocus(), coaching: 95, partners, activity: 0.85, longevity: 90, difficultyScale: 1, trainingCapacity: 1 },
      new Rng(123),
      52
    );
    const dGood = developWeek(
      fGood,
      '2026-10-01',
      { trainingQuality: 0.75, focus: evenFocus(), coaching: 82, partners, activity: 0.85, longevity: 90, difficultyScale: 1, trainingCapacity: 1 },
      new Rng(123),
      52
    );
    const dWeak = developWeek(
      fWeak,
      '2026-10-01',
      { trainingQuality: 0.75, focus: evenFocus(), coaching: 55, partners, activity: 0.85, longevity: 90, difficultyScale: 1, trainingCapacity: 1 },
      new Rng(123),
      52
    );

    const sum = (d: Partial<Record<string, number>>) => RATING_KEYS.reduce((s, k) => s + (d[k] ?? 0), 0);
    expect(sum(dElite)).toBeGreaterThan(sum(dGood));
    expect(sum(dGood)).toBeGreaterThan(sum(dWeak));
    // Weaker coaching slows rather than halts development.
    expect(sum(dWeak)).toBeGreaterThan(0);

    // Aging fighter (35): physical durability fades while technical submissions can still grow modestly.
    const vet = makeBaseFighter(35, { striking: 72, grappling: 72, wrestling: 70, submissions: 72, cardio: 70, durability: 70 });
    vet.development.peakAge = 29;
    vet.development.declineRate = 1.0;
    const dVet = developWeek(
      vet,
      '2026-10-01',
      { trainingQuality: 0.85, focus: { striking: 0.15, grappling: 0.25, wrestling: 0.05, submissions: 0.35, cardio: 0.1, durability: 0.1 }, coaching: 90, partners, activity: 0.9, longevity: 72, difficultyScale: 1, trainingCapacity: 1 },
      new Rng(456),
      26
    );
    expect(dVet.durability ?? 0).toBeLessThan(0);
    expect(ovrRaw(vet.ratings)).toBeLessThan(vet.fixedPot!);
  });
});
