import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import type { SnapshotFile } from './data/snapshot';
import { createNewGame } from './world/newgame';
import { generateFighter } from './world/generator';
import { VERIFIED_FINNISH_GYMS, VERIFIED_ICE_CAGE_FIGHTERS, seedFinnishGyms, seedIceCageFighters } from './data/finnish-data';
import { evolvePersonalityFromBout, personalityRivalryScale } from './world/personality-evolution';
import { buildInsideOctagonPreview, upcomingInsideOctagonPreviews } from './world/inside-octagon';
import { buildCoachCampRecommendation, campPhaseFor } from './world/coach-recommendation';
import { CALL_UP_THRESHOLD, callUpReadiness } from './world/regional';
import { developWeek, evenFocus } from './world/development';
import { addDays } from './types/common';
import { generateCampLife } from './world/camp-life';
import { SUBMISSION_REQUIREMENTS } from './sim/resolve';

const snapshot = JSON.parse(fs.readFileSync('public/data/snapshot-2026-10-01.json', 'utf8')) as SnapshotFile;

function makeFighterGame(seed = 20261219, regionalPromotionId?: string) {
  const rng = new Rng(seed);
  const created = generateFighter(rng, {
    divisionId: 'lightweight',
    targetOvr: 62,
    age: 22,
    today: snapshot.meta.snapshotDate,
    idPrefix: 'plr',
    idNumber: 1,
  });
  created.country = 'Finland';
  created.countryCode = 'FI';
  created.record = { wins: 0, losses: 0, draws: 0, noContests: 0 };
  created.ufcRecord = { wins: 0, losses: 0, draws: 0, noContests: 0 };
  return createNewGame(snapshot, {
    saveName: 'Major Update Test',
    seed,
    mode: 'fighter',
    createdFighter: created,
    regionalPromotionId,
  }).save;
}

describe('Major Update: UFC snapshot, Finnish gyms, and ICE CAGE roster', () => {
  it('excludes released late-2026 fighters from active UFC roster and keeps Abdul Hussein in UFC only', () => {
    const released = ['ufc-giga-chikadze', 'ufc-douglas-silva-de-andrade', 'ufc-william-gomis'];
    for (const id of released) {
      const f = snapshot.fighters.find((x) => x.id === id);
      expect(f?.activityStatus).toBe('released');
      expect(f?.ranking).toBeNull();
    }
    const hussein = snapshot.fighters.find((x) => x.id === 'ufc-abdul-hussein');
    expect(hussein?.activityStatus).toBe('active');
    expect(hussein?.record.wins).toBe(17);
    expect(hussein?.ufcRecord.wins).toBe(2);
    expect(VERIFIED_ICE_CAGE_FIGHTERS.some((f) => f.id.includes('hussein'))).toBe(false);
  });

  it('seeds verified Finnish gyms including Sigma Jiu-Jitsu (Tommi Pulkkanen) without duplicates', () => {
    const save = makeFighterGame(101, 'rp-ice-cage');
    const gyms = Object.values(save.gyms);
    const sigma = gyms.find((g) => g.name === 'Sigma Jiu-Jitsu');
    expect(sigma).toBeDefined();
    expect(sigma?.city).toBe('Lahti');
    const sigmaCoaches = sigma!.staffIds.map((id) => save.staff[id]?.name);
    expect(sigmaCoaches).toContain('Tommi Pulkkanen');

    // Re-running seeders is strictly idempotent.
    const countBefore = Object.keys(save.gyms).length;
    seedFinnishGyms(save, new Rng(102));
    expect(Object.keys(save.gyms).length).toBe(countBefore);
    expect(VERIFIED_FINNISH_GYMS.length).toBeGreaterThanOrEqual(10);
  });

  it('seeds verified ICE CAGE fighters with Niko Korventaus as 0-0-0 pro MMA debutant', () => {
    const save = makeFighterGame(202, 'rp-ice-cage');
    const niko = save.fighters['ic-niko-korventaus'];
    expect(niko).toBeDefined();
    expect(niko.circuit).toBe('rp-ice-cage');
    expect(niko.record.wins).toBe(0);
    expect(niko.record.losses).toBe(0);
    expect(niko.ratings.striking).toBeGreaterThan(niko.ratings.grappling + 20);
    expect(niko.officialStats?.fightingStyle?.toLowerCase()).toContain('not counted as pro mma');

    // Re-running does not duplicate fighters.
    const countBefore = Object.keys(save.fighters).length;
    seedIceCageFighters(save, new Rng(203));
    expect(Object.keys(save.fighters).length).toBe(countBefore);
  });
});

