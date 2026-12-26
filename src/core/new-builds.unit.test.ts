import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BUILDS,
  BUILD_LIST,
  buildAiBias,
  buildBurstStaminaMultiplier,
  buildBurstTimingBonus,
  buildChainWrestlingBonus,
  buildClinchControlBonus,
  buildGrappleTransitionBonus,
  buildMobilitySlipBonus,
} from './config/builds';
import type { BuildType } from './types/common';
import type { FightEvent } from './types/fight';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { generateFighter } from './world/generator';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter } from './world/player-roster';
import { resolveGrapple, resolveStrike, resolveTakedown } from './sim/resolve';
import { setupFight } from './sim/engine';
import { FightNarrator } from './narrative/render';
import { DEFAULT_SETTINGS } from './types/save';
import {
  createDefaultFighterDraft,
  toCreateFighterInput,
  updateDraftDivisionOrBuild,
  validateCreatedFighterDraft,
} from '../ui/CreateFighterForm';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

const EXISTING_BUILDS: BuildType[] = [
  'compact',
  'stocky',
  'balanced',
  'athletic',
  'long',
  'rangy',
  'supple',
  'powerful',
  'heavy-frame',
];

const NEW_BUILDS: BuildType[] = [
  'explosive',
  'endurance',
  'wrestler',
  'grappler',
  'clinch-fighter',
  'agile',
];

