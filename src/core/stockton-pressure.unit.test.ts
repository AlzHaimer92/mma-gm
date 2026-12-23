import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  allocateForBackground,
  BACKGROUND_BY_ID,
  signatureBonusForAction,
  signaturesForBackground,
} from './config/backgrounds';
import { deriveMovementStyle, deriveSubAttributes, MOVEMENT_STYLE_META } from './config/attributes';
import { availableCombosForBackground, COMBO_BY_ID, sanitizeFavoriteCombos } from './config/combos';
import {
  ensureGymLocationsAndNickDiazAcademy,
  NICK_DIAZ_ACADEMY_ID,
  REAL_HIREABLE_COACHES,
} from './data/real-gyms-coaches';
import { availablePersonalCoaches, COACH_SPECIALTY_LABEL, personalCoachModifiers } from './world/personal-coach';
import { gymDisciplineRatings, gymSpecializationBonus } from './world/gyms';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { RATING_KEYS, type Fighter } from './types/fighter';
import type { SnapshotFile } from './data/snapshot';
import { simulateFight } from './sim/engine';
import { FightNarrator } from './narrative/render';
import { DEFAULT_SETTINGS } from './types/save';
import { updateDraftBackground, createDefaultFighterDraft } from '../ui/CreateFighterForm';

function loadSnapshot(): SnapshotFile {
  const raw = readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8');
  return JSON.parse(raw) as SnapshotFile;
}

function makeFighter(
  id: string,
  name: string,
  bg: 'stockton-pressure' | 'jkd' | 'wrestling' | 'kickboxing',
  seed: number,
  budget = 408
): Fighter {
  const snapshot = loadSnapshot();
  const alloc = allocateForBackground(bg, budget);
  const f = buildCreatedFighter(
    {
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1] ?? 'Fighter',
      nickname: '',
      country: 'United States',
      hometown: 'Stockton',
      age: 26,
      heightIn: 72,
      walkingWeightLb: 170,
      divisionId: 'lightweight',
      build: 'balanced',
      reachIn: 76,
      stance: 'southpaw',
      gymId: 'nick-diaz-academy',
      presetKey: 'balanced-prospect',
      allocation: alloc,
      startingRecord: { wins: 8, losses: 1 },
      fightingBackground: bg,
      personalityTraits: ['calm', 'disciplined', 'fearless'],
      signatureTechniques:
        bg === 'stockton-pressure'
          ? ['sig-stockton-slap', 'stk-repeated-straights', 'sig-triangle']
          : bg === 'jkd'
            ? ['jkd-kick-leading-side-kick', 'jkd-kick-jeet-tek']
            : [],
      favoriteCombos:
        bg === 'stockton-pressure'
          ? ['stockton-jab-cross-jab-cross', 'stockton-jab-body-cross-head-hook', 'bjj-takedown-back-rnc']
          : [],
    },
    seed,
    snapshot.meta.snapshotDate
  );
  f.id = id;
  f.name = name;
  f.movementStyle = deriveMovementStyle({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: bg,
    stance: 'orthodox',
  });
  f.subAttributes = deriveSubAttributes({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: bg,
    stance: 'orthodox',
    ageAtSnapshot: 26,
  });
  return f;
}

