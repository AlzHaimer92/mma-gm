import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import {
  addSecondPlayerFighter,
  getPlayerFighterIds,
  MAX_PLAYER_FIGHTERS,
  switchActivePlayerFighter,
} from './world/player-roster';
import {
  createDefaultFighterDraft,
  toCreateFighterInput,
  updateDraftDivisionOrBuild,
  updateDraftPreset,
  validateCreatedFighterDraft,
} from '../ui/CreateFighterForm';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

describe('Second player fighter creation parity', () => {
  it('applies identical draft defaults, updates, and validation without mutating the other draft', () => {
    const d1 = createDefaultFighterDraft({
      firstName: 'Alex',
      lastName: 'Vance',
      nickname: '"The Storm"',
      country: 'Finland',
      hometown: 'Helsinki',
      divisionId: 'lightweight',
      build: 'long',
      stance: 'southpaw',
    });
    const d2 = createDefaultFighterDraft({
      firstName: 'Jordan',
      lastName: 'Reyes',
      nickname: '"Iron"',
      country: 'Sweden',
      hometown: 'Stockholm',
      divisionId: 'welterweight',
      build: 'stocky',
      stance: 'switch',
    });

    const d2Snapshot = JSON.stringify(d2);
    const updated1 = updateDraftDivisionOrBuild(d1, { divisionId: 'middleweight', build: 'powerful' });
    expect(updated1.divisionId).toBe('middleweight');
    expect(updated1.heightIn).not.toBe(d1.heightIn);
    // Original d1 and sibling d2 remain untouched.
    expect(d1.divisionId).toBe('lightweight');
    expect(JSON.stringify(d2)).toBe(d2Snapshot);

    const presetUpdated = updateDraftPreset(d2, 'raw-prospect');
    expect(presetUpdated.presetKey).toBe('raw-prospect');
    expect(validateCreatedFighterDraft(presetUpdated).ok).toBe(true);
    // Raw prospect allows starting young only on the regional circuit.
    const tooYoungMain = { ...presetUpdated, age: 17, careerStart: 'main' as const };
    const youngRegional = { ...presetUpdated, age: 17, careerStart: 'regional' as const };
    expect(validateCreatedFighterDraft(tooYoungMain).ageValid).toBe(false);
    expect(validateCreatedFighterDraft(youngRegional).ageValid).toBe(true);
  });

  it('creates Fighter 1 and Fighter 2 with every full setting preserved independently', () => {
    const seed = 9001;
    const draft1 = createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Mikko',
      lastName: 'Virtanen',
      nickname: '"The Hammer"',
      country: 'Finland',
      hometown: 'Lahti',
      age: 24,
      divisionId: 'lightweight',
      build: 'long',
      heightIn: 73,
      reachIn: 76,
      walkingWeightLb: 178,
      stance: 'southpaw',
      careerStart: 'main',
      allocation: {
        striking: 68,
        grappling: 54,
        wrestling: 52,
        submissions: 50,
        cardio: 60,
        durability: 58,
      },
    });
    const draft2 = createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Oskari',
      lastName: 'Korhonen',
      nickname: '"Viper"',
      country: 'Sweden',
      hometown: 'Gothenburg',
      age: 25,
      divisionId: 'welterweight',
      build: 'stocky',
      heightIn: 69,
      reachIn: 71,
      walkingWeightLb: 192,
      stance: 'switch',
      careerStart: 'main',
      allocation: {
        striking: 48,
        grappling: 68,
        wrestling: 66,
        submissions: 62,
        cardio: 52,
        durability: 46,
      },
    });

    expect(validateCreatedFighterDraft(draft1).ok).toBe(true);
    expect(validateCreatedFighterDraft(draft2).ok).toBe(true);

    const f1Built = buildCreatedFighter(toCreateFighterInput(draft1, null), seed, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, {
      saveName: 'Parity Test',
      seed,
      mode: 'fighter',
      createdFighter: f1Built,
    });

    const f1Id = save.player.fighterId!;
    const f1Before = JSON.parse(JSON.stringify(save.fighters[f1Id]));
    const f1ContractBefore = JSON.parse(JSON.stringify(save.contracts[f1Before.contractId]));

    const f2Built = buildCreatedFighter(
      toCreateFighterInput(draft2, null),
      (seed ^ 0x9e3779b9) >>> 0,
      snapshot.meta.snapshotDate
    );
    const added = addSecondPlayerFighter(save, f2Built, {
      gymId: null,
      regionalPromotionId: null,
      makeActive: false,
    });

    expect(added.ok).toBe(true);
    const f2Id = added.fighterId!;
    expect(f2Id).not.toBe(f1Id);
    expect(getPlayerFighterIds(save)).toEqual([f1Id, f2Id]);

    const f2 = save.fighters[f2Id];
    // Every single configured field on Fighter 2 is preserved accurately.
    expect(f2.name).toBe('Oskari Korhonen');
    expect(f2.nickname).toBe('Viper');
    expect(f2.country).toBe('Sweden');
    expect(f2.hometown).toBe('Gothenburg');
    expect(f2.ageAtSnapshot).toBe(25);
    expect(f2.divisionId).toBe('welterweight');
    expect(f2.build).toBe('stocky');
    expect(f2.heightIn).toBe(69);
    expect(f2.reachIn).toBe(71);
    expect(f2.walkingWeightLb).toBe(192);
    expect(f2.stance).toBe('switch');
    expect(f2.ratings).toEqual(draft2.allocation);
    expect(f2.pot).toBeGreaterThan(0);
    expect(f2.ratingHistory.length).toBe(1);
    expect(f2.gymId).toBeTruthy();
    expect(f2.contractId).toBeTruthy();
    expect(f2.contractId).not.toBe(f1Before.contractId);

    // Fighter 1's data and contract are completely unchanged.
    expect(save.fighters[f1Id]).toEqual(f1Before);
    expect(save.contracts[f1Before.contractId]).toEqual(f1ContractBefore);

    // Switching back and forth works cleanly.
    expect(switchActivePlayerFighter(save, f2Id).ok).toBe(true);
    expect(save.player.activeFighterId).toBe(f2Id);
    expect(switchActivePlayerFighter(save, f1Id).ok).toBe(true);
    expect(save.player.activeFighterId).toBe(f1Id);

    // Adding a third fighter remains blocked.
    expect(addSecondPlayerFighter(save, f2Built).ok).toBe(false);
    expect(getPlayerFighterIds(save).length).toBe(MAX_PLAYER_FIGHTERS);
  });

  it('supports Fighter 2 starting on a regional circuit (pro & amateur) without altering Fighter 1', () => {
    const seed = 7777;
    const draft1 = createDefaultFighterDraft({
      presetKey: 'raw-prospect',
      firstName: 'Eero',
      lastName: 'Laine',
      country: 'Finland',
      hometown: 'Turku',
      age: 19,
      divisionId: 'featherweight',
      careerStart: 'regional',
      regionalId: 'rp-ice-cage',
    });
    const f1State = validateCreatedFighterDraft(draft1);
    expect(f1State.ok).toBe(true);
    const f1Built = buildCreatedFighter(toCreateFighterInput(draft1, null), seed, snapshot.meta.snapshotDate);
    const { save } = createNewGame(snapshot, {
      saveName: 'Dual Regional',
      seed,
      mode: 'fighter',
      createdFighter: f1Built,
      regionalPromotionId: f1State.regionalPromotion?.id,
    });

    const f1Id = save.player.fighterId!;
    const f1Circuit = save.fighters[f1Id].circuit;
    const f1Promo = save.regional!.playerPromotionId;

    // Second fighter starts as a 17-year-old amateur on a different regional promotion.
    const draft2 = createDefaultFighterDraft({
      presetKey: 'raw-prospect',
      firstName: 'Lucas',
      lastName: 'Nieminen',
      nickname: '"Kid"',
      country: 'Finland',
      hometown: 'Tampere',
      age: 17,
      divisionId: 'bantamweight',
      build: 'long',
      stance: 'southpaw',
      careerStart: 'regional',
      regionalId: 'rp-cage-warriors',
    });
    const f2State = validateCreatedFighterDraft(draft2);
    expect(f2State.ok).toBe(true);

    const f2Built = buildCreatedFighter(
      toCreateFighterInput(draft2, save.fighters[f1Id].gymId),
      (seed ^ 0x9e3779b9) >>> 0,
      snapshot.meta.snapshotDate
    );
    const added = addSecondPlayerFighter(save, f2Built, {
      gymId: save.fighters[f1Id].gymId,
      regionalPromotionId: 'rp-cage-warriors',
      makeActive: false,
    });

    expect(added.ok).toBe(true);
    const f2 = save.fighters[added.fighterId!];
    expect(f2.nickname).toBe('Kid');
    expect(f2.circuit).toBe('rp-cage-warriors:am');
    expect(f2.record.wins).toBe(0);
    expect(f2.amateurRecord).toBeDefined();
    expect(f2.careerEarnings).toBe(0);
    expect(f2.gymId).toBe(save.fighters[f1Id].gymId);
    expect(f2.contractId).not.toBe(save.fighters[f1Id].contractId);

    // Fighter 1's promotion pointer and circuit are untouched.
    expect(save.fighters[f1Id].circuit).toBe(f1Circuit);
    expect(save.regional!.playerPromotionId).toBe(f1Promo);
  });
});
