import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Rng } from './rng';
import {
  allocateForBackground,
  FIGHTING_BACKGROUNDS,
  signatureBonusForAction,
  signaturesForBackground,
} from './config/backgrounds';
import { SELECTABLE_PERSONALITY_TRAITS, TRAIT_CONFLICTS } from './types/identity';
import { formatMoney } from './types/common';
import { SAVE_SCHEMA_VERSION, type SaveGame } from './types/save';
import {
  ensureGymLocationsAndNickDiazAcademy,
  NICK_DIAZ_ACADEMY_ID,
  REAL_HIREABLE_COACHES,
} from './data/real-gyms-coaches';
import { availablePersonalCoaches } from './world/personal-coach';
import { runNpcGymSwitches } from './world/gyms';
import { contextualRepliesFor } from './world/inbox';
import { describeFaceoffBehavior } from './world/presser';
import {
  advanceTufRound,
  ensurePathwaysState,
  evaluateDwcsEligibility,
  resolveDwcsAppearance,
  startTufSeason,
} from './world/pathways';
import {
  acquireHousing,
  buyCar,
  CAR_CATALOG,
  HOUSING_CATALOG,
  monthlyLifestyleCost,
  OPTIONAL_CAREER_EXPENSES,
  relocateFighter,
  repairHousing,
  sellCar,
  sellOwnedHousing,
  serviceCar,
} from './world/lifestyle';
import { migrateSave } from './save/migrate';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { RATING_KEYS } from './types/fighter';
import type { SnapshotFile } from './data/snapshot';

function loadSnapshot(): SnapshotFile {
  const raw = readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8');
  return JSON.parse(raw) as SnapshotFile;
}

function makeTestSave(seed = 20261220): SaveGame {
  const snapshot = loadSnapshot();
  const createdFighter = buildCreatedFighter(
    {
      firstName: 'Mikko',
      lastName: 'Testinen',
      nickname: 'Iron',
      country: 'Finland',
      hometown: 'Helsinki',
      age: 23,
      heightIn: 71,
      walkingWeightLb: 175,
      divisionId: 'lightweight',
      build: 'balanced',
      reachIn: 72,
      stance: 'orthodox',
      gymId: 'nick-diaz-academy',
      presetKey: 'prospect',
      allocation: allocateForBackground('muay-thai', 360),
      startingRecord: { wins: 4, losses: 1 },
      fightingBackground: 'muay-thai',
      personalityTraits: ['calm', 'disciplined', 'fearless'],
      signatureTechniques: ['left-body-kick', 'thai-clinch-knee'],
    },
    seed,
    snapshot.meta.snapshotDate
  );
  return createNewGame(snapshot, {
    mode: 'fighter',
    saveName: 'Test Career',
    seed,
    settings: { difficulty: 'normal' },
    createdFighter,
  }).save;
}

describe('world expansion - backgrounds, personality & signatures', () => {
  it('provides 18 backgrounds that allocate exact budget within [15, 90] with zero extra points', () => {
    expect(FIGHTING_BACKGROUNDS.length).toBe(18);
    const budget = 360;
    for (const bg of FIGHTING_BACKGROUNDS) {
      const r = allocateForBackground(bg.id, budget);
      const total = RATING_KEYS.reduce((s, k) => s + r[k], 0);
      expect(total).toBe(budget);
      for (const k of RATING_KEYS) {
        expect(r[k]).toBeGreaterThanOrEqual(15);
        expect(r[k]).toBeLessThanOrEqual(90);
      }
      const sigs = signaturesForBackground(bg.id);
      expect(sigs.length).toBeGreaterThan(0);
    }
  });

  it('defines selectable personality traits and enforces conflict pairs', () => {
    expect(SELECTABLE_PERSONALITY_TRAITS.length).toBeGreaterThanOrEqual(20);
    expect(SELECTABLE_PERSONALITY_TRAITS).toContain('calm');
    expect(SELECTABLE_PERSONALITY_TRAITS).toContain('showman');
    expect(SELECTABLE_PERSONALITY_TRAITS).toContain('fearless');
    expect(SELECTABLE_PERSONALITY_TRAITS).toContain('perfectionist');
    const hasCalmConflict = TRAIT_CONFLICTS.some(
      ([a, b]) => (a === 'calm' && b === 'hot-tempered') || (a === 'hot-tempered' && b === 'calm')
    );
    expect(hasCalmConflict).toBe(true);
  });

  it('applies relative signature bonus (1.07 to 1.10) only in valid positions and action keys', () => {
    const valid = signatureBonusForAction(['sig-rnc'], 'rear-naked-choke', 'back-control');
    expect(valid).not.toBeNull();
    expect(valid!.multiplier).toBeGreaterThanOrEqual(1.07);
    expect(valid!.multiplier).toBeLessThanOrEqual(1.1);

    const wrongPos = signatureBonusForAction(['sig-rnc'], 'rear-naked-choke', 'long-range');
    expect(wrongPos).toBeNull();

    const wrongAction = signatureBonusForAction(['sig-rnc'], 'jab', 'long-range');
    expect(wrongAction).toBeNull();
  });
});