describe('Stockton Pressure Fighting - base art, movement, combos & signature move', () => {
  it('registers stockton-pressure cleanly with fixed budget and Stockton Pressure Movement default', () => {
    const bg = BACKGROUND_BY_ID['stockton-pressure'];
    expect(bg).toBeDefined();
    expect(bg.label).toBe('Stockton Pressure Fighting');

    const alloc = allocateForBackground('stockton-pressure', 360);
    const total = RATING_KEYS.reduce((s, k) => s + alloc[k], 0);
    expect(total).toBe(360);
    expect(alloc.cardio).toBeGreaterThan(alloc.wrestling);
    expect(alloc.striking).toBeGreaterThan(alloc.wrestling);
    expect(alloc.submissions).toBeGreaterThan(alloc.wrestling);

    const draft = createDefaultFighterDraft({ firstName: 'Nick', lastName: 'Prospect' });
    const switched = updateDraftBackground(draft, 'stockton-pressure', true);
    expect(switched.fightingBackground).toBe('stockton-pressure');
    expect(switched.movementStyle).toBe('stockton-pressure-movement');
    expect(MOVEMENT_STYLE_META['stockton-pressure-movement'].aiBias.pressure).toBeGreaterThan(0.2);

    const subs = deriveSubAttributes({
      id: 'stk-test',
      ratings: alloc,
      fightingBackground: 'stockton-pressure',
    });
    expect(subs.composure).toBeGreaterThanOrEqual(45);
  });

  it('provides Stockton combos, BJJ reuse, and Stockton Slap signature bonus in valid positions', () => {
    const combos = availableCombosForBackground('stockton-pressure').map((c) => c.id);
    expect(combos).toContain('stockton-jab-cross-jab-cross');
    expect(combos).toContain('stockton-double-jab-cross-hook');
    expect(combos).toContain('stockton-jab-body-cross-head-hook');
    expect(combos).toContain('stockton-body-hook-head-hook-cross');
    expect(combos).toContain('stockton-jab-cross-body-hook-head-hook');
    expect(combos).toContain('stockton-long-boxing-clinch');
    expect(combos).toContain('stockton-body-punches-takedown');
    expect(combos).toContain('bjj-takedown-back-rnc');

    expect(sanitizeFavoriteCombos(['stockton-jab-cross-jab-cross', 'bjj-takedown-back-rnc'], 'stockton-pressure')).toEqual([
      'stockton-jab-cross-jab-cross',
      'bjj-takedown-back-rnc',
    ]);
    expect(COMBO_BY_ID['stockton-jab-cross-jab-cross'].strikeAction).toBe('jab-cross-jab-cross');

    const sigs = signaturesForBackground('stockton-pressure').map((s) => s.id);
    expect(sigs).toContain('sig-stockton-slap');
    expect(signatureBonusForAction(['sig-stockton-slap'], 'stockton-slap', 'boxing-range')).not.toBeNull();
    expect(signatureBonusForAction(['sig-stockton-slap'], 'stockton-slap', 'pocket')).not.toBeNull();
    expect(signatureBonusForAction(['sig-stockton-slap'], 'stockton-slap', 'open-clinch')).not.toBeNull();
    expect(signatureBonusForAction(['sig-stockton-slap'], 'stockton-slap', 'long-range')).toBeNull();
  });
});

describe('Stockton Pressure Fighting - Nate Diaz coach & Nick Diaz Academy gym (no duplicates)', () => {
  it('updates existing Nate Diaz coach & Nick Diaz Academy without creating duplicates', () => {
    const snapshot = loadSnapshot();
    const save = createNewGame(snapshot, {
      mode: 'fighter',
      saveName: 'Stockton Save',
      seed: 424242,
      settings: { difficulty: 'normal' },
      createdFighter: buildCreatedFighter(
        {
          firstName: 'Nate',
          lastName: 'Student',
          nickname: '',
          country: 'United States',
          hometown: 'Stockton',
          age: 24,
          heightIn: 72,
          walkingWeightLb: 170,
          divisionId: 'lightweight',
          build: 'balanced',
          reachIn: 75,
          stance: 'southpaw',
          gymId: 'nick-diaz-academy',
          presetKey: 'prospect',
          allocation: allocateForBackground('stockton-pressure', 360),
          startingRecord: { wins: 3, losses: 0 },
          fightingBackground: 'stockton-pressure',
          personalityTraits: ['calm', 'fearless'],
          signatureTechniques: ['sig-stockton-slap'],
        },
        424242,
        snapshot.meta.snapshotDate
      ),
    }).save;

    // Re-running migration/ensure must not duplicate gyms or staff.
    ensureGymLocationsAndNickDiazAcademy(save);

    const nateEntries = REAL_HIREABLE_COACHES.filter((c) => c.name === 'Nate Diaz');
    expect(nateEntries).toHaveLength(1);
    expect(nateEntries[0].specialty).toBe('stockton-pressure');
    expect(COACH_SPECIALTY_LABEL['stockton-pressure']).toBe('Stockton Pressure Fighting Specialist');
    expect(REAL_HIREABLE_COACHES.filter((c) => c.name === 'Nick Diaz')).toHaveLength(0);

    const pool = availablePersonalCoaches(save);
    const nate = pool.find((c) => c.id === 'pcoach-nate-diaz')!;
    expect(nate).toBeDefined();

    const f = save.fighters[save.player.fighterId!];
    f.personalCoach = { ...nate, synergy: 75, monthsTogether: 8 };
    expect(personalCoachModifiers(f, 'striking').developmentMult).toBeGreaterThan(1.05);
    expect(personalCoachModifiers(f, 'cardio').developmentMult).toBeGreaterThan(1.05);
    expect(personalCoachModifiers(f, 'durability').developmentMult).toBeGreaterThan(1.05);
    expect(personalCoachModifiers(f, 'submissions').developmentMult).toBeGreaterThan(1.05);
    expect(personalCoachModifiers(f, 'striking').developmentMult).toBeGreaterThan(
      personalCoachModifiers(f, 'wrestling').developmentMult
    );

    const ndaGyms = Object.values(save.gyms).filter((g) => /nick diaz academy/i.test(g.name));
    expect(ndaGyms).toHaveLength(1);
    const nda = save.gyms[NICK_DIAZ_ACADEMY_ID];
    expect(nda.specializations).toContain('striking');
    expect(nda.specializations).toContain('cardio');
    expect(nda.specializations).toContain('durability');
    expect(nda.specializations).toContain('submissions');
    expect(nda.reputation).toBeGreaterThanOrEqual(85);
    expect(f.gymId).toBe(NICK_DIAZ_ACADEMY_ID);

    const ratings = gymDisciplineRatings(save, nda);
    expect(ratings.stocktonPressure).toBeGreaterThanOrEqual(90);
    expect(gymSpecializationBonus(save, nda, 'cardio')).toBeGreaterThan(1.1);
    expect(gymSpecializationBonus(save, nda, 'submissions')).toBeGreaterThan(1.1);
  });
});

