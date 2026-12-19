import type { FighterId, GymId } from '../types/common';
import type { Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { PROMOTION_NAME } from '../config/branding';
import { REGIONAL_PROMOTION_BY_ID } from '../config/regional';
import { Rng } from '../rng';
import { generateContract } from './economy';
import { addInboxMessage } from './inbox';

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
  save.player.fighterIds = ids;
  save.player.activeFighterId = fighterId;
  save.player.fighterId = fighterId;
  return { ok: true };
}

export interface AddSecondFighterOptions {
  /** Optional shared or chosen gym id. */
  gymId?: GymId | null;
  /** Optional regional promotion id. When omitted, fighter signs a main UFC contract. */
  regionalPromotionId?: string | null;
  /** Switch active view to the newly added fighter immediately. */
  makeActive?: boolean;
}

/**
 * Adds a second independent player-controlled fighter to an existing Create a Fighter save.
 * Refuses a third fighter and guarantees independent contracts, records, and unique IDs.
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

  const copy: Fighter = {
    ...fighter,
    id,
    createdBy: fighter.createdBy ?? 'user',
    nextBoutId: null,
    contractId: null,
    gymId: opts.gymId ?? fighter.gymId ?? null,
    gymJoinedOn: (opts.gymId ?? fighter.gymId) ? save.date : null,
    personalCoach: fighter.personalCoach ?? null,
  };

  // Validate regional promotion if supplied.
  const regionalId = opts.regionalPromotionId && REGIONAL_PROMOTION_BY_ID[opts.regionalPromotionId] ? opts.regionalPromotionId : null;
  if (regionalId) {
    copy.circuit = regionalId;
  } else {
    copy.circuit = null;
  }

  save.fighters[id] = copy;

  // Create an independent contract so the two fighters never share contract state.
  const rng = new Rng(save.rng);
  const contract = generateContract(copy, save, rng, {
    isPlayerFighter: true,
    note: regionalId
      ? `Independent regional contract with ${REGIONAL_PROMOTION_BY_ID[regionalId].name}.`
      : `Independent ${PROMOTION_NAME} contract.`,
  });
  save.rng = rng.getState();
  if (regionalId) {
    contract.promotion = REGIONAL_PROMOTION_BY_ID[regionalId].name;
  } else {
    contract.promotion = PROMOTION_NAME;
  }
  save.contracts[contract.id] = contract;
  copy.contractId = contract.id;

  // Add to gym roster if assigned (both fighters are allowed to share a gym).
  if (copy.gymId && save.gyms[copy.gymId]) {
    const g = save.gyms[copy.gymId];
    if (!g.fighterIds.includes(id)) g.fighterIds.push(id);
  }

  // If placed on a regional promotion and the save has a regional block, ensure points entry exists.
  if (regionalId && save.regional?.circuits?.[regionalId]) {
    save.regional.points[id] = save.regional.points[id] ?? 0;
  }

  save.player.fighterIds = [...existingIds, id];
  if (opts.makeActive !== false) {
    save.player.activeFighterId = id;
    save.player.fighterId = id;
  } else {
    syncPlayerFighterPointers(save);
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
