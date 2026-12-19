/**
 * Branding.
 *
 * The game and the primary promotion inside it are named in one place.
 * Real world facts about real athletes keep their real attribution.
 */

export const GAME_NAME = 'MMA GM';
export const GAME_TAGLINE = 'Free MMA career and management simulator';

/** The primary promotion in the simulation. */
export const PROMOTION_NAME = 'Ultimate Fighting Championship';
export const PROMOTION_ABBREVIATION = 'UFC';

/** Departments inside the promotion, used as inbox senders. */
export const PROMOTION_MATCHMAKING = `${PROMOTION_ABBREVIATION} matchmaking`;
export const PROMOTION_CONTRACTS = `${PROMOTION_ABBREVIATION} contracts`;
export const PROMOTION_MARKETING = `${PROMOTION_ABBREVIATION} marketing`;

/** Numbered card, for example UFC 300. */
export function numberedEventName(number: number): string {
  return `${PROMOTION_ABBREVIATION} ${number}`;
}

/** Fight night, for example UFC Fight Night 84. */
export function fightNightName(number: number): string {
  return `${PROMOTION_ABBREVIATION} Fight Night ${number}`;
}

/** A championship, for example UFC Lightweight Champion. */
export function championTitle(divisionName: string): string {
  return `${PROMOTION_ABBREVIATION} ${divisionName} Champion`;
}

/** The disclaimer shown in the footer and in the documentation. */
export const DISCLAIMER =
  `${GAME_NAME} is an unofficial fan-made MMA simulation. It is not affiliated with, sponsored by, approved by, ` +
  `or endorsed by UFC, Zuffa, LFA, Cage Warriors, CFFC, KSW, Ares FC, UAE Warriors, ICE CAGE, or any fighter represented in the game.`;
