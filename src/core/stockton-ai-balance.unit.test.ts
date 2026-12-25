import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { allocateForBackground } from './config/backgrounds';
import { deriveMovementStyle, deriveSubAttributes } from './config/attributes';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { FightSimulator, simulateFight } from './sim/engine';
import { FightNarrator } from './narrative/render';
import { DEFAULT_SETTINGS } from './types/save';
import type { SnapshotFile } from './data/snapshot';
import type { Fighter } from './types/fighter';
import type { GamePlanKey } from './types/world';

function loadSnapshot(): SnapshotFile {
  const raw = readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8');
  return JSON.parse(raw) as SnapshotFile;
}

function makeFighter(opts: {
  id: string;
  name: string;
  bg: 'stockton-pressure' | 'boxing' | 'wrestling' | 'bjj';
  seed: number;
  budget?: number;
  striking?: number;
  submissions?: number;
  grappling?: number;
  wrestling?: number;
  cardio?: number;
}): Fighter {
  const snapshot = loadSnapshot();
  const alloc = allocateForBackground(opts.bg, opts.budget ?? 414);
  if (opts.striking !== undefined) alloc.striking = opts.striking;
  if (opts.submissions !== undefined) alloc.submissions = opts.submissions;
  if (opts.grappling !== undefined) alloc.grappling = opts.grappling;
  if (opts.wrestling !== undefined) alloc.wrestling = opts.wrestling;
  if (opts.cardio !== undefined) alloc.cardio = opts.cardio;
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
      startingRecord: { wins: 11, losses: 3 },
      fightingBackground: opts.bg,
      personalityTraits: ['calm', 'fearless'],
      signatureTechniques:
        opts.bg === 'stockton-pressure'
          ? ['sig-stockton-slap', 'stk-repeated-straights', 'sig-triangle']
          : [],
      favoriteCombos:
        opts.bg === 'stockton-pressure'
          ? ['stockton-jab-cross-jab-cross', 'stockton-eight-punch-mix', 'bjj-takedown-back-rnc']
          : [],
    },
    opts.seed,
    snapshot.meta.snapshotDate
  );
  f.id = opts.id;
  f.name = opts.name;
  f.movementStyle = deriveMovementStyle({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: opts.bg,
    stance: f.stance,
  });
  f.subAttributes = deriveSubAttributes({
    id: f.id,
    ratings: f.ratings,
    fightingBackground: opts.bg,
    stance: f.stance,
    ageAtSnapshot: 27,
  });
  return f;
}

