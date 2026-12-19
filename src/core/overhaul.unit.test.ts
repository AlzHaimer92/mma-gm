import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from './config/branding';
import { FEATURED_PROMOTION_IDS, NORDIC_COUNTRIES, promotionsForCountry, REGIONAL_PROMOTION_BY_ID } from './config/regional';
import { buildCreatedFighter, createNewGame } from './world/newgame';
import { CREATION_PRESETS } from './world/generator';
import { loadSnapshot } from './testing/fixtures';
import { applyFameChange, generateFame } from './world/identity';
import { hasActiveContract, signContractOffer } from './world/economy';
import { generateRegionalFighter, offerCallUp, openFreeAgencyOffers, runAnnualProspectIntake, signPromotionOffer } from './world/regional';
import { switchGym } from './world/gyms';
import { advancePersonalCoachMonth, availablePersonalCoaches, firePersonalCoach, hirePersonalCoach, personalCoachModifiers } from './world/personal-coach';
import { answerQuestion, createSession } from './world/presser';
import { simulateFight } from './sim/engine';
import { COMBINATION_ACTIONS } from './sim/strikes';
import { tryLearnNewTechnique } from './world/development';
import { addDays } from './types/common';

function createFighterSave(seed = 777, regionalPromotionId?: string, age = 22) {
  const snap = loadSnapshot();
  const preset = CREATION_PRESETS.find((p) => p.key === 'balanced-prospect')!;
  const even = Math.floor(preset.points / 6);
  const created = buildCreatedFighter(
    {
      firstName: 'Mika',
      lastName: 'Virtanen',
      nickname: 'The North',
      country: 'Finland',
      hometown: 'Helsinki',
      age,
      heightIn: 71,
      walkingWeightLb: 170,
      divisionId: 'lightweight',
      build: 'balanced',
      reachIn: 73,
      stance: 'orthodox',
      gymId: null,
      presetKey: preset.key,
      allocation: { striking: even, grappling: even, wrestling: even, submissions: even, cardio: even, durability: even },
      startingRecord: preset.startingRecord,
    },
    seed,
    snap.meta.snapshotDate
  );
  return createNewGame(snap, {
    saveName: 'overhaul-test',
    seed,
    mode: 'fighter',
    createdFighter: created,
    regionalPromotionId,
  }).save;
}

