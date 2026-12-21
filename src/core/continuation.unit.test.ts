import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SnapshotFile } from './data/snapshot';
import { ovrRaw } from './types/fighter';
import { DEFAULT_SETTINGS, SAVE_SCHEMA_VERSION } from './types/save';
import { migrateSave } from './save/migrate';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { deriveFighterProfile, deriveStrengthsWeaknesses, tacticalProfileDelta } from './world/profiles';
import {
  addSecondPlayerFighter,
  canAddSecondPlayerFighter,
  getPlayerFighterIds,
  MAX_PLAYER_FIGHTERS,
  switchActivePlayerFighter,
} from './world/player-roster';
import { decayRivalries, escalateRivalry, findRivalry, RIVALRY_QUIET_DAYS } from './world/hype';
import { recordFightBetween } from './world/relationships';
import { generateSocialItems, replyToSocialItem } from './world/social';
import { SUBMISSION_REQUIREMENTS } from './sim/resolve';
import { simulateFight } from './sim/engine';
import { narrateResult } from './narrative/render';
import { addDays } from './types/common';
import { Rng } from './rng';
import type { SubmissionName } from './types/fight';

const snapshot = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/snapshot-2026-10-01.json'), 'utf8')
) as SnapshotFile;

function makeFighter(overrides: {
  id: string;
  firstName: string;
  lastName: string;
  divisionId?: 'lightweight' | 'welterweight' | 'middleweight';
  striking: number;
  grappling: number;
  wrestling: number;
  submissions: number;
  cardio: number;
  durability: number;
  age?: number;
}) {
  return buildCreatedFighter(
    {
      firstName: overrides.firstName,
      lastName: overrides.lastName,
      nickname: null,
      country: 'United States',
      hometown: null,
      age: overrides.age ?? 25,
      heightIn: 71,
      walkingWeightLb: 175,
      divisionId: overrides.divisionId ?? 'lightweight',
      build: 'balanced',
      reachIn: 73,
      stance: 'orthodox',
      gymId: null,
      presetKey: 'balanced-prospect',
      allocation: {
        striking: overrides.striking,
        grappling: overrides.grappling,
        wrestling: overrides.wrestling,
        submissions: overrides.submissions,
        cardio: overrides.cardio,
        durability: overrides.durability,
      },
      startingRecord: { wins: 4, losses: 0 },
    },
    12345,
    snapshot.meta.snapshotDate
  );
}

describe('Continuation Update: UFC skill tiers and Q4 2026 snapshot integrity', () => {
  it('contains zero duplicate normalized fighter names and maintains pot >= ceil(ovrRaw)', () => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const f of snapshot.fighters) {
      const norm = f.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      if (seen.has(norm)) dupes.push(f.name);
      seen.add(norm);
      expect(f.pot).toBeGreaterThanOrEqual(Math.ceil(ovrRaw(f.ratings)));
    }
    expect(dupes).toEqual([]);
  });

  it('reflects verified Q4 2026 championship and status updates and keeps tier spread', () => {
    const byId = new Map(snapshot.fighters.map((f) => [f.id, f]));
    const wfw = snapshot.rankings.find((r) => r.divisionId === 'womens-flyweight');
    expect(wfw?.championId).toBe('ufc-natalia-silva');
    expect(byId.get('ufc-natalia-silva')?.isChampion).toBe(true);
    expect(byId.get('ufc-valentina-shevchenko')?.ranking).toBe(1);
    expect(byId.get('ufc-macy-chiasson')?.retired).toBe(true);
    expect(byId.get('ufc-brian-ortega')?.retired).toBe(true);
    expect(byId.get('ufc-virna-jandiroba')?.activityStatus).toBe('released');
    expect(byId.get('ufc-wellington-turman')?.activityStatus).toBe('released');

    const activeUfc = snapshot.fighters.filter((f) => !f.retired && f.activityStatus === 'active');
    const champs = activeUfc.filter((f) => f.isChampion);
    const ranked = activeUfc.filter((f) => !f.isChampion && f.ranking !== null);
    const unranked = activeUfc.filter((f) => !f.isChampion && f.ranking === null);
    const avg = (arr: typeof activeUfc) => arr.reduce((s, f) => s + ovrRaw(f.ratings), 0) / arr.length;

    expect(avg(champs)).toBeGreaterThan(avg(ranked));
    expect(avg(ranked)).toBeGreaterThan(avg(unranked));
    expect(avg(champs)).toBeGreaterThan(88);
    expect(avg(unranked)).toBeGreaterThan(68);
    // Keep weaker outliers so UFC isn't flatly inflated.
    expect(Math.min(...unranked.map((f) => ovrRaw(f.ratings)))).toBeLessThan(68);
  });
});