describe('Major Update: Personality evolution', () => {
  it('humbles a young arrogant fighter after a stoppage loss and elevates a respected veteran into a leader', () => {
    const rng = new Rng(303);
    const young = generateFighter(rng, { divisionId: 'lightweight', targetOvr: 72, age: 23, today: '2026-10-01', idNumber: 1 });
    young.personality = {
      traits: ['arrogant', 'confident'],
      charisma: 70,
      mediaComfort: 65,
      ego: 70,
      loyalty: 50,
      moneyMotivation: 50,
      legacyMotivation: 45,
      riskTolerance: 60,
      discipline: 50,
      temper: 60,
      identityDrift: 0,
    };
    const shift1 = evolvePersonalityFromBout(young, { date: '2026-11-01', kind: 'fight-loss', wasFinishLoss: true });
    expect(shift1).not.toBeNull();
    expect(young.personality.traits).not.toContain('arrogant');
    expect(young.personality.traits).toContain('humble');
    expect(personalityRivalryScale(young)).toBeLessThan(1);

    const vet = generateFighter(rng, { divisionId: 'welterweight', targetOvr: 80, age: 34, today: '2026-10-01', idNumber: 2 });
    vet.record = { wins: 18, losses: 5, draws: 0, noContests: 0 };
    vet.fame = {
      recognition: 65,
      favorability: 70,
      controversy: 10,
      hardcoreRespect: 75,
      casualInterest: 55,
      sponsorAppeal: 60,
      mediaFriendliness: 70,
      promotionalTrust: 75,
      drawingPower: 60,
    };
    vet.personality = {
      traits: ['disciplined'],
      charisma: 55,
      mediaComfort: 60,
      ego: 48,
      loyalty: 62,
      moneyMotivation: 45,
      legacyMotivation: 60,
      riskTolerance: 50,
      discipline: 72,
      temper: 40,
      identityDrift: 0,
    };
    const shift2 = evolvePersonalityFromBout(vet, { date: '2026-11-01', kind: 'fight-win' });
    expect(shift2?.addedTrait).toBe('team-oriented');
  });
});

describe('Major Update: Inside the Octagon & Coach Camp Recommendations', () => {
  function attachSampleBout(save: ReturnType<typeof makeFighterGame>, daysAhead = 84) {
    const me = save.fighters[save.player.fighterId!]!;
    const opp = Object.values(save.fighters).find((f) => f.id !== me.id && f.divisionId === me.divisionId && !f.circuit)!;
    const evId = Object.keys(save.events)[0] ?? 'ev-test';
    const boutId = 'bout-test-preview';
    const date = addDays(save.date, daysAhead);
    save.bouts[boutId] = {
      id: boutId,
      eventId: evId,
      date,
      fighterAId: me.id,
      fighterBId: opp.id,
      divisionId: me.divisionId,
      contractedWeightLb: 155,
      scheduledRounds: 5,
      isTitleFight: true,
      isInterimTitleFight: false,
      titleIneligibleFighterIds: [],
      isMainEvent: true,
      isCoMain: false,
      cardSegment: 'main',
      boutOrder: 1,
      isCatchweight: false,
      status: 'scheduled',
      resultId: null,
      bookedOn: save.date,
      replacementHistory: [],
      cancelReason: null,
      purseA: { show: 50000, win: 50000 },
      purseB: { show: 50000, win: 50000 },
      weighInA: null,
      weighInB: null,
      bookingReason: 'Test title preview bout',
    };
    return { me, opp, bout: save.bouts[boutId] };
  }

  it('generates grounded two-analyst previews without mutating world RNG', () => {
    const save = makeFighterGame(404);
    const { bout } = attachSampleBout(save, 35);
    const rngBefore = JSON.stringify(save.rng);
    const previews = upcomingInsideOctagonPreviews(save, 5);
    expect(previews.length).toBeGreaterThan(0);
    const first = previews[0];
    expect(first.dialogue.length).toBeGreaterThanOrEqual(5);
    expect(first.analystPicks.length).toBe(2);
    expect(JSON.stringify(save.rng)).toBe(rngBefore);

    // Striker vs wrestler produces distinct analyst viewpoints.
    const a = generateFighter(new Rng(11), { divisionId: 'lightweight', targetOvr: 78, today: save.date, idNumber: 11 });
    const b = generateFighter(new Rng(12), { divisionId: 'lightweight', targetOvr: 78, today: save.date, idNumber: 12 });
    a.ratings = { striking: 90, grappling: 60, wrestling: 58, submissions: 58, cardio: 76, durability: 75 };
    b.ratings = { striking: 62, grappling: 84, wrestling: 90, submissions: 82, cardio: 78, durability: 76 };
    const matchup = buildInsideOctagonPreview(save, bout, a, b);
    expect(matchup.dialogue.some((d) => d.topic === 'striking')).toBe(true);
    expect(matchup.dialogue.some((d) => d.topic === 'wrestling')).toBe(true);
  });

  it('builds coach recommendations connected to Inside the Octagon and enforces camp phases', () => {
    const save = makeFighterGame(505);
    const { me, opp, bout } = attachSampleBout(save, 84);
    const rec = buildCoachCampRecommendation(save, me, bout, opp);
    expect([6, 8, 10]).toContain(rec.recommendedWeeks);
    expect(rec.analystTieIn).toContain('Inside the Octagon');

    const early = campPhaseFor(1, 8);
    const mid = campPhaseFor(5, 8);
    const taper = campPhaseFor(8, 8);
    expect(early.phase).toBe('foundation');
    expect(mid.phase).toBe('opponent-prep');
    expect(taper.phase).toBe('taper');
    expect(taper.wearScale).toBeLessThan(mid.wearScale);
  });
});

