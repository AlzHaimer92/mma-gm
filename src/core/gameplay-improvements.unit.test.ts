import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import type { Fighter } from './types/fighter';
import type { FightEvent, SubmissionName } from './types/fight';
import { DEFAULT_SETTINGS } from './types/save';
import { simulateFight, type FightSimOptions } from './sim/engine';
import { submissionsAvailable, chooseAction, updateTactics } from './sim/ai';
import { resolveSubmission, resolveTakedown, SUBMISSION_LABEL, SUBMISSION_REQUIREMENTS } from './sim/resolve';
import { startingPosition, zeroDamage, freshStats, type FightState, type GroundPosition, type SideState } from './sim/state';
import { STRIKE_PROFILE, COMBINATION_ACTIONS } from './sim/strikes';
import { SUBMISSION_CATALOG, sanitizeFavoriteSubmissions, isValidSubmissionName } from './config/submissions';
import { STRIKE_NOUN, POSITION_NAME } from './narrative/lexicon';
import { FightNarrator } from './narrative/render';
import { developWeek, evenFocus } from './world/development';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter, getPlayerFighterIds } from './world/player-roster';
import { migrateSave } from './save/migrate';
import { createDefaultFighterDraft, toCreateFighterInput } from '../ui/CreateFighterForm';
import { DIVISION_BY_ID } from './config/divisions';
import { buildPlanProfile } from './sim/plan';
import { deriveSubAttributes, deriveMovementStyle } from './config/attributes';
import { deriveFighterProfile } from './world/profiles';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeCreated(name: string, ratings: Partial<Fighter['ratings']>, favSubs: SubmissionName[] = [], seed = 100): Fighter {
  const [firstName, ...rest] = name.split(' ');
  const draft = createDefaultFighterDraft({
    presetKey: 'sandbox',
    firstName,
    lastName: rest.join(' ') || 'Test',
    divisionId: 'lightweight',
    age: 25,
    favoriteSubmissions: favSubs,
  });
  draft.allocation = {
    striking: 65,
    grappling: 65,
    wrestling: 65,
    submissions: 65,
    cardio: 72,
    durability: 72,
    ...ratings,
  };
  const f = buildCreatedFighter(toCreateFighterInput(draft, null), seed, snapshot.meta.snapshotDate);
  f.favoriteSubmissions = sanitizeFavoriteSubmissions(favSubs);
  return f;
}

function makeSimOpts(
  boutId: string,
  a: FightSimOptions['a'],
  b: FightSimOptions['b'],
  seed: number
): FightSimOptions {
  return {
    boutId,
    eventId: 'ev-test',
    date: snapshot.meta.snapshotDate,
    divisionId: 'lightweight',
    scheduledRounds: 3,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 155,
    a,
    b,
    settings: DEFAULT_SETTINGS,
    seed,
  };
}

function makeSide(fighter: Fighter, idx: 0 | 1): SideState {
  return {
    idx,
    id: fighter.id,
    fighter,
    base: { ...fighter.ratings },
    tendencies: { ...fighter.tendencies },
    gamePlan: [],
    division: DIVISION_BY_ID.lightweight,
    stamina: 95,
    damage: zeroDamage(),
    stunSecondsRemaining: 0,
    knockdownsTaken: 0,
    knockdownsScored: 0,
    unansweredAgainst: 0,
    vulnerableSecondsRemaining: 0,
    reachAdvantage: 0,
    heightAdvantage: 0,
    sharpness: 80,
    tacticalFamiliarity: 60,
    experienceBonus: 0,
    nightForm: 0,
    cutPenalty: 0,
    campPenalty: 0,
    injuryEffects: [],
    composure: 70,
    powerFactor: 1,
    fatigueFactor: 1,
    plan: buildPlanProfile(fighter.tendencies, [], fighter.ratings),
    aggression: 0.7,
    paceTarget: 0.7,
    wantsGround: fighter.ratings.wrestling >= 72 || fighter.ratings.submissions >= 72,
    styleEdge: 0,
    wantsDistance: false,
    protectingLead: false,
    desperate: false,
    roundStats: freshStats(),
    fightStats: freshStats(),
    pointDeductions: 0,
    fouls: 0,
    finishedBy: null,
    sub: deriveSubAttributes(fighter),
    movementStyle: deriveMovementStyle(fighter),
    styleKey: deriveFighterProfile(fighter).primary.key,
  };
}