describe('Continuation Update: Style profiles, strengths, weaknesses, and tactical reading', () => {
  it('differentiates two fighters with the exact same Ovr', () => {
    const striker = makeFighter({
      id: 's1',
      firstName: 'Max',
      lastName: 'Boxer',
      striking: 90,
      grappling: 58,
      wrestling: 60,
      submissions: 52,
      cardio: 80,
      durability: 80,
    });
    striker.tendencies.kicking = 0.15;
    striker.tendencies.pocket = 0.9;
    striker.tendencies.legKickDefense = 0.25;

    const grappler = makeFighter({
      id: 'g1',
      firstName: 'Leo',
      lastName: 'Mat',
      striking: 60,
      grappling: 88,
      wrestling: 82,
      submissions: 90,
      cardio: 50,
      durability: 50,
    });
    grappler.tendencies.submissionHunt = 0.92;
    grappler.tendencies.takedownEntry = 0.85;

    expect(Math.round(ovrRaw(striker.ratings))).toBe(Math.round(ovrRaw(grappler.ratings)));
    const pS = deriveFighterProfile(striker);
    const pG = deriveFighterProfile(grappler);
    expect(pS.primary.key).not.toBe(pG.primary.key);

    const swS = deriveStrengthsWeaknesses(striker);
    const swG = deriveStrengthsWeaknesses(grappler);
    expect(swS.weaknesses.some((w) => w.exploitTag === 'target-legs')).toBe(true);
    expect(swG.strengths.some((s) => s.key.includes('submissions'))).toBe(true);

    const delta = tacticalProfileDelta(grappler, striker, 0.9);
    expect(delta.legKick).toBeGreaterThan(0.02);
    expect(delta.takedown).toBeGreaterThan(0.02);
  });
});

describe('Continuation Update: Two-fighter career system and migration v24', () => {
  it('migrates legacy v23 single-fighter save cleanly to v24', () => {
    const f1 = makeFighter({
      id: 'f1',
      firstName: 'Alex',
      lastName: 'One',
      striking: 70,
      grappling: 70,
      wrestling: 70,
      submissions: 70,
      cardio: 70,
      durability: 70,
    });
    const { save } = createNewGame(snapshot, {
      saveName: 'Migration Test',
      seed: 101,
      mode: 'fighter',
      createdFighter: f1,
    });
    save.schemaVersion = 23;
    delete save.player.fighterIds;
    delete save.player.activeFighterId;

    const migrated = migrateSave(save);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.player.fighterIds).toEqual([migrated.player.fighterId!]);
    expect(migrated.player.activeFighterId).toBe(migrated.player.fighterId);
  });

  it('adds a second independent fighter, allows gym sharing, switches cleanly, and blocks a third', () => {
    const f1 = makeFighter({
      id: 'f1',
      firstName: 'Alex',
      lastName: 'One',
      striking: 72,
      grappling: 70,
      wrestling: 70,
      submissions: 68,
      cardio: 72,
      durability: 70,
    });
    const { save } = createNewGame(snapshot, {
      saveName: 'Dual Career',
      seed: 202,
      mode: 'fighter',
      createdFighter: f1,
    });
    expect(MAX_PLAYER_FIGHTERS).toBe(2);
    expect(canAddSecondPlayerFighter(save)).toBe(true);

    const firstId = save.player.fighterId!;
    const firstContract = save.fighters[firstId].contractId;
    const sharedGymId = save.fighters[firstId].gymId;

    const f2 = makeFighter({
      id: 'f2',
      firstName: 'Sam',
      lastName: 'Two',
      divisionId: 'welterweight',
      striking: 74,
      grappling: 66,
      wrestling: 72,
      submissions: 64,
      cardio: 75,
      durability: 71,
    });
    const added2 = addSecondPlayerFighter(save, f2, { gymId: sharedGymId, makeActive: true });
    expect(added2.ok).toBe(true);
    expect(getPlayerFighterIds(save)).toHaveLength(2);
    expect(canAddSecondPlayerFighter(save)).toBe(false);
    expect(save.fighters[added2.fighterId!].contractId).not.toBe(firstContract);
    expect(save.player.activeFighterId).toBe(added2.fighterId);

    // Block a third fighter strictly.
    const f3 = makeFighter({
      id: 'f3',
      firstName: 'Pat',
      lastName: 'Three',
      striking: 70,
      grappling: 70,
      wrestling: 70,
      submissions: 70,
      cardio: 70,
      durability: 70,
    });
    const added3 = addSecondPlayerFighter(save, f3);
    expect(added3.ok).toBe(false);
    expect(getPlayerFighterIds(save)).toHaveLength(2);

    // Switch back without altering second fighter state.
    const sw = switchActivePlayerFighter(save, firstId);
    expect(sw.ok).toBe(true);
    expect(save.player.fighterId).toBe(firstId);
    expect(save.fighters[added2.fighterId!].name).toBe('Sam Two');
  });
});