describe('Major Update: Realistic progression, gym conflicts, and submission completeness', () => {
  it('tapers weekly development sharply at high ratings compared to developing ratings', () => {
    const rng = new Rng(606);
    const baseInput = {
      trainingQuality: 0.75,
      focus: evenFocus(),
      coaching: 80,
      partners: { striking: 80, grappling: 80, wrestling: 80, submissions: 80, cardio: 80, durability: 80 },
      activity: 1,
      longevity: 95,
      difficultyScale: 1,
      trainingCapacity: 1,
    };
    const low = generateFighter(new Rng(1), { divisionId: 'lightweight', targetOvr: 62, age: 22, today: '2026-10-01', idNumber: 1 });
    const high = generateFighter(new Rng(1), { divisionId: 'lightweight', targetOvr: 86, age: 22, today: '2026-10-01', idNumber: 2 });
    low.development.hiddenCeiling = 95;
    high.development.hiddenCeiling = 95;
    const dLow = developWeek(low, '2026-10-01', baseInput, new Rng(99), 13);
    const dHigh = developWeek(high, '2026-10-01', baseInput, new Rng(99), 13);
    const sum = (d: Partial<Record<string, number>>) => Object.values(d).reduce<number>((a, b) => a + (b ?? 0), 0);
    expect(sum(dHigh)).toBeLessThan(sum(dLow));
    expect(CALL_UP_THRESHOLD).toBeGreaterThanOrEqual(78);
    expect(Object.keys(SUBMISSION_REQUIREMENTS).length).toBeGreaterThanOrEqual(22);
    for (const name of ['heel-hook', 'kneebar', 'toe-hold', 'calf-slicer', 'anaconda-choke', 'darce-choke', 'north-south-choke', 'ezekiel-choke', 'kimura', 'americana', 'armbar', 'triangle-choke', 'von-flue-choke', 'twister']) {
      expect(SUBMISSION_REQUIREMENTS[name as keyof typeof SUBMISSION_REQUIREMENTS]).toBeDefined();
    }
    void rng;
  });

  it('prevents routine random teammate conflicts in healthy, high-culture gyms', () => {
    const save = makeFighterGame(707, 'rp-ice-cage');
    const me = save.fighters[save.player.fighterId!];
    const sigma = Object.values(save.gyms).find((g) => g.name === 'Sigma Jiu-Jitsu')!;
    me.gymId = sigma.id;
    me.relationships.coach = 82;
    let conflicts = 0;
    for (let i = 0; i < 40; i++) {
      save.date = addDays('2026-10-01', i * 7);
      const made = generateCampLife(save, me, new Rng(900 + i));
      if (made.includes('teammate-conflict')) conflicts++;
    }
    expect(conflicts).toBe(0);

    // Also verifies callUpReadiness blocks brand-new debutants cleanly.
    const readiness = callUpReadiness(save, me);
    expect(readiness.blockers.length).toBeGreaterThan(0);
  });
});