function runBout(
  a: Fighter,
  b: Fighter,
  opts: {
    seed: number;
    scheduledRounds?: 3 | 5;
    planA?: GamePlanKey[];
    planB?: GamePlanKey[];
  }
) {
  return simulateFight({
    boutId: `stk-ai-${opts.seed}`,
    eventId: 'evt-stk-ai',
    date: '2026-10-01',
    divisionId: 'lightweight',
    scheduledRounds: opts.scheduledRounds ?? 3,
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

function actionMixForActor(events: ReturnType<typeof simulateFight>['events'], actorId: string) {
  let strikes = 0;
  let clinchWork = 0;
  let takedowns = 0;
  let groundBjj = 0;
  let guardPulls = 0;
  for (const e of events) {
    if (e.actorId !== actorId) continue;
    if (e.action.kind === 'strike') {
      if (e.stateBefore === 'open-clinch' || e.stateBefore === 'fence-clinch') clinchWork += 1;
      else if (e.stateBefore.startsWith('top-') || e.stateBefore.startsWith('bottom-') || e.stateBefore === 'back-control' || e.stateBefore === 'back-taken') groundBjj += 1;
      else strikes += 1;
    } else if (e.action.kind === 'wrestle') {
      if (e.action.name === 'guard-pull') guardPulls += 1;
      if (e.tags.includes('clinch-entry')) clinchWork += 1;
      else if (e.action.name === 'stand-up' || e.action.name === 'wall-walk') groundBjj += 1;
      else if (e.action.name !== 'underhook-defense' && e.action.name !== 'sprawl' && e.action.name !== 'whizzer') takedowns += 1;
    } else if (e.action.kind === 'grapple' || e.action.kind === 'submission') {
      if (e.stateBefore === 'open-clinch' || e.stateBefore === 'fence-clinch') clinchWork += 1;
      else groundBjj += 1;
    }
  }
  return { strikes, clinchWork, takedowns, groundBjj, guardPulls };
}

describe('Stockton Pressure Fighting AI behavior fix (boxing-first, secondary BJJ)', () => {
  it('favors boxing and pressure clearly over takedowns vs boxer, wrestler, and BJJ specialist (AI & player)', () => {
    const matchups: Array<{ label: string; oppBg: 'boxing' | 'wrestling' | 'bjj'; oppPlan: GamePlanKey[] }> = [
      { label: 'boxer', oppBg: 'boxing', oppPlan: ['pressure'] },
      { label: 'wrestler', oppBg: 'wrestling', oppPlan: ['takedown-pressure'] },
      { label: 'bjj', oppBg: 'bjj', oppPlan: ['submission-hunting'] },
    ];

    for (const m of matchups) {
      let strikes = 0;
      let clinchWork = 0;
      let takedowns = 0;
      let groundBjj = 0;
      let guardPulls = 0;
      let fabricatedTd = false;

      for (let i = 0; i < 16; i++) {
        // Test high-submission Stockton fighter (the exact case that used to trigger BJJ takedown spam!).
        const stk = makeFighter({
          id: 'a',
          name: 'Stockton Diaz',
          bg: 'stockton-pressure',
          seed: 100 + i,
          striking: 80,
          submissions: 80,
          grappling: 76,
          wrestling: 64,
          cardio: 86,
        });
        const opp = makeFighter({
          id: 'b',
          name: `Opp ${m.label}`,
          bg: m.oppBg,
          seed: 500 + i,
        });
        const res = runBout(stk, opp, { seed: 2000 + i + m.label.length * 100, scheduledRounds: 3, planB: m.oppPlan });
        const mix = actionMixForActor(res.events, 'a');
        strikes += mix.strikes;
        clinchWork += mix.clinchWork;
        takedowns += mix.takedowns;
        groundBjj += mix.groundBjj;
        guardPulls += mix.guardPulls;

        const narrator = new FightNarrator(
          { id: stk.id, name: stk.name, lastName: 'Diaz', nickname: null },
          { id: opp.id, name: opp.name, lastName: m.label, nickname: null },
          3000 + i
        );
        for (const ev of res.events) {
          const line = narrator.render(ev);
          const isTdOrSub = ev.action.kind === 'wrestle' || ev.action.kind === 'submission' || ev.tags.includes('takedown');
          if (!isTdOrSub && line && /\b(takedown|double leg|single leg|rear naked choke|triangle choke)\b/i.test(line)) {
            fabricatedTd = true;
          }
        }
      }

      const standingDecisionTotal = strikes + clinchWork + takedowns;
      const tdShareOfStanding = takedowns / Math.max(1, standingDecisionTotal);
      const strikeShareOfStanding = strikes / Math.max(1, standingDecisionTotal);

      // Striking must clearly dominate standing behavior; takedowns stay secondary & situational.
      expect(strikeShareOfStanding).toBeGreaterThan(0.62);
      expect(tdShareOfStanding).toBeLessThan(0.16);
      expect(guardPulls).toBe(0);
      expect(fabricatedTd).toBe(false);
      // Still produces real clinch & BJJ/ground exchanges when fights go there.
      expect(clinchWork + groundBjj).toBeGreaterThan(0);
    }
  });

  it('keeps AI Stockton fighters (side B) boxing-first with low takedown spam too', () => {
    let strikes = 0;
    let takedowns = 0;
    let clinchWork = 0;
    for (let i = 0; i < 14; i++) {
      const opp = makeFighter({ id: 'a', name: 'Player Boxer', bg: 'boxing', seed: 900 + i });
      const aiStk = makeFighter({
        id: 'b',
        name: 'AI Stockton',
        bg: 'stockton-pressure',
        seed: 1200 + i,
        striking: 79,
        submissions: 82,
        grappling: 76,
      });
      const res = runBout(opp, aiStk, { seed: 4100 + i, scheduledRounds: 3 });
      const mix = actionMixForActor(res.events, 'b');
      strikes += mix.strikes;
      takedowns += mix.takedowns;
      clinchWork += mix.clinchWork;
    }
    const standingTotal = strikes + clinchWork + takedowns;
    expect(strikes / Math.max(1, standingTotal)).toBeGreaterThan(0.62);
    expect(takedowns / Math.max(1, standingTotal)).toBeLessThan(0.15);
  });

  it('uses BJJ actively when taken down and takes opportunistic takedowns when clearly advantageous', () => {
    let bjjBottomResponses = 0;
    let opportunisticTds = 0;

    for (let i = 0; i < 12; i++) {
      const stk = makeFighter({
        id: 'a',
        name: 'Stockton BJJ',
        bg: 'stockton-pressure',
        seed: 1500 + i,
        striking: 72,
        submissions: 84,
        grappling: 80,
        wrestling: 72,
      });
      const boxer = makeFighter({
        id: 'b',
        name: 'Boxer WeakGround',
        bg: 'boxing',
        seed: 1600 + i,
        striking: 84,
        wrestling: 48,
        grappling: 45,
        submissions: 42,
      });

      // Forced bottom-guard scenario: Stockton fighter starts underneath and uses sweeps/subs/escapes.
      const eng = new FightSimulator({
        boutId: `bottom-stk-${i}`,
        eventId: 'evt-bottom',
        date: '2026-10-01',
        divisionId: 'lightweight',
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: { fighter: stk, gamePlan: ['pressure'], sharpness: 82, tacticalFamiliarity: 80, cutQuality: 85, campQuality: 82, shortNotice: false },
        b: { fighter: boxer, gamePlan: ['top-control'], sharpness: 82, tacticalFamiliarity: 80, cutQuality: 85, campQuality: 82, shortNotice: false },
        settings: DEFAULT_SETTINGS,
        seed: 5100 + i,
      });
      eng.state.position.zone = 'ground';
      eng.state.position.ground = 'guard';
      eng.state.position.controller = 1;
      for (let t = 0; t < 24; t++) eng.step();
      for (const e of eng.events) {
        if (e.actorId === 'a' && (e.action.kind === 'grapple' || e.action.kind === 'submission')) {
          bjjBottomResponses += 1;
        }
      }

      // Opportunistic takedown scenario: explicit grappling game plan against a weak-TDD striker.
      const resOpp = runBout(stk, boxer, {
        seed: 6100 + i,
        scheduledRounds: 3,
        planA: ['takedown-pressure', 'submission-hunting'],
        planB: ['outside-range'],
      });
      opportunisticTds += actionMixForActor(resOpp.events, 'a').takedowns;
    }

    expect(bjjBottomResponses).toBeGreaterThan(8);
    expect(opportunisticTds).toBeGreaterThan(0);
  });

  it('applies boxing-first AI automatically to existing saved Stockton fighters without altering stats, records, or personality', () => {
    const snapshot = loadSnapshot();
    const created = createNewGame(snapshot, {
      mode: 'fighter',
      saveName: 'Existing Stockton Career',
      seed: 777111,
      settings: { difficulty: 'normal' },
      createdFighter: buildCreatedFighter(
        {
          firstName: 'Tino',
          lastName: 'Diaz',
          nickname: '',
          country: 'Finland',
          hometown: 'Helsinki',
          age: 26,
          heightIn: 72,
          walkingWeightLb: 170,
          divisionId: 'lightweight',
          build: 'balanced',
          reachIn: 75,
          stance: 'southpaw',
          gymId: 'nick-diaz-academy',
          presetKey: 'balanced-prospect',
          allocation: { ...allocateForBackground('stockton-pressure', 420), submissions: 82, striking: 80 },
          startingRecord: { wins: 9, losses: 1 },
          fightingBackground: 'stockton-pressure',
          personalityTraits: ['calm', 'disciplined', 'fearless'],
          signatureTechniques: ['sig-stockton-slap', 'stk-repeated-straights', 'sig-triangle'],
          favoriteCombos: ['stockton-jab-cross-jab-cross', 'stockton-eight-punch-mix'],
        },
        777111,
        snapshot.meta.snapshotDate
      ),
    }).save;

    // Simulate loading an existing serialized save with zero manual migration of the fighter.
    const reloaded = JSON.parse(JSON.stringify(created)) as typeof created;
    const playerFighter = reloaded.fighters[reloaded.player.fighterId!];
    const snapshotBefore = JSON.stringify({
      ratings: playerFighter.ratings,
      record: playerFighter.record,
      personality: playerFighter.personality,
      contractId: playerFighter.contractId,
      fightingBackground: playerFighter.fightingBackground,
    });

    const opp = makeFighter({ id: 'opp-boxer', name: 'Rival Boxer', bg: 'boxing', seed: 888 });
    let strikes = 0;
    let clinchWork = 0;
    let takedowns = 0;
    for (let i = 0; i < 10; i++) {
      const res = runBout(playerFighter, opp, { seed: 9100 + i, scheduledRounds: 3 });
      const mix = actionMixForActor(res.events, playerFighter.id);
      strikes += mix.strikes;
      clinchWork += mix.clinchWork;
      takedowns += mix.takedowns;
    }

    expect(JSON.stringify({
      ratings: playerFighter.ratings,
      record: playerFighter.record,
      personality: playerFighter.personality,
      contractId: playerFighter.contractId,
      fightingBackground: playerFighter.fightingBackground,
    })).toBe(snapshotBefore);
    expect(strikes / Math.max(1, strikes + clinchWork + takedowns)).toBeGreaterThan(0.6);
    expect(takedowns / Math.max(1, strikes + clinchWork + takedowns)).toBeLessThan(0.16);
  });
});
