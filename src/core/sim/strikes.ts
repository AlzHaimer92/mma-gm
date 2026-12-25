import type { StrikeAction } from '../types/fight';

export interface StrikeProfile {
  /** Effective ability penalty applied to the attacker. Harder shots land less. */
  difficulty: number;
  /** Damage multiplier against the base clean value for the target area. */
  damage: number;
  /** Knockdown multiplier on top of the base knockdown chance. */
  knockdown: number;
  /** Stamina cost key. */
  cost: 'punch' | 'powerPunch' | 'kick' | 'spinning' | 'knee' | 'elbow';
  /** Fight clock consumed. */
  time: 'strikeSingle' | 'strikeCombination' | 'kick' | 'groundStrike';
  /** How exposed the attacker is to a counter after a miss. */
  counterExposure: number;
  /** Number of strikes recorded in the statistics for one action. */
  strikeCount: number;
  /** Cut chance multiplier. */
  cut: number;
  label: string;
  /** True for strikes that can only happen in a clinch or on the ground. */
  restricted?: 'clinch' | 'ground';
}

export const STRIKE_PROFILE: Record<StrikeAction, StrikeProfile> = {
  jab: { difficulty: -6, damage: 0.52, knockdown: 0.35, cost: 'punch', time: 'strikeSingle', counterExposure: 0.5, strikeCount: 1, cut: 0.7, label: 'jab' },
  cross: { difficulty: 1, damage: 1.05, knockdown: 1.15, cost: 'powerPunch', time: 'strikeSingle', counterExposure: 1.1, strikeCount: 1, cut: 1.0, label: 'straight right' },
  hook: { difficulty: 2.5, damage: 1.15, knockdown: 1.35, cost: 'powerPunch', time: 'strikeSingle', counterExposure: 1.3, strikeCount: 1, cut: 1.1, label: 'hook' },
  uppercut: { difficulty: 4, damage: 1.12, knockdown: 1.3, cost: 'powerPunch', time: 'strikeSingle', counterExposure: 1.25, strikeCount: 1, cut: 0.9, label: 'uppercut' },
  overhand: { difficulty: 5.5, damage: 1.3, knockdown: 1.6, cost: 'powerPunch', time: 'strikeSingle', counterExposure: 1.6, strikeCount: 1, cut: 1.2, label: 'overhand' },
  combination: { difficulty: 2, damage: 0.95, knockdown: 1.0, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.2, strikeCount: 3, cut: 1.0, label: 'combination' },
  'body-punch': { difficulty: 0, damage: 0.9, knockdown: 0.12, cost: 'punch', time: 'strikeSingle', counterExposure: 1.0, strikeCount: 1, cut: 0.1, label: 'body shot' },
  'low-kick': { difficulty: -1, damage: 1.0, knockdown: 0.05, cost: 'kick', time: 'kick', counterExposure: 1.1, strikeCount: 1, cut: 0.2, label: 'low kick' },
  'calf-kick': { difficulty: 0.5, damage: 1.15, knockdown: 0.06, cost: 'kick', time: 'kick', counterExposure: 1.0, strikeCount: 1, cut: 0.1, label: 'calf kick' },
  'body-kick': { difficulty: 3, damage: 1.25, knockdown: 0.35, cost: 'kick', time: 'kick', counterExposure: 1.5, strikeCount: 1, cut: 0.3, label: 'body kick' },
  'head-kick': { difficulty: 12, damage: 1.75, knockdown: 2.6, cost: 'kick', time: 'kick', counterExposure: 2.0, strikeCount: 1, cut: 1.4, label: 'head kick' },
  'front-kick': { difficulty: 3, damage: 1.0, knockdown: 0.8, cost: 'kick', time: 'kick', counterExposure: 1.2, strikeCount: 1, cut: 0.5, label: 'front kick' },
  'side-kick': { difficulty: 5, damage: 1.0, knockdown: 0.5, cost: 'kick', time: 'kick', counterExposure: 1.3, strikeCount: 1, cut: 0.3, label: 'side kick' },
  'spinning-kick': { difficulty: 16, damage: 1.85, knockdown: 2.9, cost: 'spinning', time: 'kick', counterExposure: 2.6, strikeCount: 1, cut: 1.5, label: 'spinning kick' },
  knee: { difficulty: 3, damage: 1.35, knockdown: 1.7, cost: 'knee', time: 'strikeSingle', counterExposure: 1.3, strikeCount: 1, cut: 1.6, label: 'knee' },
  'flying-knee': { difficulty: 17, damage: 1.95, knockdown: 3.0, cost: 'spinning', time: 'kick', counterExposure: 2.8, strikeCount: 1, cut: 1.8, label: 'flying knee' },
  elbow: { difficulty: 4, damage: 1.05, knockdown: 0.95, cost: 'elbow', time: 'strikeSingle', counterExposure: 1.1, strikeCount: 1, cut: 2.6, label: 'elbow' },
  'spinning-elbow': { difficulty: 15, damage: 1.5, knockdown: 2.2, cost: 'spinning', time: 'strikeSingle', counterExposure: 2.4, strikeCount: 1, cut: 2.8, label: 'spinning elbow' },
  'clinch-strike': { difficulty: -2, damage: 0.6, knockdown: 0.3, cost: 'punch', time: 'strikeSingle', counterExposure: 0.6, strikeCount: 1, cut: 0.7, label: 'short strike', restricted: 'clinch' },
  'ground-strike': { difficulty: -3, damage: 0.85, knockdown: 0.55, cost: 'punch', time: 'groundStrike', counterExposure: 0.5, strikeCount: 1, cut: 1.1, label: 'ground strike', restricted: 'ground' },
  'ground-elbow': { difficulty: 0, damage: 1.0, knockdown: 0.7, cost: 'elbow', time: 'groundStrike', counterExposure: 0.6, strikeCount: 1, cut: 2.9, label: 'ground elbow', restricted: 'ground' },
  'jab-cross': { difficulty: 0, damage: 0.78, knockdown: 0.72, cost: 'punch', time: 'strikeCombination', counterExposure: 0.88, strikeCount: 2, cut: 0.75, label: 'jab cross' },
  'double-jab-cross': { difficulty: 1.5, damage: 0.86, knockdown: 0.84, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 0.96, strikeCount: 3, cut: 0.82, label: 'double jab cross' },
  'jab-cross-hook': { difficulty: 2.5, damage: 0.96, knockdown: 1.0, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.25, strikeCount: 3, cut: 0.95, label: 'jab cross hook' },
  'jab-low-kick': { difficulty: 1, damage: 0.82, knockdown: 0.4, cost: 'kick', time: 'strikeCombination', counterExposure: 0.95, strikeCount: 2, cut: 0.35, label: 'jab to low kick' },
  'jab-cross-low-kick': { difficulty: 2.5, damage: 0.94, knockdown: 0.7, cost: 'kick', time: 'strikeCombination', counterExposure: 1.15, strikeCount: 3, cut: 0.55, label: 'jab cross low kick' },
  'jab-cross-high-kick': { difficulty: 8.5, damage: 1.38, knockdown: 2.05, cost: 'kick', time: 'strikeCombination', counterExposure: 1.75, strikeCount: 3, cut: 1.25, label: 'jab cross high kick' },
  'cross-lead-hook-rear-kick': { difficulty: 5, damage: 1.08, knockdown: 1.15, cost: 'kick', time: 'strikeCombination', counterExposure: 1.5, strikeCount: 3, cut: 0.8, label: 'cross lead hook rear kick' },
  'jab-body-shot-head-hook': { difficulty: 3.5, damage: 0.95, knockdown: 0.92, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.3, strikeCount: 3, cut: 0.75, label: 'jab body shot head hook' },
  'hook-cross': { difficulty: 2.5, damage: 1.06, knockdown: 1.2, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.28, strikeCount: 2, cut: 0.95, label: 'hook cross' },
  'body-hook-head-hook': { difficulty: 3.5, damage: 1.04, knockdown: 1.08, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.35, strikeCount: 2, cut: 0.85, label: 'body hook head hook' },
  'jab-cross-uppercut': { difficulty: 3.8, damage: 1.02, knockdown: 1.18, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.32, strikeCount: 3, cut: 0.9, label: 'jab cross uppercut' },
  'lead-hook-rear-straight': { difficulty: 2.8, damage: 1.04, knockdown: 1.15, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.22, strikeCount: 2, cut: 0.9, label: 'lead hook rear straight' },
  'feint-overhand': { difficulty: 4.5, damage: 1.18, knockdown: 1.35, cost: 'powerPunch', time: 'strikeSingle', counterExposure: 1.45, strikeCount: 1, cut: 1.05, label: 'feint overhand' },
  'uppercut-hook': { difficulty: 4, damage: 1.02, knockdown: 1.12, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.4, strikeCount: 2, cut: 0.9, label: 'uppercut hook' },
  'body-jab-head-cross': { difficulty: 1.5, damage: 0.88, knockdown: 0.85, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.05, strikeCount: 2, cut: 0.65, label: 'body jab head cross' },
  'leg-kick-cross': { difficulty: 2.5, damage: 0.92, knockdown: 0.78, cost: 'kick', time: 'strikeCombination', counterExposure: 1.15, strikeCount: 2, cut: 0.45, label: 'leg kick cross' },
  // Bruce Lee / JKD signature kicks
  'leading-side-kick': { difficulty: 3.2, damage: 1.32, knockdown: 0.95, cost: 'kick', time: 'strikeSingle', counterExposure: 0.92, strikeCount: 1, cut: 0.25, label: 'Leading Side Kick' },
  'jeet-tek': { difficulty: 2.2, damage: 0.82, knockdown: 0.45, cost: 'kick', time: 'strikeSingle', counterExposure: 0.72, strikeCount: 1, cut: 0.15, label: 'Jeet Tek' },
  // Boxing combos
  'jab-cross-body-hook': { difficulty: 2.8, damage: 0.98, knockdown: 0.88, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.24, strikeCount: 3, cut: 0.65, label: 'jab, cross, body hook' },
  'double-jab-rear-uppercut': { difficulty: 3.5, damage: 1.06, knockdown: 1.22, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.28, strikeCount: 3, cut: 0.8, label: 'double jab, rear uppercut' },
  'lead-hook-cross-lead-hook': { difficulty: 3.6, damage: 1.1, knockdown: 1.28, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.38, strikeCount: 3, cut: 0.95, label: 'lead hook, cross, lead hook' },
  'jab-slip-counter-cross': { difficulty: 2.6, damage: 1.02, knockdown: 1.15, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 0.88, strikeCount: 2, cut: 0.8, label: 'jab, slip, counter cross' },
  'lead-uppercut-rear-hook-cross': { difficulty: 4.4, damage: 1.14, knockdown: 1.32, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.44, strikeCount: 3, cut: 0.95, label: 'lead uppercut, rear hook, cross' },
  'double-jab-lead-hook-cross': { difficulty: 4.0, damage: 1.1, knockdown: 1.18, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.32, strikeCount: 4, cut: 0.95, label: 'double jab, lead hook, rear cross' },
  // Kickboxing & Muay Thai combos
  'jab-body-kick': { difficulty: 2.2, damage: 1.08, knockdown: 0.42, cost: 'kick', time: 'strikeCombination', counterExposure: 1.18, strikeCount: 2, cut: 0.35, label: 'jab, body kick' },
  'teep-cross-low-kick': { difficulty: 3.2, damage: 1.04, knockdown: 0.65, cost: 'kick', time: 'strikeCombination', counterExposure: 1.12, strikeCount: 3, cut: 0.4, label: 'teep, cross, low kick' },
  'body-hook-head-kick': { difficulty: 7.8, damage: 1.48, knockdown: 2.15, cost: 'kick', time: 'strikeCombination', counterExposure: 1.72, strikeCount: 2, cut: 1.15, label: 'body hook, head kick' },
  'jab-rear-knee': { difficulty: 3.0, damage: 1.2, knockdown: 1.28, cost: 'knee', time: 'strikeCombination', counterExposure: 1.22, strikeCount: 2, cut: 1.1, label: 'jab, rear knee' },
  'cross-lead-hook-body-kick': { difficulty: 4.6, damage: 1.16, knockdown: 1.05, cost: 'kick', time: 'strikeCombination', counterExposure: 1.42, strikeCount: 3, cut: 0.6, label: 'cross, lead hook, body kick' },
  'teep-rear-roundhouse': { difficulty: 4.0, damage: 1.18, knockdown: 0.85, cost: 'kick', time: 'strikeCombination', counterExposure: 1.34, strikeCount: 2, cut: 0.45, label: 'teep, rear roundhouse' },
  'lead-hook-uppercut-low-kick': { difficulty: 4.2, damage: 1.12, knockdown: 1.08, cost: 'kick', time: 'strikeCombination', counterExposure: 1.38, strikeCount: 3, cut: 0.65, label: 'lead hook, rear uppercut, low kick' },
  // Jeet Kune Do combos
  'straight-lead-cross-side-kick': { difficulty: 3.5, damage: 1.08, knockdown: 0.96, cost: 'kick', time: 'strikeCombination', counterExposure: 1.02, strikeCount: 3, cut: 0.55, label: 'straight lead, cross, side kick' },
  'stop-kick-intercepting-cross': { difficulty: 2.5, damage: 1.0, knockdown: 1.06, cost: 'kick', time: 'strikeCombination', counterExposure: 0.86, strikeCount: 2, cut: 0.5, label: 'Jeet Tek, intercepting cross' },
  'hand-trap-lead-hook': { difficulty: 2.8, damage: 0.98, knockdown: 0.96, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.05, strikeCount: 3, cut: 0.78, label: 'hand trap, straight lead, lead hook' },
  'backfist-lead-low-kick': { difficulty: 3.0, damage: 0.96, knockdown: 0.68, cost: 'kick', time: 'strikeCombination', counterExposure: 1.08, strikeCount: 3, cut: 0.55, label: 'backfist, straight lead, low kick' },
  'side-step-counter-hook-cross': { difficulty: 2.9, damage: 1.08, knockdown: 1.2, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 0.92, strikeCount: 2, cut: 0.82, label: 'side step, counter hook, cross' },
  'straight-lead-leading-side-kick': { difficulty: 2.8, damage: 1.16, knockdown: 0.98, cost: 'kick', time: 'strikeCombination', counterExposure: 0.9, strikeCount: 2, cut: 0.45, label: 'straight lead, Leading Side Kick' },
  'jeet-tek-lead-cross': { difficulty: 3.0, damage: 1.04, knockdown: 1.02, cost: 'kick', time: 'strikeCombination', counterExposure: 0.9, strikeCount: 3, cut: 0.55, label: 'Jeet Tek, straight lead, rear cross' },
  'leading-side-kick-cross': { difficulty: 3.0, damage: 1.2, knockdown: 1.08, cost: 'kick', time: 'strikeCombination', counterExposure: 0.94, strikeCount: 2, cut: 0.5, label: 'Leading Side Kick, rear cross' },
  'stop-kick-side-step-hook': { difficulty: 3.0, damage: 1.02, knockdown: 0.98, cost: 'kick', time: 'strikeCombination', counterExposure: 0.88, strikeCount: 2, cut: 0.52, label: 'Jeet Tek, side step, counter hook' },
  'straight-lead-hook-leading-side-kick': { difficulty: 3.6, damage: 1.18, knockdown: 1.08, cost: 'kick', time: 'strikeCombination', counterExposure: 0.98, strikeCount: 3, cut: 0.62, label: 'straight lead, lead hook, Leading Side Kick' },
  // Stockton Pressure Fighting
  'stockton-slap': { difficulty: 1.5, damage: 0.56, knockdown: 0.14, cost: 'punch', time: 'strikeSingle', counterExposure: 1.05, strikeCount: 1, cut: 0.18, label: 'Stockton Slap' },
  'jab-cross-jab-cross': { difficulty: 2.4, damage: 0.96, knockdown: 0.86, cost: 'punch', time: 'strikeCombination', counterExposure: 1.08, strikeCount: 4, cut: 0.85, label: 'jab, cross, jab, cross' },
  'double-jab-cross-hook': { difficulty: 3.0, damage: 1.04, knockdown: 1.04, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.22, strikeCount: 4, cut: 0.92, label: 'double jab, cross, lead hook' },
  'jab-body-cross-head-hook': { difficulty: 3.0, damage: 1.02, knockdown: 0.96, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.24, strikeCount: 3, cut: 0.72, label: 'jab, body cross, head hook' },
  'body-hook-head-hook-cross': { difficulty: 3.4, damage: 1.08, knockdown: 1.06, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.32, strikeCount: 3, cut: 0.82, label: 'body hook, head hook, cross' },
  'jab-cross-body-hook-head-hook': { difficulty: 3.8, damage: 1.12, knockdown: 1.08, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.3, strikeCount: 4, cut: 0.84, label: 'jab, cross, body hook, head hook' },
  'jab-cross-body-hook-cross-hook': { difficulty: 4.1, damage: 1.14, knockdown: 1.08, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.32, strikeCount: 5, cut: 0.86, label: 'jab, cross, body hook, cross, lead hook' },
  'double-jab-cross-lead-hook-body-head': { difficulty: 4.5, damage: 1.16, knockdown: 1.1, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.36, strikeCount: 6, cut: 0.88, label: 'double jab, cross, lead hook, body hook, head hook' },
  'stockton-seven-punch-flurry': { difficulty: 4.9, damage: 1.2, knockdown: 1.12, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.4, strikeCount: 7, cut: 0.9, label: 'jab, cross, jab, cross, lead hook, body hook, cross' },
  'stockton-eight-punch-mix': { difficulty: 5.2, damage: 1.24, knockdown: 1.14, cost: 'powerPunch', time: 'strikeCombination', counterExposure: 1.48, strikeCount: 8, cut: 0.92, label: 'jab, cross, body hook, head hook, cross, body hook, lead hook, cross' },
};