describe('Stockton Pressure Fighting - simulation, Stockton Slap, counterplay & grounded commentary', () => {
  it('throws Stockton combos and occasional non-spammed Stockton Slaps, with grounded commentary only', () => {
    let totalCombos = 0;
    let totalSlaps = 0;
    let maxSlapsInBout = 0;
    let stocktonLosses = 0;
    let commentarySawSlapOnRealEvent = false;
    let commentaryFabricatedSlap = false;
    let commentarySawStocktonMove = false;
    let commentarySawJkdMove = false;

    for (let i = 0; i < 18; i++) {
      const stockton = makeFighter('a', 'Stockton Fighter', 'stockton-pressure', 1000 + i, 408);
      const opp = makeFighter('b', 'Dragon Striker', i % 3 === 0 ? 'wrestling' : 'jkd', 2000 + i, 408);
      const res = simulateFight({
        boutId: `stk-bout-${i}`,
        eventId: 'evt-test',
        date: '2026-10-01',
        divisionId: 'lightweight',
        scheduledRounds: 5,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: {
          fighter: stockton,
          gamePlan: ['pressure'],
          sharpness: 80,
          tacticalFamiliarity: 80,
          cutQuality: 85,
          campQuality: 80,
          shortNotice: false,
        },
        b: {
          fighter: opp,
          gamePlan: [i % 3 === 0 ? 'body-attack' : 'counter'],
          sharpness: 80,
          tacticalFamiliarity: 80,
          cutQuality: 85,
          campQuality: 80,
          shortNotice: false,
        },
        settings: DEFAULT_SETTINGS,
        seed: 9000 + i,
      });
      if (res.winnerId === 'b') stocktonLosses += 1;

      let slapsThisBout = 0;
      const narrator = new FightNarrator(
        { id: stockton.id, name: stockton.name, lastName: 'Fighter', nickname: null },
        { id: opp.id, name: opp.name, lastName: 'Striker', nickname: null },
        500 + i
      );
      for (const ev of res.events) {
        const line = narrator.render(ev);
        if (ev.action.kind === 'strike' && ev.action.name === 'stockton-slap') {
          slapsThisBout += 1;
          totalSlaps += 1;
          if (line && line.toLowerCase().includes('stockton slap')) commentarySawSlapOnRealEvent = true;
        } else if (line && line.toLowerCase().includes('stockton slap')) {
          commentaryFabricatedSlap = true;
        }
        if (
          ev.action.kind === 'strike' &&
          (ev.action.name === 'jab-cross-jab-cross' ||
            ev.action.name === 'double-jab-cross-hook' ||
            ev.action.name === 'jab-body-cross-head-hook' ||
            ev.action.name === 'body-hook-head-hook-cross' ||
            ev.action.name === 'jab-cross-body-hook-head-hook')
        ) {
          totalCombos += 1;
        }
        if (ev.tags.includes('stockton-march') || ev.tags.includes('cage-walkdown')) {
          if (line && (line.toLowerCase().includes('forward pressure') || line.toLowerCase().includes('fence'))) {
            commentarySawStocktonMove = true;
          }
        }
        if (ev.tags.includes('jkd-angle-control')) {
          if (line && (line.toLowerCase().includes('intercepting') || line.toLowerCase().includes('center line') || line.toLowerCase().includes('angle'))) {
            commentarySawJkdMove = true;
          }
        }
      }
      if (slapsThisBout > maxSlapsInBout) maxSlapsInBout = slapsThisBout;
    }

    expect(totalCombos).toBeGreaterThan(20);
    expect(totalSlaps).toBeGreaterThan(0);
    expect(maxSlapsInBout).toBeLessThanOrEqual(20);
    expect(commentaryFabricatedSlap).toBe(false);
    expect(commentarySawSlapOnRealEvent).toBe(true);
    expect(commentarySawStocktonMove).toBe(true);
    expect(commentarySawJkdMove).toBe(true);
    // Stockton fighters are tough but NOT invulnerable.
    expect(stocktonLosses).toBeGreaterThan(0);
  });
});