function makeFight(buildA: BuildType, buildB: BuildType, seed: number) {
  const rngInit = new Rng(123);
  const a = generateFighter(rngInit, { divisionId: 'lightweight', targetOvr: 72, today: '2026-10-01', idNumber: 1, build: buildA });
  const b = generateFighter(rngInit, { divisionId: 'lightweight', targetOvr: 72, today: '2026-10-01', idNumber: 2, build: buildB });
  a.build = buildA;
  b.build = buildB;
  a.ratings = { striking: 72, grappling: 72, wrestling: 72, submissions: 72, cardio: 75, durability: 74 };
  b.ratings = { striking: 72, grappling: 72, wrestling: 72, submissions: 72, cardio: 75, durability: 74 };
  delete a.subAttributes;
  delete b.subAttributes;
  a.injuries = [];
  b.injuries = [];
  const { state: st, rng } = setupFight({
    boutId: `build-test-${seed}`,
    eventId: 'build-event',
    divisionId: 'lightweight',
    date: '2026-10-01',
    scheduledRounds: 3,
    isTitleFight: false,
    isInterimTitleFight: false,
    titleIneligibleFighterIds: [],
    contractedWeightLb: 155,
    settings: DEFAULT_SETTINGS,
    seed,
    a: { fighter: a, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
    b: { fighter: b, gamePlan: [], cutQuality: 0.9, campQuality: 0.9, shortNotice: false, sharpness: 0.9, tacticalFamiliarity: 0.8 },
  });
  const events: Omit<FightEvent, 'seq'>[] = [];
  const ctx = {
    st,
    rng,
    push: (ev: Omit<FightEvent, 'seq'>) => {
      events.push(ev);
    },
  };
  return { ctx, st, events, a, b };
}

describe('Six new fighter body builds', () => {
  it('defines all 17 builds with existing 9 intact, nate-diaz-inspired and viking-berserker-inspired added, no duplicate Flexible build, and gentle rating biases', () => {
    expect(BUILD_LIST).toHaveLength(17);
    expect(BUILDS['nate-diaz-inspired']).toBeDefined();
    expect(BUILDS['viking-berserker-inspired']).toBeDefined();
    expect(Object.keys(BUILDS['viking-berserker-inspired'].ratingBias)).toHaveLength(0);
    for (const id of EXISTING_BUILDS) {
      expect(BUILDS[id]).toBeDefined();
    }
    expect(BUILDS.supple.label).toBe('Supple');
    expect(BUILD_LIST.some((b) => b.label.toLowerCase() === 'flexible')).toBe(false);

    for (const id of NEW_BUILDS) {
      const profile = BUILDS[id];
      expect(profile).toBeDefined();
      expect(profile.description.length).toBeGreaterThan(40);
      expect(Object.keys(buildAiBias(id)).length).toBeGreaterThan(0);
      for (const delta of Object.values(profile.ratingBias)) {
        expect(Math.abs(delta ?? 0)).toBeLessThanOrEqual(2);
      }
    }
  });

  it('provides balanced helper modifiers strictly scoped to the intended builds', () => {
    expect(buildBurstStaminaMultiplier('explosive', true)).toBeGreaterThan(buildBurstStaminaMultiplier('balanced', true));
    expect(buildBurstStaminaMultiplier('endurance', true)).toBeLessThan(buildBurstStaminaMultiplier('balanced', true));
    expect(buildBurstStaminaMultiplier('explosive', false)).toBe(1);
    expect(buildBurstStaminaMultiplier('endurance', false)).toBe(1);

    expect(buildBurstTimingBonus('explosive', true)).toBeGreaterThan(0);
    expect(buildBurstTimingBonus('explosive', false)).toBe(0);
    expect(buildBurstTimingBonus('endurance', true)).toBe(0);

    expect(buildChainWrestlingBonus('wrestler')).toBeGreaterThan(0);
    expect(buildChainWrestlingBonus('balanced')).toBe(0);

    expect(buildClinchControlBonus('clinch-fighter')).toBeGreaterThan(buildClinchControlBonus('wrestler'));
    expect(buildClinchControlBonus('wrestler')).toBeGreaterThan(0);
    expect(buildClinchControlBonus('agile')).toBe(0);

    expect(buildGrappleTransitionBonus('grappler')).toBeGreaterThan(0);
    expect(buildGrappleTransitionBonus('balanced')).toBe(0);

    expect(buildMobilitySlipBonus('agile')).toBeGreaterThan(0);
    expect(buildMobilitySlipBonus('balanced')).toBe(0);
  });

  it('supports creating, assigning to Fighter 2, editing, and persisting all six new builds', () => {
    const seed = 7777;
    for (const id of NEW_BUILDS) {
      const draft = updateDraftDivisionOrBuild(
        createDefaultFighterDraft({ firstName: 'Test', lastName: id, divisionId: 'lightweight' }),
        { build: id }
      );
      expect(draft.build).toBe(id);
      expect(validateCreatedFighterDraft(draft).ok).toBe(true);
    }

    const d1 = updateDraftDivisionOrBuild(
      createDefaultFighterDraft({ firstName: 'First', lastName: 'Explosive', divisionId: 'lightweight' }),
      { build: 'explosive' }
    );
    const d2 = updateDraftDivisionOrBuild(
      createDefaultFighterDraft({ firstName: 'Second', lastName: 'Grappler', divisionId: 'welterweight' }),
      { build: 'grappler' }
    );
    const f1 = buildCreatedFighter(toCreateFighterInput(d1, null), seed, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, { saveName: 'New Builds Save', seed, mode: 'fighter', createdFighter: f1 });
    const f2 = buildCreatedFighter(toCreateFighterInput(d2, null), (seed ^ 0x9e3779b9) >>> 0, snapshot.meta.snapshotDate);
    const added = addSecondPlayerFighter(save, f2, { makeActive: false });
    expect(added.ok).toBe(true);
    expect(save.fighters[save.player.fighterId!].build).toBe('explosive');
    expect(save.fighters[added.fighterId!].build).toBe('grappler');

    // Editing a fighter's build persists across JSON save round-trip.
    save.fighters[save.player.fighterId!].build = 'clinch-fighter';
    const roundTrip = JSON.parse(JSON.stringify(save)) as typeof save;
    expect(roundTrip.fighters[roundTrip.player.fighterId!].build).toBe('clinch-fighter');
    expect(roundTrip.fighters[added.fighterId!].build).toBe('grappler');
  });

  it('produces real simulation and commentary differences for burst, endurance, clinch, grappling, wrestling and agility', () => {
    const N = 500;

    // 1. Burst stamina & explosive-burst tag/commentary
    let burstSpentExplosive = 0;
    let burstSpentEndurance = 0;
    let burstSpentBalanced = 0;
    let explosiveBurstEvents = 0;
    let renderedBurstLine = '';
    for (let i = 1; i <= 120; i++) {
      const e = makeFight('explosive', 'balanced', i);
      const b = makeFight('balanced', 'balanced', i);
      const end = makeFight('endurance', 'balanced', i);
      const startE = e.st.a.stamina;
      const startB = b.st.a.stamina;
      const startEnd = end.st.a.stamina;
      resolveStrike(e.ctx, e.st.a, { action: { kind: 'strike', name: 'jab-cross' }, target: 'head', power: 0.8 });
      resolveStrike(b.ctx, b.st.a, { action: { kind: 'strike', name: 'jab-cross' }, target: 'head', power: 0.8 });
      resolveStrike(end.ctx, end.st.a, { action: { kind: 'strike', name: 'jab-cross' }, target: 'head', power: 0.8 });
      burstSpentExplosive += startE - e.st.a.stamina;
      burstSpentBalanced += startB - b.st.a.stamina;
      burstSpentEndurance += startEnd - end.st.a.stamina;

      const burstEv = e.events.find((ev) => ev.tags.includes('explosive-burst'));
      if (burstEv) {
        explosiveBurstEvents++;
        if (!renderedBurstLine) {
          const narrator = new FightNarrator(
            { id: e.a.id, name: e.a.name, lastName: e.a.lastName, nickname: e.a.nickname },
            { id: e.b.id, name: e.b.name, lastName: e.b.lastName, nickname: e.b.nickname },
            i
          );
          renderedBurstLine = narrator.render({ ...burstEv, seq: 1 }) ?? '';
        }
      }
    }
    expect(burstSpentExplosive).toBeGreaterThan(burstSpentBalanced);
    expect(burstSpentEndurance).toBeLessThan(burstSpentBalanced);
    expect(explosiveBurstEvents).toBeGreaterThan(0);
    expect(renderedBurstLine).toContain('In an explosive burst, ');
    expect(renderedBurstLine).not.toMatch(/In an explosive burst, A /);

    // 2. Clinch Fighter lands more clinch takedowns than Balanced
    let clinchTdBalanced = 0;
    let clinchTdClinch = 0;
    for (let i = 1; i <= N; i++) {
      const b = makeFight('balanced', 'balanced', i);
      b.st.position = { ...b.st.position, zone: 'clinch', range: 'pocket', clinchKind: 'open' };
      resolveTakedown(b.ctx, b.st.a, { action: { kind: 'wrestle', name: 'body-lock' }, power: 0.7 });
      if (b.events.some((e) => e.result === 'completed')) clinchTdBalanced++;

      const c = makeFight('clinch-fighter', 'balanced', i);
      c.st.position = { ...c.st.position, zone: 'clinch', range: 'pocket', clinchKind: 'open' };
      resolveTakedown(c.ctx, c.st.a, { action: { kind: 'wrestle', name: 'body-lock' }, power: 0.7 });
      if (c.events.some((e) => e.result === 'completed')) clinchTdClinch++;
    }
    expect(clinchTdClinch).toBeGreaterThan(clinchTdBalanced);

    // 3. Grappler advances ground position more often than Balanced
    let passBalanced = 0;
    let passGrappler = 0;
    for (let i = 1; i <= N; i++) {
      const b = makeFight('balanced', 'balanced', i);
      b.st.position = { ...b.st.position, zone: 'ground', ground: 'half-guard', controller: 0 };
      resolveGrapple(b.ctx, b.st.a, { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 });
      if (b.st.position.ground !== 'half-guard') passBalanced++;

      const g = makeFight('grappler', 'balanced', i);
      g.st.position = { ...g.st.position, zone: 'ground', ground: 'half-guard', controller: 0 };
      resolveGrapple(g.ctx, g.st.a, { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 });
      if (g.st.position.ground !== 'half-guard') passGrappler++;
    }
    expect(passGrappler).toBeGreaterThan(passBalanced);

    // 4. Agile avoids more distance strikes than Balanced
    let landedVsBalanced = 0;
    let landedVsAgile = 0;
    for (let i = 1; i <= N; i++) {
      const b = makeFight('balanced', 'balanced', i);
      resolveStrike(b.ctx, b.st.a, { action: { kind: 'strike', name: 'jab' }, target: 'head', power: 0.5 });
      if (b.events.some((e) => e.result === 'clean-land' || e.result === 'partial-land')) landedVsBalanced++;

      const a = makeFight('balanced', 'agile', i);
      resolveStrike(a.ctx, a.st.a, { action: { kind: 'strike', name: 'jab' }, target: 'head', power: 0.5 });
      if (a.events.some((e) => e.result === 'clean-land' || e.result === 'partial-land')) landedVsAgile++;
    }
    expect(landedVsAgile).toBeLessThan(landedVsBalanced);
  });
});