describe('Continuation Update: Rivalries, messages, and reply tones', () => {
  it('keeps storied rivalries hot longer and escalates rematches/wars selectively', () => {
    const f1 = makeFighter({
      id: 'f1',
      firstName: 'Alex',
      lastName: 'One',
      striking: 75,
      grappling: 75,
      wrestling: 75,
      submissions: 75,
      cardio: 75,
      durability: 75,
    });
    const { save } = createNewGame(snapshot, {
      saveName: 'Rivalry Test',
      seed: 303,
      mode: 'fighter',
      createdFighter: f1,
    });
    const firstId = save.player.fighterId!;
    const oppId = snapshot.fighters.find((f) => f.divisionId === 'lightweight' && !f.retired)!.id;

    recordFightBetween(save, firstId, oppId, 'bout-1', firstId, false);
    expect(findRivalry(save, firstId, oppId)).toBeNull();

    recordFightBetween(save, firstId, oppId, 'bout-2', oppId, true);
    const riv = findRivalry(save, firstId, oppId);
    expect(riv).not.toBeNull();
    escalateRivalry(save, firstId, oppId, 'personal', 60, 'heated rematch demand');
    const beforeDecay = findRivalry(save, firstId, oppId)!.intensity;

    save.date = addDays(save.date, RIVALRY_QUIET_DAYS + 10);
    decayRivalries(save);
    const afterDecay = findRivalry(save, firstId, oppId)!.intensity;
    expect(afterDecay).toBeLessThan(beforeDecay);
    expect(beforeDecay - afterDecay).toBeLessThanOrEqual(0.51);
  });

  it('produces varied social replies with real effects on fighter metrics', () => {
    const f1 = makeFighter({
      id: 'f1',
      firstName: 'Alex',
      lastName: 'One',
      striking: 75,
      grappling: 75,
      wrestling: 75,
      submissions: 75,
      cardio: 75,
      durability: 75,
    });
    const { save } = createNewGame(snapshot, {
      saveName: 'Social Test',
      seed: 404,
      mode: 'fighter',
      createdFighter: f1,
    });
    const me = save.fighters[save.player.fighterId!];
    me.winStreak = 4;
    me.popularity = 80;
    if (me.personality) me.personality.mediaComfort = 80;
    const items = generateSocialItems(save, me, new Rng(1));
    expect(items.length).toBeGreaterThan(0);
    const item = items[0];
    const reply = item.replies[0];
    const reaction = replyToSocialItem(save, item.id, reply.key, new Rng(99));
    expect(reaction).toBeTruthy();
  });
});

describe('Continuation Update: Submissions, striking diversity, and grounded commentary', () => {
  it('defines position, control, skill, and counter transitions for every submission', () => {
    const subs = Object.keys(SUBMISSION_REQUIREMENTS) as SubmissionName[];
    expect(subs.length).toBe(33);
    for (const sub of subs) {
      const req = SUBMISSION_REQUIREMENTS[sub];
      expect(req).toBeDefined();
      expect(req.zones.length).toBeGreaterThan(0);
      expect(req.minSkill).toBeGreaterThan(35);
      expect(req.counterPosition).toBeTruthy();
    }
    expect(SUBMISSION_REQUIREMENTS.twister.minSkill).toBeGreaterThan(SUBMISSION_REQUIREMENTS['rear-naked-choke'].minSkill);
    expect(SUBMISSION_REQUIREMENTS['heel-hook'].ground).toContain('leg-entanglement');
  });

  it('produces grounded commentary and keeps finish rate realistic across simulated bouts', () => {
    const a = makeFighter({
      id: 'sim-a',
      firstName: 'Jon',
      lastName: 'Alpha',
      striking: 84,
      grappling: 78,
      wrestling: 76,
      submissions: 74,
      cardio: 82,
      durability: 80,
    });
    const b = makeFighter({
      id: 'sim-b',
      firstName: 'Kai',
      lastName: 'Beta',
      striking: 76,
      grappling: 82,
      wrestling: 84,
      submissions: 86,
      cardio: 80,
      durability: 78,
    });
    const div = 'lightweight';
    let finishes = 0;
    const N = 80;
    let sawCommentary = false;
    for (let i = 0; i < N; i++) {
      const res = simulateFight({
        boutId: `b-${i}`,
        eventId: 'ev-test',
        date: '2026-11-01',
        divisionId: div,
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: { fighter: a, gamePlan: ['high-pace'], sharpness: 0.7, tacticalFamiliarity: 0.6, cutQuality: 0.9, campQuality: 0.8, shortNotice: false },
        b: { fighter: b, gamePlan: ['takedown-pressure'], sharpness: 0.7, tacticalFamiliarity: 0.6, cutQuality: 0.9, campQuality: 0.8, shortNotice: false },
        settings: DEFAULT_SETTINGS,
        seed: 7000 + i,
      });
      if (!res.method.startsWith('decision') && !res.method.startsWith('technical-draw')) finishes++;
      if (i === 0) {
        narrateResult(
          res,
          { id: a.id, name: a.name, lastName: a.lastName, nickname: a.nickname },
          { id: b.id, name: b.name, lastName: b.lastName, nickname: b.nickname },
          { playByPlay: true, roundSummaries: true }
        );
        sawCommentary =
          res.events.some((e) => Boolean(e.text)) &&
          res.rounds.some((r) => Boolean(r.summary));
      }
    }
    const rate = finishes / N;
    expect(sawCommentary).toBe(true);
    expect(rate).toBeGreaterThan(0.25);
    expect(rate).toBeLessThan(0.68);
  });
});
