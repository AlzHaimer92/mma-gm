import type { FighterId, GymId } from '../types/common';
import { addDays, ageOn } from '../types/common';
import { historyRatings, ovrDisplayed, type FightRecord, type Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { PROMOTION_NAME } from '../config/branding';
import { PRO_AGE, REGIONAL_LEVELS, REGIONAL_PROMOTION_BY_ID } from '../config/regional';
import { clamp, Rng } from '../rng';
import { potConfidenceFor } from './development';
import { generateContract } from './economy';
import { seedOpeningBalance, syncActiveFinancePointer } from './finance';
import { moveFighterToGym } from './gyms';
import { resolveStartingGymId } from '../data/starting-gyms';
import { addInboxMessage } from './inbox';
import { updatePot } from './pot';
import {
  AMATEUR,
  championKey,
  circuitRoster,
  ensureRegionalRoster,
  promotionConfig,
  regionalContract,
  regionalStateOf,
  scheduleRegionalCards,
} from './regional';

const emptyRecord = (): FightRecord => ({ wins: 0, losses: 0, draws: 0, noContests: 0 });

/** Maximum number of player-controlled fighters allowed inside one career save. */
export const MAX_PLAYER_FIGHTERS = 2;

/**
 * Returns the deduplicated list of player-controlled fighter ids in this save.
 * Safe on old 1-fighter saves where `player.fighterIds` is absent.
 */
export function getPlayerFighterIds(save: SaveGame): FighterId[] {
  const raw = save.player.fighterIds ?? [];
  const out: FighterId[] = [];
  for (const id of raw) {
    if (id && save.fighters[id] && !out.includes(id)) {
      out.push(id);
    }
    if (out.length >= MAX_PLAYER_FIGHTERS) break;
  }
  if (save.player.fighterId && save.fighters[save.player.fighterId] && !out.includes(save.player.fighterId) && out.length < MAX_PLAYER_FIGHTERS) {
    out.unshift(save.player.fighterId);
  }
  return out;
}

export function isPlayerFighter(save: SaveGame, fighterId: FighterId | null | undefined): boolean {
  if (!fighterId) return false;
  return getPlayerFighterIds(save).includes(fighterId);
}

export function getActivePlayerFighter(save: SaveGame): Fighter | null {
  const active = save.player.activeFighterId ?? save.player.fighterId;
  if (!active) return null;
  return save.fighters[active] ?? null;
}

export function canAddSecondPlayerFighter(save: SaveGame): boolean {
  if (save.player.mode !== 'fighter') return false;
  return getPlayerFighterIds(save).length < MAX_PLAYER_FIGHTERS;
}

/**
 * Ensures `player.fighterIds`, `player.activeFighterId`, and `player.fighterId` remain consistent.
 */
export function syncPlayerFighterPointers(save: SaveGame): void {
  const ids = getPlayerFighterIds(save);
  save.player.fighterIds = ids;
  const active =
    save.player.activeFighterId && ids.includes(save.player.activeFighterId)
      ? save.player.activeFighterId
      : save.player.fighterId && ids.includes(save.player.fighterId)
        ? save.player.fighterId
        : ids[0] ?? null;
  save.player.activeFighterId = active;
  save.player.fighterId = active;
}

/**
 * Switches which of the player's fighters is currently active in the UI without resetting or
 * modifying either fighter's career state.
 */
export function switchActivePlayerFighter(
  save: SaveGame,
  fighterId: FighterId
): { ok: boolean; reason?: string } {
  const ids = getPlayerFighterIds(save);
  if (!ids.includes(fighterId)) {
    return { ok: false, reason: 'That fighter is not part of your career roster.' };
  }
  if (!save.fighters[fighterId]) {
    return { ok: false, reason: 'That fighter no longer exists in this save.' };
  }
  const previousActive = save.player.activeFighterId ?? save.player.fighterId;
  save.player.fighterIds = ids;
  save.player.activeFighterId = fighterId;
  save.player.fighterId = fighterId;
  syncActiveFinancePointer(save, previousActive);
  return { ok: true };
}

export interface AddSecondFighterOptions {
  /** Optional shared or chosen gym id. When omitted, an open local gym is assigned just like Fighter 1. */
  gymId?: GymId | null;
  /** Optional regional promotion id. When omitted, fighter signs a main UFC contract. */
  regionalPromotionId?: string | null;
  /** Switch active view to the newly added fighter immediately. */
  makeActive?: boolean;
}

/**
 * Adds a second independent player-controlled fighter to an existing Create a Fighter save.
 * Refuses a third fighter and guarantees independent contracts, records, gym membership, Pot,
 * rating history, and unique IDs without modifying Player Fighter 1.
 */
export function addSecondPlayerFighter(
  save: SaveGame,
  fighter: Fighter,
  opts: AddSecondFighterOptions = {}
): { ok: boolean; reason?: string; fighterId?: FighterId } {
  if (save.player.mode !== 'fighter') {
    return { ok: false, reason: 'A second fighter can only be added in Create a Fighter mode.' };
  }
  const existingIds = getPlayerFighterIds(save);
  if (existingIds.length >= MAX_PLAYER_FIGHTERS) {
    return { ok: false, reason: `Maximum of ${MAX_PLAYER_FIGHTERS} player fighters per save has been reached.` };
  }

  // Guarantee unique fighter ID even if the caller reused a seed.
  let id = fighter.id;
  if (!id || save.fighters[id]) {
    let seq = (save.counters.playerFighter ?? 1) + 1;
    while (save.fighters[`player-f${seq}`]) seq++;
    save.counters.playerFighter = seq;
    id = `player-f${seq}`;
  }

  const rawGymChoice = opts.gymId ?? fighter.gymId ?? null;
  const chosenGymId = resolveStartingGymId(save, rawGymChoice);
  const copy: Fighter = {
    ...fighter,
    id,
    createdBy: fighter.createdBy ?? 'user',
    nextBoutId: null,
    contractId: null,
    gymId: chosenGymId && save.gyms[chosenGymId] ? chosenGymId : null,
    gymJoinedOn: chosenGymId && save.gyms[chosenGymId] ? save.date : null,
    personalCoach: fighter.personalCoach ?? null,
    fightingBackground: fighter.fightingBackground ?? null,
    signatureTechniques: fighter.signatureTechniques ? [...fighter.signatureTechniques] : [],
    favoriteSubmissions: fighter.favoriteSubmissions ? [...fighter.favoriteSubmissions] : [],
    favoriteCombos: fighter.favoriteCombos ? [...fighter.favoriteCombos] : [],
    mood: fighter.mood ? { ...fighter.mood } : null,
    personality: fighter.personality
      ? { ...fighter.personality, traits: [...fighter.personality.traits] }
      : undefined,
    residenceCountry: fighter.residenceCountry ?? fighter.country,
    record: { ...fighter.record },
    ufcRecord: { ...fighter.ufcRecord },
    methods: { ...fighter.methods },
    ratings: { ...fighter.ratings },
    subAttributes: fighter.subAttributes ? { ...fighter.subAttributes } : undefined,
    movementStyle: fighter.movementStyle,
    eligibleDivisions: [...fighter.eligibleDivisions],
    wear: { ...fighter.wear },
    development: { ...fighter.development },
    amateurRecord: fighter.amateurRecord ? { ...fighter.amateurRecord } : undefined,
  };

  save.fighters[id] = copy;

  const rng = new Rng(save.rng);

  // Validate regional promotion if supplied.
  const regionalId = opts.regionalPromotionId && REGIONAL_PROMOTION_BY_ID[opts.regionalPromotionId] ? opts.regionalPromotionId : null;
  const promotion = regionalId ? promotionConfig(regionalId) : null;

  if (regionalId && promotion) {
    const state = regionalStateOf(save);
    const age = ageOn(copy.birthDate, save.date) ?? copy.ageAtSnapshot ?? 20;
    const amateur = age < PRO_AGE;

    if (!state.playerPromotionId) state.playerPromotionId = promotion.id;
    if (!state.circuits[promotion.id]) {
      state.circuits[promotion.id] = { divisions: [copy.divisionId], eventNumber: rng.int(18, 140) };
    } else if (!state.circuits[promotion.id].divisions.includes(copy.divisionId)) {
      state.circuits[promotion.id].divisions.push(copy.divisionId);
    }

    copy.ufcRecord = emptyRecord();
    copy.octagonDebut = null;
    if (amateur) {
      copy.amateurRecord = { ...copy.record };
      copy.record = emptyRecord();
      copy.methods = { koWins: 0, subWins: 0, decWins: 0, koLosses: 0, subLosses: 0, decLosses: 0 };
      copy.winStreak = 0;
      copy.lossStreak = 0;
      copy.circuit = `${promotion.id}${AMATEUR}`;
    } else {
      copy.amateurRecord = copy.amateurRecord ?? { wins: rng.int(3, 8), losses: rng.int(0, 2), draws: 0, noContests: 0 };
      copy.circuit = promotion.id;
    }

    copy.popularity = clamp(Math.round(copy.popularity * 0.4), 1, 20);
    const level = REGIONAL_LEVELS[promotion.level];
    copy.careerEarnings = amateur ? 0 : Math.round(copy.record.wins * level.baseShowPay * 1.6 + copy.record.losses * level.baseShowPay);

    const contract = regionalContract(save, copy, promotion, amateur);
    save.contracts[contract.id] = contract;
    copy.contractId = contract.id;

    ensureRegionalRoster(save, rng, promotion.id, copy.divisionId);
    state.points[id] = clamp(copy.record.wins * 3 - copy.record.losses * 2, 0, 30);

    // Ensure the promotion's division has a champion if vacant without disturbing existing reigns.
    const key = championKey(promotion.id, copy.divisionId);
    if (!state.champions[key]) {
      const roster = circuitRoster(save, promotion.id, copy.divisionId).filter((f) => f.id !== id);
      const best = [...roster].sort((a, b) => (state.points[b.id] ?? 0) - (state.points[a.id] ?? 0))[0];
      if (best) {
        state.champions[key] = best.id;
        state.reigns.push({
          promotionId: promotion.id,
          divisionId: copy.divisionId,
          fighterId: best.id,
          wonOn: addDays(save.date, -rng.int(40, 300)),
          wonBoutId: null,
          lostOn: null,
          defenses: rng.int(0, 2),
        });
      }
    }
    scheduleRegionalCards(save, rng);
  } else {
    copy.circuit = null;
    // Create an independent contract so the two fighters never share contract state.
    const contract = generateContract(copy, save, rng, {
      isPlayerFighter: true,
      fights: 4,
      note: `Independent ${PROMOTION_NAME} contract.`,
    });
    contract.promotion = PROMOTION_NAME;
    save.contracts[contract.id] = contract;
    copy.contractId = contract.id;
  }

  // Assign an open local gym if none was explicitly provided, matching Fighter 1's creation flow.
  if (copy.gymId && save.gyms[copy.gymId]) {
    const g = save.gyms[copy.gymId];
    if (!g.fighterIds.includes(id)) g.fighterIds.push(id);
  } else {
    const open = Object.values(save.gyms).filter((g) => g.fighterIds.length < g.capacity);
    if (open.length > 0) {
      const local = open.filter((g) => g.country === copy.country);
      const gym = rng.weighted(local.length > 0 ? local : open, (g) => g.reputation);
      moveFighterToGym(save, id, gym.id);
    }
  }

  save.rng = rng.getState();

  // Compute Pot, confidence, and initial rating history identically to Fighter 1.
  updatePot(save, copy);
  copy.potConfidence = potConfidenceFor(copy, save.date);
  copy.ratingHistory = [
    {
      date: save.date,
      ratings: historyRatings(copy.ratings),
      ovr: ovrDisplayed(historyRatings(copy.ratings)),
      pot: copy.pot,
      longevity: copy.longevity,
      reason: 'career created',
    },
  ];

  // Preserve Fighter 1's finance snapshot before switching active pointers, then seed isolated books for Fighter 2.
  const previousActiveId = save.player.activeFighterId ?? save.player.fighterId ?? null;
  if (previousActiveId && save.finance) {
    if (!save.financeByFighter) save.financeByFighter = {};
    if (!save.financeByFighter[previousActiveId]) {
      save.financeByFighter[previousActiveId] = save.finance;
    }
  }
  seedOpeningBalance(save, copy);

  save.player.fighterIds = [...existingIds, id];
  if (opts.makeActive !== false) {
    save.player.activeFighterId = id;
    save.player.fighterId = id;
    syncActiveFinancePointer(save, previousActiveId);
  } else {
    syncPlayerFighterPointers(save);
    syncActiveFinancePointer(save, previousActiveId);
  }

  addInboxMessage(save, {
    sender: 'manager',
    senderName: 'Career office',
    subject: `${copy.name} joined your career`,
    body: regionalId
      ? `${copy.name} has started an independent career with ${REGIONAL_PROMOTION_BY_ID[regionalId].name}. Use the fighter switcher in the top bar to switch between your fighters at any time.`
      : `${copy.name} has signed an independent ${PROMOTION_NAME} contract. Use the fighter switcher in the top bar to switch between your fighters at any time.`,
    category: 'career',
    requiresAction: false,
    deadline: null,
    choices: [],
    linkedFighterId: id,
  });

  return { ok: true, fighterId: id };
}

/**
 * Guard helper checking whether two bouts would create an overlapping booking for the same fighter.
 */
export function hasConflictingBout(save: SaveGame, fighterId: FighterId, excludeBoutId?: string): boolean {
  for (const b of Object.values(save.bouts)) {
    if (b.id === excludeBoutId) continue;
    if (b.status !== 'scheduled') continue;
    if (b.fighterAId === fighterId || b.fighterBId === fighterId) return true;
  }
  return false;
}