describe('world expansion - gyms, Nick Diaz Academy & hireable coaches', () => {
  it('populates every gym with non-Unknown city & country and fixes flagship locations', () => {
    const save = makeTestSave();
    ensureGymLocationsAndNickDiazAcademy(save);

    const gyms = Object.values(save.gyms);
    const missingCity = gyms.filter((g) => !g.city || g.city === 'Unknown');
    const missingCountry = gyms.filter((g) => !g.country || g.country === 'Unknown');
    expect(missingCity).toHaveLength(0);
    expect(missingCountry).toHaveLength(0);

    const att = gyms.find((g) => g.name.toLowerCase().includes('american top team'));
    expect(att?.country).toBe('United States');
    const ckb = gyms.find((g) => g.name.toLowerCase().includes('city kickboxing'));
    expect(ckb?.country).toBe('New Zealand');
    const sbg = gyms.find((g) => g.name.toLowerCase().includes('sbg ireland'));
    expect(sbg?.country).toBe('Ireland');
    const aka = gyms.find((g) => g.name.toLowerCase().includes('american kickboxing academy'));
    expect(aka?.country).toBe('United States');

    const nda = save.gyms[NICK_DIAZ_ACADEMY_ID];
    expect(nda).toBeDefined();
    expect(nda.city).toBe('Stockton');
    expect(nda.country).toBe('United States');
    const ndaStaffNames = nda.staffIds.map((id) => save.staff[id]?.name).filter(Boolean);
    expect(ndaStaffNames).toContain('Randy Spence');
    expect(ndaStaffNames).toContain('Nick Diaz');
  });

  it('includes Nate Diaz and 17 real coaches in hireable pool while excluding Nick Diaz', () => {
    const save = makeTestSave();
    const pool = availablePersonalCoaches(save);
    const names = pool.map((c) => c.name);
    expect(REAL_HIREABLE_COACHES.length).toBeGreaterThanOrEqual(18);
    expect(names).toContain('Nate Diaz');
    expect(names).toContain('John Danaher');
    expect(names).toContain('Firas Zahabi');
    expect(names).toContain('Javier Mendez');
    expect(names).toContain('Trevor Wittman');
    expect(names).toContain('Eugene Bareman');
    expect(names).not.toContain('Nick Diaz');
  });

  it('runs reason-driven NPC gym switches without crashing or moving player fighters', () => {
    const save = makeTestSave();
    const playerId = save.player.fighterId!;
    const playerGymBefore = save.fighters[playerId].gymId;
    const moves = runNpcGymSwitches(save, new Rng(1234), 3);
    expect(moves.every((m) => m.fighterId !== playerId)).toBe(true);
    expect(save.fighters[playerId].gymId).toBe(playerGymBefore);
  });
});

