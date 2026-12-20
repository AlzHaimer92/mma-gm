import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildEscapeBonus,
  buildGuardRetentionBonus,
  BUILDS,
  BUILD_LIST,
  buildSubmissionDefenseBonus,
  buildSubmissionPickWeight,
  buildSubmissionSetupBonus,
} from './config/builds';
import type { BuildType } from './types/common';
import type { FightEvent, SubmissionName } from './types/fight';
import type { GroundPosition } from './sim/state';
import type { SnapshotFile } from './data/snapshot';
import { Rng } from './rng';
import { generateFighter } from './world/generator';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { addSecondPlayerFighter } from './world/player-roster';
import { resolveGrapple, resolveSubmission, SUBMISSION_REQUIREMENTS } from './sim/resolve';
import { setupFight } from './sim/engine';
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

const EXPECTED_DESCRIPTION =
  'Unusually flexible hips, spine and shoulders. Creates dangerous submission angles, improves triangle setups and guard retention, and makes escapes from compromised positions easier. Flexibility alone does not guarantee submission success.';

function makePair(buildA: BuildType, buildB: BuildType, subSkillA = 70, grappleSkillA = 70, subSkillB = 70, grappleSkillB = 70) {
  const rng = new Rng(123);
  const a = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 70, today: '2026-10-01', idNumber: 1, build: buildA });
  const b = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 70, today: '2026-10-01', idNumber: 2, build: buildB });
  a.build = buildA;
  b.build = buildB;
  a.ratings = { striking: 70, grappling: grappleSkillA, wrestling: 70, submissions: subSkillA, cardio: 75, durability: 72 };
  b.ratings = { striking: 70, grappling: grappleSkillB, wrestling: 70, submissions: subSkillB, cardio: 75, durability: 72 };
  delete a.subAttributes;
  delete b.subAttributes;
  a.injuries = [];
  b.injuries = [];
  return { a, b };
}