function makeFightState(a: Fighter, b: Fighter, ground: GroundPosition, controller: 0 | 1): FightState {
  const pos = startingPosition();
  pos.zone = 'ground';
  pos.ground = ground;
  pos.controller = controller;
  pos.heldSeconds = 6;
  return {
    a: makeSide(a, 0),
    b: makeSide(b, 1),
    position: pos,
    round: 1,
    clock: 240,
    scheduledRounds: 3,
    seq: 1,
    over: false,
    refereeTendency: 0.5,
    totalSeconds: 0,
  };
}

describe('Gameplay improvements: submissions, grappling, combos, commentary, development, and favorites', () => {
  it('excludes gi-collar-only techniques and defines full metadata for all no-gi MMA submissions', () => {
    const ids = new Set(SUBMISSION_CATALOG.map((s) => s.id));
    expect(ids.size).toBe(Object.keys(SUBMISSION_REQUIREMENTS).length);
    for (const forbidden of ['bow-and-arrow', 'baseball-bat', 'clock-choke', 'collar-choke']) {
      expect(isValidSubmissionName(forbidden)).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(SUBMISSION_REQUIREMENTS, forbidden)).toBe(false);
    }
    for (const entry of SUBMISSION_CATALOG) {
      expect(SUBMISSION_REQUIREMENTS[entry.id]).toBeTruthy();
      expect(SUBMISSION_LABEL[entry.id]).toBeTruthy();
    }
  });

  it('strictly gates submissions by legal ground position and role', () => {
    const a = makeCreated('Alice Top', { submissions: 88, grappling: 85 });
    const b = makeCreated('Bob Bottom', { submissions: 85, grappling: 82 });

    const inGuardTop = submissionsAvailable(makeFightState(a, b, 'guard', 0), makeSide(a, 0));
    expect(inGuardTop).not.toContain('rear-naked-choke');
    expect(inGuardTop).not.toContain('inside-heel-hook');
    expect(inGuardTop).not.toContain('outside-heel-hook');

    const inLeg = submissionsAvailable(makeFightState(a, b, 'leg-entanglement', 0), makeSide(a, 0));
    expect(inLeg).toContain('inside-heel-hook');
    expect(inLeg).toContain('outside-heel-hook');
    expect(inLeg).toContain('kneebar');
    expect(inLeg).not.toContain('triangle-choke');

    const inFrontHeadlock = submissionsAvailable(makeFightState(a, b, 'front-headlock', 0), makeSide(a, 0));
    expect(inFrontHeadlock).toContain('japanese-necktie');
    expect(inFrontHeadlock).toContain('guillotine');
    expect(inFrontHeadlock).toContain('darce-choke');
    expect(inFrontHeadlock).toContain('anaconda-choke');

    const inNorthSouth = submissionsAvailable(makeFightState(a, b, 'north-south', 0), makeSide(a, 0));
    expect(inNorthSouth).toContain('north-south-choke');
    expect(submissionsAvailable(makeFightState(a, b, 'north-south', 0), makeSide(b, 1))).toContain('buggy-choke');
    expect(submissionsAvailable(makeFightState(a, b, 'mount', 0), makeSide(a, 0))).toContain('s-mount-armbar');
    expect(submissionsAvailable(makeFightState(a, b, 'open-guard', 0), makeSide(b, 1))).toContain('gogoplata');
  });

  it('grapplers attempt takedowns noticeably more often than pure strikers, and strong TDD stuffs shots', () => {
    const wrestler = makeCreated('Wrestler One', { striking: 55, wrestling: 86, grappling: 80, submissions: 62 }, [], 1);
    wrestler.tendencies = { ...wrestler.tendencies, takedownEntry: 0.82, topControl: 0.8, clinch: 0.72 };
    const bjj = makeCreated('BJJ One', { striking: 54, wrestling: 70, grappling: 88, submissions: 88 }, ['triangle-choke'], 2);
    bjj.tendencies = { ...bjj.tendencies, takedownEntry: 0.65, submissionHunt: 0.88, topControl: 0.7 };
    const striker = makeCreated('Striker One', { striking: 84, wrestling: 42, grappling: 46, submissions: 38 }, [], 3);
    striker.tendencies = { ...striker.tendencies, takedownEntry: 0.14, submissionHunt: 0.1, range: 0.82 };
    const avgOpp = makeCreated('Balanced Opp', { striking: 68, wrestling: 60, grappling: 60, submissions: 55 }, [], 4);
    avgOpp.tendencies = { ...avgOpp.tendencies, takedownEntry: 0.38, submissionHunt: 0.35 };
    const antiWrestler = makeCreated('Sprawl Opp', { striking: 78, wrestling: 88, grappling: 78, submissions: 55 }, [], 5);
    antiWrestler.tendencies = { ...antiWrestler.tendencies, takedownEntry: 0.25, range: 0.75 };

    let wrestlerTds = 0;
    let bjjTds = 0;
    let strikerTds = 0;
    for (let s = 1; s <= 12; s++) {
      wrestlerTds += simulateFight(makeSimOpts(
        `w-${s}`,
        { fighter: wrestler, gamePlan: ['takedown-pressure'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: avgOpp, gamePlan: [], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        2000 + s
      )).totalsA.takedownsAttempted;
      bjjTds += simulateFight(makeSimOpts(
        `b-${s}`,
        { fighter: bjj, gamePlan: ['submission-hunting'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: avgOpp, gamePlan: [], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        3000 + s
      )).totalsA.takedownsAttempted;
      strikerTds += simulateFight(makeSimOpts(
        `s-${s}`,
        { fighter: striker, gamePlan: ['outside-range'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: avgOpp, gamePlan: [], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        4000 + s
      )).totalsA.takedownsAttempted;
    }

    expect(wrestlerTds).toBeGreaterThan(strikerTds * 2);
    expect(bjjTds).toBeGreaterThan(strikerTds);

    // Check strong TDD stuffs a large share of shots.
    let landedVsAvg = 0;
    let attVsAvg = 0;
    let landedVsSprawl = 0;
    let attVsSprawl = 0;
    for (let s = 1; s <= 12; s++) {
      const r1 = simulateFight(makeSimOpts(
        `va-${s}`,
        { fighter: wrestler, gamePlan: ['takedown-pressure'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: avgOpp, gamePlan: [], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        5000 + s
      ));
      landedVsAvg += r1.totalsA.takedownsLanded;
      attVsAvg += r1.totalsA.takedownsAttempted;
      const r2 = simulateFight(makeSimOpts(
        `vs-${s}`,
        { fighter: wrestler, gamePlan: ['takedown-pressure'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: antiWrestler, gamePlan: [], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        5000 + s
      ));
      landedVsSprawl += r2.totalsA.takedownsLanded;
      attVsSprawl += r2.totalsA.takedownsAttempted;
    }
    expect(attVsAvg).toBeGreaterThan(0);
    expect(attVsSprawl).toBeGreaterThan(0);
    expect(landedVsSprawl / attVsSprawl).toBeLessThan(landedVsAvg / attVsAvg);
  });

  it('traverses expanded ground positions including open guard, butterfly guard, north-south, and front headlock', () => {
    const g1 = makeCreated('Grappler A', { striking: 55, wrestling: 80, grappling: 84, submissions: 82 }, [], 11);
    const g2 = makeCreated('Grappler B', { striking: 55, wrestling: 78, grappling: 84, submissions: 82 }, [], 12);
    const seenPositions = new Set<string>();
    for (let s = 1; s <= 15; s++) {
      const res = simulateFight(makeSimOpts(
        `gp-${s}`,
        { fighter: g1, gamePlan: ['top-control'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        { fighter: g2, gamePlan: ['submission-hunting'], sharpness: 80, tacticalFamiliarity: 70, cutQuality: 85, campQuality: 80, shortNotice: false },
        6000 + s
      ));
      for (const e of res.events) {
        seenPositions.add(e.stateBefore);
        seenPositions.add(e.stateAfter);
      }
    }
    expect(seenPositions.has('top-open-guard') || seenPositions.has('bottom-open-guard')).toBe(true);
    expect(seenPositions.has('top-butterfly-guard') || seenPositions.has('bottom-butterfly-guard')).toBe(true);
    expect(seenPositions.has('top-north-south') || seenPositions.has('bottom-north-south')).toBe(true);
    expect(seenPositions.has('front-headlock-top') || seenPositions.has('front-headlock-bottom')).toBe(true);
  });

  it('defines all new standing combinations and renders accurate commentary without errors', () => {
    const requiredCombos = [
      'jab-cross',
      'double-jab-cross',
      'jab-cross-hook',
      'jab-low-kick',
      'jab-cross-low-kick',
      'jab-cross-high-kick',
      'jab-body-shot-head-hook',
      'hook-cross',
      'body-hook-head-hook',
      'jab-cross-uppercut',
      'lead-hook-rear-straight',
    ] as const;

    for (const c of requiredCombos) {
      expect(COMBINATION_ACTIONS).toContain(c);
      expect(STRIKE_PROFILE[c]).toBeTruthy();
      expect(STRIKE_NOUN[c].length).toBeGreaterThanOrEqual(2);
    }

    const renderer = new FightNarrator(
      { id: 'a', name: 'Alex Silva', lastName: 'Silva', nickname: null },
      { id: 'b', name: 'Sam Jones', lastName: 'Jones', nickname: null },
      999
    );

    const sampleCombo: FightEvent = {
      seq: 1,
      round: 1,
      clockSecondsRemaining: 240,
      actorId: 'a',
      defenderId: 'b',
      stateBefore: 'boxing-range',
      action: { kind: 'strike', name: 'jab-cross-low-kick' },
      target: 'leg',
      result: 'clean-land',
      stateAfter: 'boxing-range',
      damage: { ...zeroDamage(), legLeft: 5 },
      staminaCost: 2,
      scoreImpact: 2,
      importance: 'notable',
      tags: ['distance', 'angle-exit'],
    };
    const comboLine = renderer.render(sampleCombo);
    expect(comboLine).toBeTruthy();
    expect(comboLine).toMatch(/angles out/i);

    const interruptedLine = renderer.render({
      ...sampleCombo,
      seq: 2,
      result: 'blocked',
      tags: ['distance', 'combo-interrupted'],
    });
    expect(interruptedLine).toMatch(/interrupts/i);

    const chainedSubLine = renderer.render({
      ...sampleCombo,
      seq: 3,
      stateBefore: 'bottom-guard',
      stateAfter: 'bottom-guard',
      action: { kind: 'submission', name: 'omoplata', stage: 'entry' },
      result: 'completed',
      tags: ['submission', 'chain', 'entry-secured'],
    });
    expect(chainedSubLine).toMatch(/chains|pivot straight into|transitions directly into|turns the failed attack/i);
    expect(chainedSubLine).toMatch(/omoplata/i);

    // Every position has a readable commentary label.
    for (const [k, label] of Object.entries(POSITION_NAME)) {
      expect(label.length, k).toBeGreaterThan(2);
    }
  });

  it('supports realistic submission chaining bounded to max depth 1', () => {
    const a = makeCreated('Chain Master', { submissions: 92, grappling: 90, cardio: 90 }, ['armbar', 'omoplata'], 21);
    const b = makeCreated('Defender', { submissions: 78, grappling: 78, cardio: 80 }, [], 22);
    let sawChain = false;
    for (let s = 1; s <= 120; s++) {
      const st = makeFightState(a, b, 'guard', 1);
      const events: FightEvent[] = [];
      resolveSubmission(
        { st, rng: new Rng(7000 + s), push: (e) => events.push({ ...e, seq: events.length + 1 }) },
        st.a,
        { action: { kind: 'submission', name: 'triangle-choke', stage: 'entry' }, power: 0.75 }
      );
      if (events.some((e) => e.tags.includes('chain'))) sawChain = true;
      expect(events.filter((e) => e.tags.includes('chain') && e.action.kind === 'submission' && e.action.stage === 'entry').length).toBeLessThanOrEqual(1);
    }
    expect(sawChain).toBe(true);
  });

  it('slows fighter development modestly while keeping prospect > veteran > declining progression', () => {
    const makeDevFighter = (age: number) => {
      const f = makeCreated(`Dev ${age}`, { striking: 62, grappling: 62, wrestling: 62, submissions: 62, cardio: 62, durability: 62 }, [], age);
      const year = Number(snapshot.meta.snapshotDate.slice(0, 4)) - age;
      f.birthDate = `${year}${snapshot.meta.snapshotDate.slice(4)}`;
      f.ageAtSnapshot = age;
      f.development.hiddenCeiling = 88;
      f.development.peakAge = 29.5;
      f.development.growthRate = 1.0;
      f.development.coachability = 1.0;
      return f;
    };

    const prospect = makeDevFighter(20);
    const veteran = makeDevFighter(28);
    const declining = makeDevFighter(35);

    const input = {
      trainingQuality: 0.9,
      focus: evenFocus(),
      coaching: 75,
      partners: { striking: 70, grappling: 70, wrestling: 70, submissions: 70, cardio: 70, durability: 70 },
      activity: 0.85,
      longevity: 92,
      difficultyScale: 1,
      trainingCapacity: 1,
    };

    const avgGain = (f: Fighter) => {
      let sum = 0;
      for (let i = 0; i < 40; i++) {
        const d = developWeek(f, snapshot.meta.snapshotDate, input, new Rng(9000 + i), 1);
        sum += Object.values(d).reduce((s, v) => s + (v ?? 0), 0) / 6;
      }
      return sum / 40;
    };

    const gProspect = avgGain(prospect);
    const gVeteran = avgGain(veteran);
    const gDeclining = avgGain(declining);

    // Meaningful growth for young prospects, but slower than the old ~0.06+ weekly baseline.
    expect(gProspect).toBeGreaterThan(0.01);
    expect(gProspect).toBeLessThan(0.065);
    expect(gProspect).toBeGreaterThan(gVeteran);
    expect(gVeteran).toBeGreaterThan(gDeclining);
  });

  it('persists favorite submissions through fighter creation, dual-fighter save, migration, and guides AI choice', () => {
    const d1 = createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Fav',
      lastName: 'One',
      favoriteSubmissions: ['inside-heel-hook', 'darce-choke'],
    });
    const d2 = createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Fav',
      lastName: 'Two',
      favoriteSubmissions: ['omoplata', 'gogoplata'],
    });
    const f1Built = buildCreatedFighter(toCreateFighterInput(d1, null), 101, snapshot.meta.snapshotDate);
    const f2Built = buildCreatedFighter(toCreateFighterInput(d2, null), 202, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, { saveName: 'Fav Test', mode: 'fighter', seed: 101, createdFighter: f1Built });
    expect(addSecondPlayerFighter(save, f2Built).ok).toBe(true);
    const [f1Id, f2Id] = getPlayerFighterIds(save);

    expect(save.fighters[f1Id].favoriteSubmissions).toEqual(['inside-heel-hook', 'darce-choke']);
    expect(save.fighters[f2Id].favoriteSubmissions).toEqual(['omoplata', 'gogoplata']);

    // Old save missing favoriteSubmissions migrates cleanly with [].
    const raw = JSON.parse(JSON.stringify(save));
    delete raw.fighters[f1Id].favoriteSubmissions;
    const migrated = migrateSave(raw);
    expect(migrated.fighters[f1Id].favoriteSubmissions).toEqual([]);
    expect(migrated.fighters[f2Id].favoriteSubmissions).toEqual(['omoplata', 'gogoplata']);

    // AI strongly favors a fighter's favorite submission from a legal position (guard bottom).
    const favTri = makeCreated('Fav Triangle', { submissions: 82, grappling: 80 }, ['triangle-choke'], 31);
    const favOmo = makeCreated('Fav Omoplata', { submissions: 82, grappling: 80 }, ['omoplata'], 32);
    const top = makeCreated('Top Guy', { submissions: 60, grappling: 70 }, [], 33);

    let triCount = 0;
    let omoCount = 0;
    for (let s = 1; s <= 400; s++) {
      const st1 = makeFightState(favTri, top, 'guard', 1);
      updateTactics(st1, st1.a, new Rng(s));
      const dec1 = chooseAction(st1, st1.a, new Rng(1000 + s));
      if (dec1.action.kind === 'submission' && dec1.action.name === 'omoplata') triCount++;

      const st2 = makeFightState(favOmo, top, 'guard', 1);
      updateTactics(st2, st2.a, new Rng(s));
      const dec2 = chooseAction(st2, st2.a, new Rng(1000 + s));
      if (dec2.action.kind === 'submission' && dec2.action.name === 'omoplata') omoCount++;
    }
    expect(omoCount).toBeGreaterThan(triCount);
  });

  it('supports BJJ guard pulls without inflating takedownsLanded and triggers multi-path chain wrestling capped at depth 1', () => {
    const bjj = makeCreated('BJJ Ace', { striking: 55, wrestling: 62, grappling: 86, submissions: 90 }, ['triangle-choke', 'omoplata'], 41);
    bjj.tendencies = { ...bjj.tendencies, takedownEntry: 0.65, submissionHunt: 0.9 };
    const wrestler = makeCreated('Chain Wrestler', { striking: 58, wrestling: 90, grappling: 82, submissions: 58 }, [], 42);
    wrestler.tendencies = { ...wrestler.tendencies, takedownEntry: 0.85, topControl: 0.8 };
    const opp = makeCreated('Stout Def', { striking: 72, wrestling: 84, grappling: 74, submissions: 55 }, [], 43);

    // Guard pull lands in bottom guard without bumping takedownsLanded.
    let pulledCount = 0;
    let deniedCount = 0;
    for (let s = 1; s <= 40; s++) {
      const pos = startingPosition();
      pos.zone = 'clinch';
      pos.clinchKind = 'open';
      pos.controller = 0;
      const st: FightState = {
        a: makeSide(bjj, 0),
        b: makeSide(opp, 1),
        position: pos,
        round: 1,
        clock: 240,
        scheduledRounds: 3,
        seq: 1,
        over: false,
        refereeTendency: 0.5,
        totalSeconds: 0,
      };
      const events: FightEvent[] = [];
      resolveTakedown(
        { st, rng: new Rng(8100 + s), push: (e) => events.push({ ...e, seq: events.length + 1 }) },
        st.a,
        { action: { kind: 'wrestle', name: 'guard-pull' }, power: 0.7 }
      );
      expect(st.a.fightStats.takedownsLanded).toBe(0);
      const ev = events[0];
      if (ev.result === 'completed') {
        pulledCount++;
        expect(['bottom-guard', 'bottom-open-guard', 'bottom-butterfly-guard', 'bottom-half-guard']).toContain(ev.stateAfter);
        expect(st.position.controller).toBe(1);
      } else {
        deniedCount++;
        expect(ev.tags).toContain('guard-pull-denied');
      }
    }
    expect(pulledCount).toBeGreaterThan(0);
    expect(deniedCount).toBeGreaterThan(0);

    // Chain wrestling triggers from double-leg, single-leg, and body-lock, never exceeding depth 1.
    const chainTags = new Set<string>();
    for (const startTd of ['double-leg', 'single-leg', 'body-lock'] as const) {
      for (let s = 1; s <= 120; s++) {
        const pos = startingPosition();
        pos.zone = startTd === 'body-lock' ? 'clinch' : 'standing';
        pos.range = 'boxing';
        pos.clinchKind = 'open';
        pos.controller = 0;
        const st: FightState = {
          a: makeSide(wrestler, 0),
          b: makeSide(opp, 1),
          position: pos,
          round: 1,
          clock: 240,
          scheduledRounds: 3,
          seq: 1,
          over: false,
          refereeTendency: 0.5,
          totalSeconds: 0,
        };
        const events: FightEvent[] = [];
        resolveTakedown(
          { st, rng: new Rng(8500 + s), push: (e) => events.push({ ...e, seq: events.length + 1 }) },
          st.a,
          { action: { kind: 'wrestle', name: startTd }, power: 0.75 }
        );
        expect(events.filter((e) => e.tags.includes('chain-wrestling')).length).toBeLessThanOrEqual(1);
        for (const e of events) {
          for (const t of e.tags) {
            if (t.startsWith('chain-')) chainTags.add(t);
          }
        }
      }
    }
    expect(chainTags.has('chain-double-to-single')).toBe(true);
    expect(chainTags.has('chain-single-to-body-lock') || chainTags.has('chain-single-to-trip')).toBe(true);
    expect(chainTags.has('chain-body-lock-to-trip')).toBe(true);
  });

  it('renders distinct, position-accurate commentary for throws, trips, guard pulls, chain wrestling, counters, and submission families', () => {
    const renderer = new FightNarrator(
      { id: 'a', name: 'Carlos Mendes', lastName: 'Mendes', nickname: null },
      { id: 'b', name: 'Liam Brooks', lastName: 'Brooks', nickname: null },
      2026
    );
    const base = {
      seq: 1,
      round: 1,
      clockSecondsRemaining: 220,
      actorId: 'a',
      defenderId: 'b',
      damage: zeroDamage(),
      staminaCost: 2,
      scoreImpact: 2,
      importance: 'notable' as const,
    };

    const guardPullLine = renderer.render({
      ...base,
      stateBefore: 'open-clinch',
      stateAfter: 'bottom-open-guard',
      action: { kind: 'wrestle', name: 'guard-pull' },
      result: 'completed',
      tags: ['guard-pull'],
    });
    expect(guardPullLine).toMatch(/open guard/i);

    const throwLine = renderer.render({
      ...base,
      seq: 2,
      stateBefore: 'open-clinch',
      stateAfter: 'top-side-control',
      action: { kind: 'wrestle', name: 'hip-throw' },
      result: 'completed',
      tags: ['takedown-attempt', 'takedown', 'throw'],
    });
    expect(throwLine).toMatch(/side control/i);
    expect(throwLine).toMatch(/hip throw|judo toss/i);

    const cageLine = renderer.render({
      ...base,
      seq: 3,
      stateBefore: 'fence-clinch',
      stateAfter: 'top-half-guard',
      action: { kind: 'wrestle', name: 'fence-takedown' },
      result: 'completed',
      tags: ['takedown-attempt', 'takedown', 'cage'],
    });
    expect(cageLine).toMatch(/fence|cage/i);

    const chainLine = renderer.render({
      ...base,
      seq: 4,
      stateBefore: 'boxing-range',
      stateAfter: 'open-clinch',
      action: { kind: 'wrestle', name: 'single-leg' },
      result: 'stuffed',
      tags: ['takedown-attempt', 'stuffed', 'chain-single-to-body-lock'],
    });
    expect(chainLine).toMatch(/body lock/i);

    const subLines = [
      renderer.render({
        ...base,
        seq: 5,
        stateBefore: 'bottom-open-guard',
        stateAfter: 'bottom-open-guard',
        action: { kind: 'submission', name: 'darce-choke', stage: 'entry' },
        result: 'completed',
        tags: ['submission', 'entry-secured'],
      }),
      renderer.render({
        ...base,
        seq: 6,
        stateBefore: 'top-mount',
        stateAfter: 'top-mount',
        action: { kind: 'submission', name: 's-mount-armbar', stage: 'entry' },
        result: 'completed',
        tags: ['submission', 'entry-secured'],
      }),
      renderer.render({
        ...base,
        seq: 7,
        stateBefore: 'bottom-guard',
        stateAfter: 'bottom-guard',
        action: { kind: 'submission', name: 'omoplata', stage: 'entry' },
        result: 'completed',
        tags: ['submission', 'entry-secured'],
      }),
      renderer.render({
        ...base,
        seq: 8,
        stateBefore: 'leg-entanglement',
        stateAfter: 'leg-entanglement',
        action: { kind: 'submission', name: 'inside-heel-hook', stage: 'entry' },
        result: 'completed',
        tags: ['submission', 'entry-secured'],
      }),
    ];
    expect(subLines[0]).toMatch(/from open guard/i);
    expect(subLines[1]).toMatch(/from mount/i);
    expect(subLines[2]).toMatch(/from closed guard/i);
    expect(subLines[3]).toMatch(/from a leg entanglement/i);
    // All four distinct submission family lines are unique.
    expect(new Set(subLines).size).toBe(4);

    // Repeated striking combos produce varied wording rather than repeating verbatim.
    const comboLines = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const line = renderer.render({
        ...base,
        seq: 20 + i,
        stateBefore: 'kick-range',
        stateAfter: 'kick-range',
        action: { kind: 'strike', name: 'jab-cross-high-kick' },
        target: 'head',
        result: 'clean-land',
        tags: ['distance'],
      });
      if (line) comboLines.add(line);
    }
    expect(comboLines.size).toBeGreaterThanOrEqual(3);

    const counterLine = renderer.render({
      ...base,
      seq: 30,
      stateBefore: 'boxing-range',
      stateAfter: 'boxing-range',
      action: { kind: 'strike', name: 'hook' },
      target: 'head',
      result: 'clean-land',
      tags: ['distance', 'counter'],
    });
    expect(counterLine).toMatch(/counter|coming in|timing|exchange/i);
  });
});