describe('Create a Fighter overhaul', () => {
  it('uses UFC branding and includes all 7 requested featured promotions including ICE CAGE', () => {
    expect(PROMOTION_ABBREVIATION).toBe('UFC');
    expect(PROMOTION_NAME).toBe('Ultimate Fighting Championship');

    const expectedIds = [
      'rp-lfa',
      'rp-cage-warriors',
      'rp-cffc',
      'rp-ksw',
      'rp-ares-fc',
      'rp-uae-warriors',
      'rp-ice-cage',
    ];
    for (const id of expectedIds) {
      expect(FEATURED_PROMOTION_IDS).toContain(id);
      expect(REGIONAL_PROMOTION_BY_ID[id]).toBeDefined();
      expect(REGIONAL_PROMOTION_BY_ID[id].featured).toBe(true);
    }
    expect(REGIONAL_PROMOTION_BY_ID['rp-ice-cage'].name).toBe('ICE CAGE');
    expect(REGIONAL_PROMOTION_BY_ID['rp-ice-cage'].nordicPipeline).toBe(true);

    for (const country of NORDIC_COUNTRIES) {
      const list = promotionsForCountry(country, 'europe');
      expect(list[0].id).toBe('rp-ice-cage');
    }
  });

  it('recruits mostly Finnish and Nordic fighters for ICE CAGE', () => {
    const save = createFighterSave(101, 'rp-ice-cage', 21);
    const rng = new Rng(202);
    const nordic = new Set(NORDIC_COUNTRIES);
    let fiCount = 0;
    let nordicCount = 0;
    const total = 60;
    for (let i = 0; i < total; i++) {
      const f = generateRegionalFighter(save, rng, REGIONAL_PROMOTION_BY_ID['rp-ice-cage'], 'lightweight');
      if (f.country === 'Finland') fiCount++;
      if (nordic.has(f.country)) nordicCount++;
    }
    expect(fiCount).toBeGreaterThanOrEqual(20);
    expect(nordicCount).toBeGreaterThanOrEqual(38);
  });

  it('generates annual young prospects aged mostly 18 to 23 into smaller promotions', () => {
    const save = createFighterSave(303, 'rp-ice-cage', 20);
    const beforeIds = new Set(Object.keys(save.fighters));
    const headlines: string[] = [];
    const addedCount = runAnnualProspectIntake(save, new Rng(404), headlines);
    expect(addedCount).toBeGreaterThanOrEqual(10);
    expect(addedCount).toBeLessThanOrEqual(14);
    const added = Object.values(save.fighters).filter((f) => !beforeIds.has(f.id));
    expect(added.length).toBe(addedCount);
    const young = added.filter((f) => {
      const age = f.birthDate ? Number(save.date.slice(0, 4)) - Number(f.birthDate.slice(0, 4)) : (f.ageAtSnapshot ?? 25);
      return age >= 18 && age <= 24;
    });
    expect(young.length).toBeGreaterThanOrEqual(Math.floor(added.length * 0.8));
  });

  it('enforces one active exclusive contract and supports multi-promotion free agency switching', () => {
    const save = createFighterSave(505, 'rp-ice-cage', 22);
    const me = save.fighters[save.player.fighterId!];
    expect(hasActiveContract(save, me)).toBe(true);

    const oldContract = save.contracts[me.contractId!]!;
    oldContract.fightsRemaining = 0;
    oldContract.status = 'expired';
    expect(hasActiveContract(save, me)).toBe(false);

    const offers = openFreeAgencyOffers(save, me, REGIONAL_PROMOTION_BY_ID['rp-ice-cage'], new Rng(606));
    expect(offers.length).toBeGreaterThanOrEqual(2);
    const competitor = offers.find((o) => !o.isRenewal && o.promotionId && o.promotionId !== 'rp-ice-cage');
    expect(competitor).toBeDefined();

    const signed = signPromotionOffer(save, me, competitor!, null);
    expect(signed.status).toBe('active');
    expect(me.circuit).toBe(competitor!.promotionId);
    const stillOpen = Object.values(save.contractOffers).filter((o) => o.fighterId === me.id && o.status === 'open');
    expect(stillOpen.length).toBe(0);
    const activeContracts = Object.values(save.contracts).filter((c) => c.fighterId === me.id && c.status === 'active');
    expect(activeContracts.length).toBe(1);

    const callUp = offerCallUp(save, me, new Rng(607), 'Ready for the big show');
    expect(callUp).toBeTruthy();
    signContractOffer(save, me, callUp!, null);
    const activeAfter = Object.values(save.contracts).filter((c) => c.fighterId === me.id && c.status === 'active');
    expect(activeAfter.length).toBe(1);
  });

  it('scales fame gains by promotion tier and applies diminishing returns at high recognition', () => {
    const save = createFighterSave(707, undefined, 24);
    const baseA = save.fighters[save.player.fighterId!];
    const baseFame = baseA.fame ?? generateFame(new Rng(1), baseA);
    const baseB = { ...baseA, fame: { ...baseFame, recognition: 20 } };
    const low = { ...baseA, fame: { ...baseFame, recognition: 20 } };
    const high = { ...baseA, fame: { ...baseFame, recognition: 78 } };

    const change = { recognition: 10, favorability: 0, controversy: 0, hardcore: 0, casual: 0, reasons: ['test'] };
    applyFameChange(baseB, change, 1);
    applyFameChange(low, change, 0.35);
    applyFameChange(high, change, 1);

    expect(low.fame.recognition - 20).toBeLessThan(baseB.fame.recognition - 20);
    expect(high.fame.recognition - 78).toBeLessThan(baseB.fame.recognition - 20);
  });

  it('executes new striking combinations, leg entanglements, and new submissions across simulated fights', () => {
    const save = createFighterSave(808, undefined, 25);
    const fighters = Object.values(save.fighters).filter((f) => !f.retired && f.divisionId === 'lightweight').slice(0, 6);
    const fA = {
      ...fighters[0],
      ratings: { ...fighters[0].ratings, striking: 85, submissions: 88, grappling: 88, wrestling: 88, cardio: 88 },
      learnedTechniques: [...COMBINATION_ACTIONS, 'toe-hold', 'ezekiel-choke'],
      tendencies: { ...fighters[0].tendencies, takedownSeek: 0.85, submissionHunt: 0.9 },
    };
    const fB = {
      ...fighters[1],
      ratings: { ...fighters[1].ratings, striking: 82, submissions: 88, grappling: 86, wrestling: 86, cardio: 88 },
      learnedTechniques: [...COMBINATION_ACTIONS, 'toe-hold', 'ezekiel-choke'],
      tendencies: { ...fighters[1].tendencies, takedownSeek: 0.85, submissionHunt: 0.9 },
    };

    let comboHits = 0;
    let sawLegEntanglement = false;
    const seenSubs = new Set<string>();
    for (let s = 1; s <= 50; s++) {
      const res = simulateFight({
        boutId: `sim-${s}`,
        eventId: 'ev-test',
        date: save.date,
        divisionId: 'lightweight',
        scheduledRounds: 3,
        isTitleFight: false,
        isInterimTitleFight: false,
        titleIneligibleFighterIds: [],
        contractedWeightLb: 155,
        a: { fighter: fA, gamePlan: s <= 25 ? ['pressure'] : ['takedown-pressure'], sharpness: 0.9, tacticalFamiliarity: 0.8, cutQuality: 0.95, campQuality: 0.85, shortNotice: false },
        b: { fighter: fB, gamePlan: s <= 25 ? ['pressure'] : ['submission-hunting'], sharpness: 0.9, tacticalFamiliarity: 0.8, cutQuality: 0.95, campQuality: 0.85, shortNotice: false },
        settings: save.settings,
        seed: s * 37,
      });
      comboHits += (res.totalsA?.combinations ?? 0) + (res.totalsB?.combinations ?? 0);
      if (res.method === 'submission' && res.submissionName) seenSubs.add(res.submissionName);
      for (const e of res.events) {
        if (e.tags?.includes('leg-entry')) sawLegEntanglement = true;
      }
    }
    expect(comboHits).toBeGreaterThan(10);
    expect(sawLegEntanglement).toBe(true);
    expect(seenSubs.size).toBeGreaterThan(0);

    const learner = { ...fighters[2], learnedTechniques: [], ratings: { ...fighters[2].ratings, striking: 80, submissions: 80, grappling: 80, wrestling: 80 } };
    let learnedAny = false;
    const lrng = new Rng(999);
    for (let i = 0; i < 150 && !learnedAny; i++) {
      if (tryLearnNewTechnique(learner, 85, lrng)) learnedAny = true;
    }
    expect(learnedAny).toBe(true);
  });

  it('tracks gym switch adaptation date and personal head coach synergy & modifiers', () => {
    const save = createFighterSave(909, undefined, 23);
    const me = save.fighters[save.player.fighterId!];
    const gyms = Object.values(save.gyms);
    const otherGym = gyms.find((g) => g.id !== me.gymId)!;

    if (save.finance) save.finance.cash = 50000;
    const coaches = availablePersonalCoaches(save);
    expect(coaches.length).toBeGreaterThanOrEqual(5);
    const coach = { ...coaches[0], affiliatedGymId: me.gymId };

    expect(hirePersonalCoach(save, me, coach).ok).toBe(true);
    const startMods = personalCoachModifiers(me, 'striking');
    expect(startMods.coachingBonus).toBeGreaterThanOrEqual(0);

    for (let m = 0; m < 6; m++) advancePersonalCoachMonth(me, false);
    expect(me.personalCoach!.monthsTogether).toBe(6);
    expect(me.personalCoach!.synergy).toBeGreaterThan(20);
    const laterMods = personalCoachModifiers(me, 'striking');
    expect(laterMods.planFamiliarityBonus).toBeGreaterThanOrEqual(startMods.planFamiliarityBonus);

    save.date = addDays(save.date, 30);
    const synBefore = me.personalCoach!.synergy;
    const res = switchGym(save, me, otherGym.id);
    expect(res.ok).toBe(true);
    expect(me.gymJoinedOn).toBe(save.date);
    expect(me.personalCoach!.synergy).toBeLessThan(synBefore);

    expect(firePersonalCoach(me).ok).toBe(true);
    expect(me.personalCoach).toBeNull();
  });

  it('supports new press conference tones and context-gated questions cleanly', () => {
    const save = createFighterSave(1111, undefined, 24);
    const me = save.fighters[save.player.fighterId!];
    const opp = Object.values(save.fighters).find((f) => f.id !== me.id && f.divisionId === me.divisionId)!;
    const evId = 'ev-test-presser';
    const boutId = 'bout-test-presser';
    save.events[evId] = {
      id: evId,
      name: 'UFC 310',
      date: save.date,
      city: 'Helsinki',
      venue: 'Test Arena',
      country: 'Finland',
      kind: 'numbered',
      boutIds: [boutId],
      status: 'completed',
      isSimulated: true,
    } as any;
    save.bouts[boutId] = {
      id: boutId,
      eventId: evId,
      date: save.date,
      bookedOn: addDays(save.date, -45),
      divisionId: me.divisionId,
      fighterAId: me.id,
      fighterBId: opp.id,
      scheduledRounds: 3,
      isTitleFight: false,
      isInterimTitleFight: false,
      isMainEvent: true,
      cardOrder: 1,
      status: 'completed',
    } as any;
    save.history.results[boutId] = {
      boutId,
      eventId: evId,
      date: save.date,
      winnerId: me.id,
      loserId: opp.id,
      method: 'decision-unanimous',
    } as any;
    const session = createSession(save, boutId, 'post-fight-press', new Rng(42));
    expect(session).not.toBeNull();
    expect(session!.questions.length).toBeGreaterThan(0);
    for (const q of session!.questions) {
      for (const ans of q.answers) {
        if (['humble', 'calm', 'diplomatic'].includes(ans.tone)) {
          const reaction = answerQuestion(save, session!.id, q.id, ans.key, new Rng(77));
          expect(reaction).toBeTruthy();
        }
      }
    }
  });
});
