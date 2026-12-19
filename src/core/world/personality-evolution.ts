import { clamp } from '../rng';
import { ageOn, type IsoDate } from '../types/common';
import type { Fighter } from '../types/fighter';
import { TRAIT_CONFLICTS, type Personality, type PersonalityTrait } from '../types/identity';

/**
 * Event-driven personality evolution.
 *
 * Personality dials and traits never drift randomly. Every shift is triggered by a concrete
 * career event (streaks, humbling losses, veteran leadership, title wins, wars) and updates
 * the existing Personality + Fame fields so interviews, social messages, rivalries, and public
 * reputation react organically.
 */

export interface PersonalityEventCtx {
  date: IsoDate;
  kind:
    | 'fight-win'
    | 'fight-loss'
    | 'title-win'
    | 'war-bout'
    | 'rival-win'
    | 'rival-loss';
  wasFinishLoss?: boolean;
  wasFinishWin?: boolean;
  opponentRank?: number | null;
}

export interface PersonalityShift {
  date: IsoDate;
  trigger: string;
  addedTrait?: PersonalityTrait;
  removedTrait?: PersonalityTrait;
}

function conflictsWith(a: PersonalityTrait, b: PersonalityTrait): boolean {
  return TRAIT_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

function addTrait(p: Personality, trait: PersonalityTrait): PersonalityTrait | undefined {
  if (p.traits.includes(trait)) return undefined;
  let removed: PersonalityTrait | undefined;
  const idx = p.traits.findIndex((t) => conflictsWith(t, trait));
  if (idx >= 0) {
    removed = p.traits[idx];
    p.traits.splice(idx, 1);
  }
  p.traits.push(trait);
  if (p.traits.length > 5) p.traits.shift();
  return removed;
}

function removeTrait(p: Personality, trait: PersonalityTrait): boolean {
  const idx = p.traits.indexOf(trait);
  if (idx < 0) return false;
  p.traits.splice(idx, 1);
  return true;
}

function recordShift(fighter: Fighter, shift: PersonalityShift): void {
  if (!fighter.personalityHistory) fighter.personalityHistory = [];
  fighter.personalityHistory.push(shift);
  if (fighter.personalityHistory.length > 16) fighter.personalityHistory.shift();
}

/**
 * Evaluates and applies deterministic, event-driven personality evolution after a bout.
 * Returns any human-readable shift summary for inbox/news when notable.
 */
export function evolvePersonalityFromBout(fighter: Fighter, ctx: PersonalityEventCtx): PersonalityShift | null {
  const p = fighter.personality;
  if (!p) return null;

  const age = ageOn(fighter.birthDate, ctx.date) ?? fighter.ageAtSnapshot ?? 28;
  const totalFights = fighter.record.wins + fighter.record.losses + fighter.record.draws;
  let trigger: string | null = null;
  let addedTrait: PersonalityTrait | undefined;
  let removedTrait: PersonalityTrait | undefined;

  if (ctx.kind === 'title-win') {
    p.legacyMotivation = clamp(p.legacyMotivation + 8, 0, 100);
    p.mediaComfort = clamp(p.mediaComfort + 6, 0, 100);
    p.charisma = clamp(p.charisma + 4, 0, 100);
    p.ego = clamp(p.ego + 5, 0, 100);
    p.identityDrift = clamp(p.identityDrift + 0.14, 0, 1);
    if (fighter.fame) {
      fighter.fame.hardcoreRespect = clamp(fighter.fame.hardcoreRespect + 5, 0, 100);
      fighter.fame.drawingPower = clamp(fighter.fame.drawingPower + 4, 0, 100);
    }
    if (!p.traits.includes('legacy-focused')) {
      removedTrait = addTrait(p, 'legacy-focused');
      addedTrait = 'legacy-focused';
    }
    trigger = 'Winning the championship elevated legacy focus and presence.';
  } else if (ctx.kind === 'fight-win') {
    if (fighter.winStreak >= 3) {
      const boost = fighter.winStreak >= 5 ? 5 : 3;
      p.ego = clamp(p.ego + boost, 0, 100);
      p.mediaComfort = clamp(p.mediaComfort + boost - 1, 0, 100);
      p.charisma = clamp(p.charisma + (ctx.wasFinishWin ? 3 : 1), 0, 100);
      p.identityDrift = clamp(p.identityDrift + 0.06, 0, 1);
      if (fighter.fame) {
        fighter.fame.favorability = clamp(fighter.fame.favorability + 2, 0, 100);
        if (fighter.winStreak >= 5 && p.ego >= 68) {
          fighter.fame.controversy = clamp(fighter.fame.controversy + 2, 0, 100);
        }
      }
      if (p.traits.includes('insecure')) {
        removedTrait = addTrait(p, 'confident');
        addedTrait = 'confident';
        trigger = `A ${fighter.winStreak}-fight win streak replaced self-doubt with confidence.`;
      } else if (fighter.winStreak >= 6 && age <= 27 && p.ego >= 75 && !p.traits.includes('arrogant')) {
        removedTrait = addTrait(p, 'arrogant');
        addedTrait = 'arrogant';
        trigger = `Unchecked momentum (${fighter.winStreak} straight wins) fed a sharper ego.`;
      }
    }
  } else if (ctx.kind === 'fight-loss') {
    // Young arrogant fighter humbled by a loss (especially a stoppage).
    if (age <= 29 && (p.traits.includes('arrogant') || p.ego >= 65)) {
      const drop = ctx.wasFinishLoss ? 11 : 7;
      p.ego = clamp(p.ego - drop, 0, 100);
      p.discipline = clamp(p.discipline + 5, 0, 100);
      p.identityDrift = clamp(p.identityDrift + 0.12, 0, 1);
      if (fighter.fame) fighter.fame.hardcoreRespect = clamp(fighter.fame.hardcoreRespect + 2, 0, 100);
      if ((p.ego < 62 || ctx.wasFinishLoss) && p.traits.includes('arrogant')) {
        removeTrait(p, 'arrogant');
        removedTrait = 'arrogant';
        addTrait(p, 'humble');
        addedTrait = 'humble';
        trigger = ctx.wasFinishLoss
          ? 'A decisive stoppage loss humbled a young outspoken fighter.'
          : 'A tough defeat tempered youthful arrogance.';
      }
    }
    // Repeated losses breed insecurity and caution.
    if (fighter.lossStreak >= 2) {
      const dip = fighter.lossStreak >= 3 ? 6 : 3;
      p.mediaComfort = clamp(p.mediaComfort - dip, 0, 100);
      p.ego = clamp(p.ego - dip, 0, 100);
      p.riskTolerance = clamp(p.riskTolerance - 4, 0, 100);
      p.identityDrift = clamp(p.identityDrift + 0.08, 0, 1);
      if (fighter.fame) fighter.fame.favorability = clamp(fighter.fame.favorability - 2, 0, 100);
      if (fighter.lossStreak >= 3 && !p.traits.includes('insecure')) {
        removedTrait = addTrait(p, 'insecure');
        addedTrait = 'insecure';
        trigger = `A ${fighter.lossStreak}-fight skid began weighing on confidence.`;
      } else if (fighter.lossStreak >= 2 && !p.traits.includes('risk-averse') && !trigger) {
        removedTrait = addTrait(p, 'risk-averse');
        addedTrait = 'risk-averse';
        trigger = 'Back-to-back defeats encouraged a more cautious mindset.';
      }
    }
  } else if (ctx.kind === 'war-bout') {
    p.discipline = clamp(p.discipline + 2, 0, 100);
    p.legacyMotivation = clamp(p.legacyMotivation + 3, 0, 100);
    p.identityDrift = clamp(p.identityDrift + 0.05, 0, 1);
    if (fighter.fame) {
      fighter.fame.hardcoreRespect = clamp(fighter.fame.hardcoreRespect + 4, 0, 100);
      fighter.fame.favorability = clamp(fighter.fame.favorability + 2, 0, 100);
    }
  } else if (ctx.kind === 'rival-win') {
    p.ego = clamp(p.ego + 3, 0, 100);
    p.charisma = clamp(p.charisma + 2, 0, 100);
    p.temper = clamp(p.temper + 2, 0, 100);
  } else if (ctx.kind === 'rival-loss') {
    p.temper = clamp(p.temper + 4, 0, 100);
    p.ego = clamp(p.ego - 4, 0, 100);
  }

  // Veteran leader transition: experienced, respected fighters grow into locker-room leaders.
  if (
    !trigger &&
    age >= 32 &&
    totalFights >= 16 &&
    fighter.record.wins > fighter.record.losses &&
    (fighter.fame?.hardcoreRespect ?? 50) >= 62 &&
    !p.traits.includes('team-oriented')
  ) {
    p.loyalty = clamp(p.loyalty + 6, 0, 100);
    p.discipline = clamp(p.discipline + 4, 0, 100);
    p.legacyMotivation = clamp(p.legacyMotivation + 5, 0, 100);
    removedTrait = addTrait(p, 'team-oriented');
    addedTrait = 'team-oriented';
    trigger = 'Seasoned veteran experience shaped a calm, team-first leadership role.';
  }

  if (!trigger) return null;
  const shift: PersonalityShift = { date: ctx.date, trigger, addedTrait, removedTrait };
  recordShift(fighter, shift);
  return shift;
}

/** Concise personality tone multiplier used by rivalries/social/public reputation. */
export function personalityRivalryScale(fighter: Fighter): number {
  const p = fighter.personality;
  if (!p) return 1;
  let scale = 1;
  if (p.traits.includes('hot-tempered') || p.traits.includes('aggressive')) scale += 0.15;
  if (p.traits.includes('controversial') || p.traits.includes('arrogant')) scale += 0.12;
  if (p.traits.includes('humble') || p.traits.includes('respectful')) scale -= 0.12;
  if (p.traits.includes('private') || p.traits.includes('reserved')) scale -= 0.08;
  return clamp(scale, 0.72, 1.35);
}