export const KICK_ACTIONS: StrikeAction[] = [
  'low-kick',
  'calf-kick',
  'body-kick',
  'head-kick',
  'front-kick',
  'side-kick',
  'leading-side-kick',
  'jeet-tek',
  'spinning-kick',
];

export const COMBINATION_ACTIONS: StrikeAction[] = [
  'combination',
  'jab-cross',
  'double-jab-cross',
  'jab-cross-hook',
  'jab-low-kick',
  'jab-cross-low-kick',
  'jab-cross-high-kick',
  'cross-lead-hook-rear-kick',
  'jab-body-shot-head-hook',
  'hook-cross',
  'body-hook-head-hook',
  'jab-cross-uppercut',
  'lead-hook-rear-straight',
  'uppercut-hook',
  'body-jab-head-cross',
  'leg-kick-cross',
  'jab-cross-body-hook',
  'double-jab-rear-uppercut',
  'lead-hook-cross-lead-hook',
  'jab-slip-counter-cross',
  'lead-uppercut-rear-hook-cross',
  'double-jab-lead-hook-cross',
  'jab-body-kick',
  'teep-cross-low-kick',
  'body-hook-head-kick',
  'jab-rear-knee',
  'cross-lead-hook-body-kick',
  'teep-rear-roundhouse',
  'lead-hook-uppercut-low-kick',
  'straight-lead-cross-side-kick',
  'stop-kick-intercepting-cross',
  'hand-trap-lead-hook',
  'backfist-lead-low-kick',
  'side-step-counter-hook-cross',
  'straight-lead-leading-side-kick',
  'jeet-tek-lead-cross',
  'leading-side-kick-cross',
  'stop-kick-side-step-hook',
  'straight-lead-hook-leading-side-kick',
  'jab-cross-jab-cross',
  'double-jab-cross-hook',
  'jab-body-cross-head-hook',
  'body-hook-head-hook-cross',
  'jab-cross-body-hook-head-hook',
  'jab-cross-body-hook-cross-hook',
  'double-jab-cross-lead-hook-body-head',
  'stockton-seven-punch-flurry',
  'stockton-eight-punch-mix',
];

export function isCombination(a: StrikeAction): boolean {
  return COMBINATION_ACTIONS.includes(a);
}

export function isKick(a: StrikeAction): boolean {
  return KICK_ACTIONS.includes(a);
}

export function isSpinning(a: StrikeAction): boolean {
  return a === 'spinning-kick' || a === 'spinning-elbow' || a === 'flying-knee';
}