function makeCtx(aBuild: BuildType, bBuild: BuildType, ground: GroundPosition, controller: 0 | 1, seed: number, stats?: { aSub?: number; aGrap?: number; bSub?: number; bGrap?: number }) {
  const { a, b } = makePair(aBuild, bBuild, stats?.aSub ?? 70, stats?.aGrap ?? 70, stats?.bSub ?? 70, stats?.bGrap ?? 70);
  const { state: st, rng } = setupFight({
    boutId: `test-bout-${seed}`,
    eventId: 'test-event',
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
  st.position = {
    zone: 'ground',
    range: 'pocket',
    clinchKind: 'open',
    ground,
    controller,
    heldSeconds: 5,
    inactivitySeconds: 0,
    downedIdx: null,
  };
  const events: Omit<FightEvent, 'seq'>[] = [];
  const ctx = {
    st,
    rng,
    push: (ev: Omit<FightEvent, 'seq'>) => {
      events.push(ev);
    },
  };
  return { ctx, st, events };
}

describe('Supple build profile and dual-fighter selection', () => {
  it('defines Supple with the exact requested description while leaving Long, Rangy, and all other builds intact', () => {
    expect(BUILDS.supple).toBeDefined();
    expect(BUILDS.supple.label).toBe('Supple');
    expect(BUILDS.supple.description).toBe(EXPECTED_DESCRIPTION);
    expect(BUILD_LIST.some((b) => b.id === 'supple')).toBe(true);
    expect(BUILDS.long.description).toContain('Tall with proportional reach.');
    expect(BUILDS.rangy.description).toContain('Extreme reach for the division.');

    // Every non-supple build receives strictly neutral (0 / 1) flexibility modifiers.
    const others = (Object.keys(BUILDS) as BuildType[]).filter((b) => b !== 'supple');
    const subs = Object.keys(SUBMISSION_REQUIREMENTS) as SubmissionName[];
    for (const b of others) {
      expect(buildGuardRetentionBonus(b, 'guard')).toBe(0);
      expect(buildEscapeBonus(b, 'side-control')).toBe(0);
      expect(buildEscapeBonus(b, 'mount')).toBe(0);
      for (const s of subs) {
        expect(buildSubmissionSetupBonus(b, s, { zone: 'ground', ground: 'guard', isController: false })).toBe(0);
        expect(buildSubmissionDefenseBonus(b, s)).toBe(0);
        expect(buildSubmissionPickWeight(b, s, true)).toBe(1);
      }
    }
  });

  it('allows selecting Supple for both Player Fighter 1 and Player Fighter 2 and preserves old save builds', () => {
    const seed = 4242;
    const d1 = updateDraftDivisionOrBuild(
      createDefaultFighterDraft({ firstName: 'First', lastName: 'Supple', divisionId: 'lightweight' }),
      { build: 'supple' }
    );
    const d2 = updateDraftDivisionOrBuild(
      createDefaultFighterDraft({ firstName: 'Second', lastName: 'Supple', divisionId: 'welterweight' }),
      { build: 'supple' }
    );
    expect(d1.build).toBe('supple');
    expect(d2.build).toBe('supple');
    expect(validateCreatedFighterDraft(d1).ok).toBe(true);
    expect(validateCreatedFighterDraft(d2).ok).toBe(true);

    const f1 = buildCreatedFighter(toCreateFighterInput(d1, null), seed, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, { saveName: 'Supple Test', seed, mode: 'fighter', createdFighter: f1 });
    const f2 = buildCreatedFighter(toCreateFighterInput(d2, null), (seed ^ 0x9e3779b9) >>> 0, snapshot.meta.snapshotDate);
    const added = addSecondPlayerFighter(save, f2, { makeActive: false });
    expect(added.ok).toBe(true);
    expect(save.fighters[save.player.fighterId!].build).toBe('supple');
    expect(save.fighters[added.fighterId!].build).toBe('supple');

    // Old save JSON round-trip preserves legacy builds cleanly.
    const roundTrip = JSON.parse(JSON.stringify(save)) as typeof save;
    expect(Object.values(roundTrip.fighters).some((f) => f.build === 'long')).toBe(true);
    expect(Object.values(roundTrip.fighters).some((f) => f.build === 'balanced')).toBe(true);
  });
});

describe('Supple biomechanical effects in simulation', () => {
  it('applies selective situational setup and defense bonuses without blanket boosts or heel-hook bonuses', () => {
    // Offensive setup bonuses from bottom guard
    const bottomGuard = { zone: 'ground' as const, ground: 'guard' as GroundPosition, isController: false };
    expect(buildSubmissionSetupBonus('supple', 'triangle-choke', bottomGuard)).toBeGreaterThan(2);
    expect(buildSubmissionSetupBonus('supple', 'omoplata', bottomGuard)).toBeGreaterThan(2);
    expect(buildSubmissionSetupBonus('supple', 'armbar', bottomGuard)).toBeGreaterThan(0);
    expect(buildSubmissionSetupBonus('supple', 'armbar', bottomGuard)).toBeLessThan(
      buildSubmissionSetupBonus('supple', 'triangle-choke', bottomGuard)
    );
    expect(buildSubmissionSetupBonus('supple', 'guillotine', bottomGuard)).toBeLessThanOrEqual(1.0);
    expect(buildSubmissionSetupBonus('supple', 'heel-hook', { zone: 'ground', ground: 'leg-entanglement', isController: true })).toBe(0);
    expect(buildSubmissionSetupBonus('supple', 'kneebar', { zone: 'ground', ground: 'leg-entanglement', isController: true })).toBe(0);
    expect(buildSubmissionSetupBonus('supple', 'rear-naked-choke', { zone: 'ground', ground: 'back', isController: true })).toBe(0);
    expect(buildSubmissionSetupBonus('supple', 'arm-triangle', { zone: 'ground', ground: 'mount', isController: true })).toBe(0);

    // Defensive bonuses: joint/shoulder/spine range of motion only, 0 for heel hooks and blood chokes.
    expect(buildSubmissionDefenseBonus('supple', 'kimura')).toBeGreaterThan(0);
    expect(buildSubmissionDefenseBonus('supple', 'americana')).toBeGreaterThan(0);
    expect(buildSubmissionDefenseBonus('supple', 'omoplata')).toBeGreaterThan(0);
    expect(buildSubmissionDefenseBonus('supple', 'twister')).toBeGreaterThan(0);
    expect(buildSubmissionDefenseBonus('supple', 'armbar')).toBeGreaterThan(0);
    expect(buildSubmissionDefenseBonus('supple', 'heel-hook')).toBe(0);
    expect(buildSubmissionDefenseBonus('supple', 'kneebar')).toBe(0);
    expect(buildSubmissionDefenseBonus('supple', 'ankle-lock')).toBe(0);
    expect(buildSubmissionDefenseBonus('supple', 'rear-naked-choke')).toBe(0);
    expect(buildSubmissionDefenseBonus('supple', 'triangle-choke')).toBe(0);
    expect(buildSubmissionDefenseBonus('supple', 'guillotine')).toBe(0);
  });

  it('improves triangle and omoplata setups from guard, keeps heel hooks equal, and does not override skill gaps', () => {
    const N = 600;
    const rate = (build: BuildType, sub: SubmissionName, ground: GroundPosition, controller: 0 | 1, stats?: { aSub?: number; bSub?: number }) => {
      let secured = 0;
      for (let i = 1; i <= N; i++) {
        const { ctx, st, events } = makeCtx(build, 'balanced', ground, controller, i, stats);
        resolveSubmission(ctx, st.a, { action: { kind: 'submission', name: sub, stage: 'entry' }, power: 0.7 });
        if (events.some((e) => e.tags.includes('entry-secured'))) secured++;
      }
      return secured / N;
    };

    expect(rate('supple', 'triangle-choke', 'guard', 1)).toBeGreaterThan(rate('balanced', 'triangle-choke', 'guard', 1));
    expect(rate('supple', 'omoplata', 'guard', 1)).toBeGreaterThan(rate('balanced', 'omoplata', 'guard', 1));
    // Heel hook must behave identically for supple vs balanced.
    expect(rate('supple', 'heel-hook', 'leg-entanglement', 0)).toBe(rate('balanced', 'heel-hook', 'leg-entanglement', 0));
    // Low submission skill still struggles heavily against a strong defender.
    expect(rate('supple', 'triangle-choke', 'guard', 1, { aSub: 42, bSub: 85 })).toBeLessThan(0.25);
  });

  it('improves guard retention, escapes from compromised positions, and selective submission defense', () => {
    const N = 600;

    // Guard retention: top fighter passes supple guard less often than balanced guard.
    let passBalanced = 0;
    let passSupple = 0;
    for (let i = 1; i <= N; i++) {
      const b = makeCtx('balanced', 'balanced', 'guard', 0, i);
      resolveGrapple(b.ctx, b.st.a, { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 });
      if (b.st.position.ground === 'half-guard') passBalanced++;

      const s = makeCtx('balanced', 'supple', 'guard', 0, i);
      resolveGrapple(s.ctx, s.st.a, { action: { kind: 'grapple', name: 'advance-position' }, power: 0.6 });
      if (s.st.position.ground === 'half-guard') passSupple++;
    }
    expect(passSupple).toBeLessThan(passBalanced);

    // Escapes from side control: supple escapes more often than balanced.
    let escBalanced = 0;
    let escSupple = 0;
    for (let i = 1; i <= N; i++) {
      const b = makeCtx('balanced', 'balanced', 'side-control', 1, i);
      resolveGrapple(b.ctx, b.st.a, { action: { kind: 'grapple', name: 'guard-recovery' }, power: 0.55 });
      if (b.st.position.ground !== 'side-control') escBalanced++;

      const s = makeCtx('supple', 'balanced', 'side-control', 1, i);
      resolveGrapple(s.ctx, s.st.a, { action: { kind: 'grapple', name: 'guard-recovery' }, power: 0.55 });
      if (s.st.position.ground !== 'side-control') escSupple++;
    }
    expect(escSupple).toBeGreaterThan(escBalanced);

    // Defense against kimura improves for supple; defense against heel hook and RNC is unchanged.
    const finishRate = (defBuild: BuildType, sub: SubmissionName, ground: GroundPosition) => {
      let taps = 0;
      for (let i = 1; i <= N; i++) {
        const { ctx, st } = makeCtx('balanced', defBuild, ground, 0, i);
        const out = resolveSubmission(ctx, st.a, { action: { kind: 'submission', name: sub, stage: 'entry' }, power: 0.7 });
        if (out.finish?.winnerIdx === 0) taps++;
      }
      return taps / N;
    };
    expect(finishRate('supple', 'kimura', 'side-control')).toBeLessThan(finishRate('balanced', 'kimura', 'side-control'));
    expect(finishRate('supple', 'heel-hook', 'leg-entanglement')).toBe(finishRate('balanced', 'heel-hook', 'leg-entanglement'));
    expect(finishRate('supple', 'rear-naked-choke', 'back')).toBe(finishRate('balanced', 'rear-naked-choke', 'back'));
  });
});