describe('world expansion - inbox, faceoffs, DWCS & TUF pathways', () => {
  it('returns contextual replies adapted to sender, message text, and traits', () => {
    const coachReplies = contextualRepliesFor(
      { sender: 'head-coach', category: 'gym', subject: 'Camp plan', body: 'Ready for sparring rounds?' },
      ['aggressive']
    );
    expect(coachReplies.length).toBeGreaterThanOrEqual(2);
    expect(coachReplies.some((c) => c.label.toLowerCase().includes('sparring'))).toBe(true);

    const fighterReplies = contextualRepliesFor(
      { sender: 'fighter', category: 'news', subject: 'Callout', body: 'See you soon.' },
      ['calm']
    );
    expect(fighterReplies.some((c) => c.label.toLowerCase().includes('cool'))).toBe(true);
  });

  it('generates distinct faceoff behavior based on personality, rivalry, stakes, and mood', () => {
    const save = makeTestSave();
    const f = save.fighters[save.player.fighterId!];
    const rival = { ...f, id: 'opp-1', name: 'Test Rival', personality: { ...f.personality!, traits: ['hot-tempered' as const] } };
    const humble = { ...f, id: 'opp-2', name: 'Calm Rival', personality: { ...f.personality!, traits: ['humble' as const] } };
    const hot = describeFaceoffBehavior(rival, f, 80, true, true);
    const chill = describeFaceoffBehavior(humble, f, 5, false, false);
    expect(hot).not.toBe(chill);
    expect(hot.toLowerCase()).toContain('belt');
  });

  it('handles DWCS non-guaranteed wins and TUF bracket progression', () => {
    const save = makeTestSave();
    const f = save.fighters[save.player.fighterId!];
    f.circuit = 'nordic:pro';
    f.record = { wins: 5, losses: 1, draws: 0, noContests: 0 };
    f.winStreak = 3;
    const elig = evaluateDwcsEligibility(save, f);
    expect(typeof elig.eligible).toBe('boolean');

    // A safe decision win with low excitement must NOT guarantee a contract.
    const safeWin = resolveDwcsAppearance(save, f, { won: true, finished: false, excitementScore: 42 });
    expect(safeWin.contractEarned).toBe(false);

    // Clear regional circuit contract status for TUF simulation test.
    f.circuit = 'nordic:pro';
    f.contractId = null;
    ensurePathwaysState(save);
    const tuf = startTufSeason(save, f);
    expect(tuf).not.toBeNull();
    expect(tuf!.matches.length).toBeGreaterThanOrEqual(4);
    expect(tuf!.coaches.teamACoach).toBeTruthy();
    expect(tuf!.coaches.teamBCoach).toBeTruthy();

    const r1 = advanceTufRound(save);
    expect(r1.ok).toBe(true);
    const r2 = advanceTufRound(save);
    expect(r2.ok).toBe(true);
    const r3 = advanceTufRound(save);
    expect(r3.ok).toBe(true);
    expect(save.pathways!.tufHistory.length).toBe(1);
    expect(save.pathways!.tufHistory[0].championId).toBeTruthy();
  });
});

describe('world expansion - EUR economy, housing, vehicles, relocation & migration v25', () => {
  it('formats money in EUR and excludes gear/nutrition from optional expenses', () => {
    expect(formatMoney(1250)).toContain('€');
    expect(HOUSING_CATALOG.length).toBe(8);
    expect(CAR_CATALOG.length).toBe(20);
    for (const item of OPTIONAL_CAREER_EXPENSES) {
      expect(item.label.toLowerCase()).not.toContain('gear');
      expect(item.label.toLowerCase()).not.toContain('nutrition');
    }
  });

  it('supports housing, cars, service/repair, selling, and relocation without changing nationality', () => {
    const save = makeTestSave();
    const f = save.fighters[save.player.fighterId!];
    save.finance!.cash = 500_000;
    const origNationality = f.country;

    const hRes = acquireHousing(save, f, 'apartment', 'own');
    expect(hRes.ok).toBe(true);
    f.housing!.condition = 70;
    expect(repairHousing(save, f).ok).toBe(true);

    const cRes = buyCar(save, f, 'BMW', true);
    expect(cRes.ok).toBe(true);
    expect(monthlyLifestyleCost(f)).toBeGreaterThan(0);
    f.cars![0].condition = 75;
    expect(serviceCar(save, f, f.cars![0].id).ok).toBe(true);
    expect(sellCar(save, f, f.cars![0].id).ok).toBe(true);
    expect(sellOwnedHousing(save, f).ok).toBe(true);

    const reloc = relocateFighter(save, f, 'Spain');
    expect(reloc.ok).toBe(true);
    expect(f.residenceCountry).toBe('Spain');
    expect(f.country).toBe(origNationality);
  });

  it('migrates a v24 save cleanly to v25 without losing fighter history or locations', () => {
    const save = makeTestSave();
    save.schemaVersion = 24;
    const playerId = save.player.fighterId!;
    save.fighters[playerId].record = { wins: 9, losses: 2, draws: 0, noContests: 0 };
    delete save.pathways;
    delete save.gyms[NICK_DIAZ_ACADEMY_ID];

    const migrated = migrateSave(save);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(25);
    expect(migrated.fighters[playerId].record.wins).toBe(9);
    expect(migrated.fighters[playerId].residenceCountry).toBeTruthy();
    expect(migrated.gyms[NICK_DIAZ_ACADEMY_ID]).toBeDefined();
    expect(migrated.pathways).toBeDefined();
    const unknownCities = Object.values(migrated.gyms).filter((g) => !g.city || g.city === 'Unknown');
    expect(unknownCities).toHaveLength(0);
  });
});
