import { clamp } from '../rng';
import type { Ratings } from '../types/fighter';
import type { FightPosition, StrikeAction, SubmissionName, WrestlingAction, GrapplingAction } from '../types/fight';

/**
 * Fighting backgrounds and curated signature techniques.
 *
 * Neither a fighting background nor a signature technique ever grants extra stat points or raises
 * Ovr. A background distributes the player's preset budget realistically across the six core
 * ratings and nudges initial tactical preferences and compatible coaching styles. A signature
 * technique grants a modest relative efficiency bonus (+7% to +10%) only when the fighter is in
 * the right position/range with an opening.
 */

export type FightingBackgroundId =
  | 'bjj'
  | 'wrestling'
  | 'freestyle-wrestling'
  | 'greco-roman-wrestling'
  | 'judo'
  | 'sambo'
  | 'combat-sambo'
  | 'boxing'
  | 'kickboxing'
  | 'muay-thai'
  | 'dutch-kickboxing'
  | 'karate'
  | 'taekwondo'
  | 'sanda'
  | 'luta-livre'
  | 'catch-wrestling'
  | 'jkd'
  | 'stockton-pressure'
  | 'viking-berserker'
  | 'mma'
  | 'none';

export type SignatureCategory = 'strike' | 'takedown' | 'submission' | 'clinch' | 'sweep';

export interface SignatureTechniqueDef {
  id: string;
  label: string;
  category: SignatureCategory;
  /** Matching fight-engine action keys that receive the signature modifier. */
  simKeys: (StrikeAction | SubmissionName | WrestlingAction | GrapplingAction)[];
  /** Relative bonus between 1.07 and 1.10 (+7% to +10% relative, never percentage points). */
  relativeBonus: number;
  positions: FightPosition[];
  description: string;
  backgrounds: FightingBackgroundId[];
}

export interface FightingBackgroundDef {
  id: FightingBackgroundId;
  label: string;
  shortLabel: string;
  description: string;
  /** Relative shape for distributing a fixed budget across the six core stats. */
  statWeights: Ratings;
  /** Initial tactical nudges applied at fighter creation (does not alter ratings). */
  tacticalBias: {
    takedownPreference?: number;
    submissionPreference?: number;
    clinchPreference?: number;
    kickPreference?: number;
    boxingPreference?: number;
    pressurePreference?: number;
    counterPreference?: number;
    cageControlPreference?: number;
  };
  /** Coach specialties that synergize naturally with this base. */
  compatibleCoaches: string[];
  signatureIds: string[];
}

export const ALL_SIGNATURE_TECHNIQUES: SignatureTechniqueDef[] = [
  // BJJ / Luta Livre
  {
    id: 'sig-triangle',
    label: 'Triangle Choke',
    category: 'submission',
    simKeys: ['triangle-choke'],
    relativeBonus: 1.09,
    positions: ['bottom-guard', 'top-mount'],
    description: 'Sharp hip angles and tight leg lock-ups from guard.',
    backgrounds: ['bjj', 'luta-livre', 'mma'],
  },
  {
    id: 'sig-armbar',
    label: 'Armbar',
    category: 'submission',
    simKeys: ['armbar'],
    relativeBonus: 1.08,
    positions: ['bottom-guard', 'top-mount', 'top-side-control', 'back-control'],
    description: 'Classic hip-pivot extension attacking isolated arms.',
    backgrounds: ['bjj', 'judo', 'sambo', 'luta-livre', 'catch-wrestling', 'mma'],
  },
  {
    id: 'sig-rnc',
    label: 'Rear-Naked Choke',
    category: 'submission',
    simKeys: ['rear-naked-choke'],
    relativeBonus: 1.09,
    positions: ['back-control', 'turtle-top'],
    description: 'Patient hand fighting to sink the forearm under the chin.',
    backgrounds: ['bjj', 'luta-livre', 'combat-sambo', 'mma'],
  },
  {
    id: 'sig-kimura',
    label: 'Kimura Trap',
    category: 'submission',
    simKeys: ['kimura'],
    relativeBonus: 1.08,
    positions: ['top-side-control', 'top-half-guard', 'bottom-guard', 'bottom-half-guard'],
    description: 'Double-wristlock threat used for finishes and positional control.',
    backgrounds: ['bjj', 'catch-wrestling', 'luta-livre', 'judo', 'mma'],
  },
  {
    id: 'sig-guillotine',
    label: 'Guillotine Choke',
    category: 'submission',
    simKeys: ['guillotine'],
    relativeBonus: 1.08,
    positions: ['open-clinch', 'fence-clinch', 'top-guard', 'bottom-guard', 'takedown-attempt'],
    description: 'Snatching the neck on shots and scrambles with high-elbow pressure.',
    backgrounds: ['bjj', 'luta-livre', 'wrestling', 'mma'],
  },
  {
    id: 'sig-sweep',
    label: 'Scissor / Flower Sweep',
    category: 'sweep',
    simKeys: ['sweep'],
    relativeBonus: 1.08,
    positions: ['bottom-guard', 'bottom-half-guard'],
    description: 'Off-balancing pressure to reverse top control cleanly.',
    backgrounds: ['bjj', 'luta-livre', 'judo'],
  },
  {
    id: 'sig-darce',
    label: 'D\'Arce Choke',
    category: 'submission',
    simKeys: ['darce-choke'],
    relativeBonus: 1.08,
    positions: ['top-side-control', 'top-half-guard', 'turtle-top', 'scramble'],
    description: 'Long-arm front headlock choke catching underhook entries.',
    backgrounds: ['bjj', 'luta-livre', 'mma', 'wrestling'],
  },
  {
    id: 'sig-anaconda',
    label: 'Anaconda Choke',
    category: 'submission',
    simKeys: ['anaconda-choke'],
    relativeBonus: 1.08,
    positions: ['turtle-top', 'scramble', 'top-half-guard'],
    description: 'Gator-roll front headlock choke built off sprawl reads.',
    backgrounds: ['bjj', 'luta-livre', 'freestyle-wrestling', 'mma'],
  },
  {
    id: 'sig-heel-hook',
    label: 'Heel Hook',
    category: 'submission',
    simKeys: ['heel-hook'],
    relativeBonus: 1.09,
    positions: ['leg-entanglement', 'bottom-guard'],
    description: 'Tight knee-line control into rotational lower-body finishing mechanics.',
    backgrounds: ['bjj', 'luta-livre', 'sambo', 'catch-wrestling'],
  },
  {
    id: 'sig-kneebar',
    label: 'Kneebar',
    category: 'submission',
    simKeys: ['kneebar'],
    relativeBonus: 1.08,
    positions: ['leg-entanglement', 'bottom-half-guard', 'top-side-control'],
    description: 'Attacking straight knee hyperextension during scrambles and passes.',
    backgrounds: ['sambo', 'combat-sambo', 'luta-livre', 'catch-wrestling', 'bjj'],
  },
  {
    id: 'sig-omoplata',
    label: 'Omoplata',
    category: 'submission',
    simKeys: ['omoplata'],
    relativeBonus: 1.09,
    positions: ['bottom-guard', 'top-side-control'],
    description: 'Shoulder lock angle that threatens both finish and sweep.',
    backgrounds: ['bjj', 'luta-livre'],
  },
  {
    id: 'sig-ezekiel',
    label: 'Ezekiel Choke',
    category: 'submission',
    simKeys: ['ezekiel-choke'],
    relativeBonus: 1.07,
    positions: ['top-mount', 'top-guard', 'bottom-guard'],
    description: 'Opportunistic no-gi forearm choke squeezed from tight chest pressure.',
    backgrounds: ['bjj', 'judo', 'sambo'],
  },
  {
    id: 'sig-north-south',
    label: 'North-South Choke',
    category: 'submission',
    simKeys: ['north-south-choke'],
    relativeBonus: 1.08,
    positions: ['top-side-control'],
    description: 'Suffocating shoulder pressure closing the neck from north-south.',
    backgrounds: ['bjj', 'luta-livre'],
  },
  {
    id: 'sig-arm-triangle',
    label: 'Arm-Triangle Choke',
    category: 'submission',
    simKeys: ['arm-triangle'],
    relativeBonus: 1.08,
    positions: ['top-mount', 'top-side-control', 'top-half-guard'],
    description: 'Heavy top pressure folding the shoulder across the artery.',
    backgrounds: ['bjj', 'judo', 'sambo', 'combat-sambo', 'wrestling', 'mma'],
  },

  // Wrestling / Freestyle / Greco / Catch
  {
    id: 'sig-double-leg',
    label: 'Double-Leg Takedown',
    category: 'takedown',
    simKeys: ['double-leg', 'reactive-takedown'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'pocket', 'long-range'],
    description: 'Explosive level change cutting cleanly through both hips.',
    backgrounds: ['wrestling', 'freestyle-wrestling', 'combat-sambo', 'mma', 'none'],
  },
  {
    id: 'sig-single-leg',
    label: 'Single-Leg Takedown',
    category: 'takedown',
    simKeys: ['single-leg'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'pocket', 'open-clinch', 'fence-clinch'],
    description: 'Persistent chain-wrestling entry finishing high or on the pipe.',
    backgrounds: ['wrestling', 'freestyle-wrestling', 'sambo', 'mma'],
  },
  {
    id: 'sig-body-lock',
    label: 'Body-Lock Takedown',
    category: 'takedown',
    simKeys: ['body-lock', 'fence-takedown'],
    relativeBonus: 1.09,
    positions: ['open-clinch', 'fence-clinch'],
    description: 'Connected hips and tight gable grip collapsing posture.',
    backgrounds: ['greco-roman-wrestling', 'wrestling', 'sambo', 'combat-sambo', 'judo', 'mma'],
  },
  {
    id: 'sig-mat-return',
    label: 'Mat Return',
    category: 'takedown',
    simKeys: ['mat-return'],
    relativeBonus: 1.08,
    positions: ['fence-clinch', 'turtle-top', 'open-clinch'],
    description: 'Dragging opponents right back to the canvas when they rise.',
    backgrounds: ['wrestling', 'freestyle-wrestling', 'greco-roman-wrestling', 'mma'],
  },
  {
    id: 'sig-reactive-td',
    label: 'Reactive Takedown',
    category: 'takedown',
    simKeys: ['reactive-takedown'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'kick-range', 'pocket'],
    description: 'Timing an instant shot beneath committed punches.',
    backgrounds: ['wrestling', 'freestyle-wrestling', 'mma', 'combat-sambo'],
  },
  {
    id: 'sig-catch-americana',
    label: 'Keylock / Americana',
    category: 'submission',
    simKeys: ['americana'],
    relativeBonus: 1.08,
    positions: ['top-side-control', 'top-mount'],
    description: 'Brutal top-pressure shoulder lock pinned tight to the mat.',
    backgrounds: ['catch-wrestling', 'bjj', 'judo', 'mma'],
  },
  {
    id: 'sig-neck-crank',
    label: 'Neck Crank',
    category: 'submission',
    simKeys: ['neck-crank'],
    relativeBonus: 1.08,
    positions: ['back-control', 'top-side-control', 'turtle-top'],
    description: 'Grinding catch-style spine and jaw torque.',
    backgrounds: ['catch-wrestling', 'combat-sambo', 'wrestling'],
  },
  {
    id: 'sig-ankle-lock',
    label: 'Straight Ankle Lock',
    category: 'submission',
    simKeys: ['ankle-lock'],
    relativeBonus: 1.08,
    positions: ['leg-entanglement', 'bottom-guard'],
    description: 'Fast Achilles compression straight off clinch or guard entries.',
    backgrounds: ['sambo', 'combat-sambo', 'catch-wrestling', 'bjj', 'luta-livre'],
  },
  {
    id: 'sig-toe-hold',
    label: 'Toe Hold',
    category: 'submission',
    simKeys: ['toe-hold'],
    relativeBonus: 1.07,
    positions: ['leg-entanglement', 'bottom-guard', 'top-half-guard'],
    description: 'Sharp figure-four grip rotating the ankle from leg exchanges.',
    backgrounds: ['catch-wrestling', 'luta-livre', 'sambo'],
  },

  // Judo / Sambo / Sanda throws
  {
    id: 'sig-hip-throw',
    label: 'Hip Throw',
    category: 'takedown',
    simKeys: ['hip-throw'],
    relativeBonus: 1.10,
    positions: ['open-clinch', 'fence-clinch'],
    description: 'Loading the opponent over the hips into a high-amplitude toss.',
    backgrounds: ['judo', 'greco-roman-wrestling', 'sambo', 'combat-sambo', 'sanda'],
  },
  {
    id: 'sig-outside-trip',
    label: 'Outside Trip',
    category: 'takedown',
    simKeys: ['outside-trip'],
    relativeBonus: 1.09,
    positions: ['open-clinch', 'fence-clinch'],
    description: 'Reaping the lead leg while driving upper-body angle.',
    backgrounds: ['judo', 'sambo', 'combat-sambo', 'greco-roman-wrestling', 'sanda', 'wrestling'],
  },
  {
    id: 'sig-inside-trip',
    label: 'Inside Trip',
    category: 'takedown',
    simKeys: ['inside-trip'],
    relativeBonus: 1.09,
    positions: ['open-clinch', 'fence-clinch'],
    description: 'Sharp inner-thigh reap breaking base from tight over-under grips.',
    backgrounds: ['judo', 'sambo', 'freestyle-wrestling', 'greco-roman-wrestling', 'wrestling'],
  },
  {
    id: 'sig-foot-sweep',
    label: 'Foot Sweep',
    category: 'takedown',
    simKeys: ['foot-sweep'],
    relativeBonus: 1.09,
    positions: ['open-clinch', 'fence-clinch', 'pocket'],
    description: 'Deceptively timed ankle sweep catching shifting weight.',
    backgrounds: ['judo', 'sambo', 'sanda', 'muay-thai'],
  },
  {
    id: 'sig-catch-kick-td',
    label: 'Catch-Kick Takedown',
    category: 'takedown',
    simKeys: ['catch-kick-takedown'],
    relativeBonus: 1.09,
    positions: ['kick-range', 'boxing-range'],
    description: 'Trapping body kicks cleanly and dumping the base leg.',
    backgrounds: ['sanda', 'muay-thai', 'combat-sambo', 'sambo', 'wrestling'],
  },

  // Boxing
  {
    id: 'sig-jab',
    label: 'Piston Jab',
    category: 'strike',
    simKeys: ['jab'],
    relativeBonus: 1.09,
    positions: ['long-range', 'boxing-range'],
    description: 'Crisp range-finding jab controlling rhythm and entries.',
    backgrounds: ['boxing', 'kickboxing', 'dutch-kickboxing', 'mma', 'none'],
  },
  {
    id: 'sig-cross',
    label: 'Straight Right / Cross',
    category: 'strike',
    simKeys: ['cross', 'body-jab-head-cross'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'long-range'],
    description: 'Full hip rotation down the pipe behind the lead hand.',
    backgrounds: ['boxing', 'kickboxing', 'dutch-kickboxing', 'karate', 'mma', 'combat-sambo'],
  },
  {
    id: 'sig-hook',
    label: 'Check Hook',
    category: 'strike',
    simKeys: ['hook'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'pocket'],
    description: 'Pivoting lead hook catching rushing opponents squarely.',
    backgrounds: ['boxing', 'kickboxing', 'dutch-kickboxing', 'muay-thai', 'mma', 'none'],
  },
  {
    id: 'sig-uppercut',
    label: 'Uppercut',
    category: 'strike',
    simKeys: ['uppercut', 'uppercut-hook'],
    relativeBonus: 1.09,
    positions: ['pocket', 'boxing-range'],
    description: 'Tight short-range arc slicing straight through the guard.',
    backgrounds: ['boxing', 'dutch-kickboxing', 'muay-thai', 'mma'],
  },
  {
    id: 'sig-overhand',
    label: 'Overhand',
    category: 'strike',
    simKeys: ['overhand', 'feint-overhand'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'pocket'],
    description: 'Heavy dipping arc disguising a level change threat.',
    backgrounds: ['boxing', 'combat-sambo', 'wrestling', 'freestyle-wrestling', 'mma', 'none'],
  },
  {
    id: 'sig-body-shot',
    label: 'Body Shot',
    category: 'strike',
    simKeys: ['body-punch', 'jab-body-shot-head-hook'],
    relativeBonus: 1.09,
    positions: ['boxing-range', 'pocket'],
    description: 'Draining liver and solar plexus shots setting up head openings.',
    backgrounds: ['boxing', 'dutch-kickboxing', 'kickboxing', 'muay-thai'],
  },
  {
    id: 'sig-combo',
    label: 'Jab-Cross-Hook',
    category: 'strike',
    simKeys: ['jab-cross-hook', 'combination'],
    relativeBonus: 1.08,
    positions: ['boxing-range', 'pocket'],
    description: 'Crisp three-punch combination ending on the lead side.',
    backgrounds: ['boxing', 'dutch-kickboxing', 'kickboxing', 'mma'],
  },

  // Muay Thai / Kickboxing / Dutch Kickboxing
  {
    id: 'sig-low-kick',
    label: 'Low Kick',
    category: 'strike',
    simKeys: ['low-kick', 'jab-low-kick', 'leg-kick-cross'],
    relativeBonus: 1.09,
    positions: ['kick-range', 'boxing-range'],
    description: 'Heavy shin chop designed to slow footwork early.',
    backgrounds: ['muay-thai', 'kickboxing', 'dutch-kickboxing', 'sanda', 'mma', 'none'],
  },
  {
    id: 'sig-calf-kick',
    label: 'Calf Kick',
    category: 'strike',
    simKeys: ['calf-kick'],
    relativeBonus: 1.09,
    positions: ['kick-range', 'boxing-range'],
    description: 'Snap low kick targeting the outside peroneal nerve.',
    backgrounds: ['muay-thai', 'kickboxing', 'dutch-kickboxing', 'mma'],
  },
  {
    id: 'sig-body-kick',
    label: 'Roundhouse Body Kick',
    category: 'strike',
    simKeys: ['body-kick'],
    relativeBonus: 1.09,
    positions: ['kick-range', 'long-range'],
    description: 'Full whip turning the hip hard into the ribs and forearm.',
    backgrounds: ['muay-thai', 'kickboxing', 'dutch-kickboxing', 'taekwondo', 'sanda'],
  },
  {
    id: 'sig-head-kick',
    label: 'Head Kick',
    category: 'strike',
    simKeys: ['head-kick', 'cross-lead-hook-rear-kick'],
    relativeBonus: 1.08,
    positions: ['kick-range', 'long-range'],
    description: 'High-arc finishing kick disguised behind hand feints.',
    backgrounds: ['muay-thai', 'kickboxing', 'taekwondo', 'karate', 'dutch-kickboxing'],
  },
  {
    id: 'sig-teep',
    label: 'Push Kick / Teep',
    category: 'strike',
    simKeys: ['front-kick'],
    relativeBonus: 1.09,
    positions: ['long-range', 'kick-range'],
    description: 'Long spear kick disrupting balance and timing entries.',
    backgrounds: ['muay-thai', 'karate', 'taekwondo', 'sanda', 'kickboxing'],
  },
  {
    id: 'sig-knee',
    label: 'Clinch Knee',
    category: 'clinch',
    simKeys: ['knee', 'clinch-strike'],
    relativeBonus: 1.09,
    positions: ['open-clinch', 'fence-clinch', 'pocket'],
    description: 'Plum control dragging posture down into heavy knees.',
    backgrounds: ['muay-thai', 'kickboxing', 'dutch-kickboxing', 'mma'],
  },
  {
    id: 'sig-flying-knee',
    label: 'Flying Knee',
    category: 'strike',
    simKeys: ['flying-knee'],
    relativeBonus: 1.08,
    positions: ['long-range', 'kick-range', 'boxing-range'],
    description: 'Explosive jumping knee timed to intercept forward lunges.',
    backgrounds: ['muay-thai', 'taekwondo', 'kickboxing', 'mma'],
  },
  {
    id: 'sig-elbow',
    label: 'Cutting Elbow',
    category: 'strike',
    simKeys: ['elbow', 'ground-elbow'],
    relativeBonus: 1.09,
    positions: ['pocket', 'open-clinch', 'fence-clinch', 'top-guard', 'top-mount'],
    description: 'Tight slashing elbow from close range and top control.',
    backgrounds: ['muay-thai', 'combat-sambo', 'mma'],
  },
  {
    id: 'sig-spinning-elbow',
    label: 'Spinning Elbow',
    category: 'strike',
    simKeys: ['spinning-elbow'],
    relativeBonus: 1.08,
    positions: ['pocket', 'boxing-range'],
    description: 'Sudden blind-side back elbow off a broken rhythm.',
    backgrounds: ['muay-thai', 'karate', 'taekwondo', 'sanda'],
  },
  {
    id: 'sig-side-kick',
    label: 'Side Kick',
    category: 'strike',
    simKeys: ['side-kick'],
    relativeBonus: 1.09,
    positions: ['long-range', 'kick-range'],
    description: 'Linear bladed-stance spear stopping blitzes cold.',
    backgrounds: ['karate', 'taekwondo', 'sanda', 'kickboxing'],
  },
  {
    id: 'sig-spinning-kick',
    label: 'Spinning Back Kick',
    category: 'strike',
    simKeys: ['spinning-kick'],
    relativeBonus: 1.08,
    positions: ['kick-range', 'long-range'],
    description: 'High-velocity turning heel thrust catching circle exits.',
    backgrounds: ['taekwondo', 'karate', 'sanda', 'kickboxing'],
  },
  {
    id: 'sig-ground-pound',
    label: 'Ground and Pound',
    category: 'strike',
    simKeys: ['ground-strike', 'ground-elbow'],
    relativeBonus: 1.08,
    positions: ['top-guard', 'top-half-guard', 'top-side-control', 'top-mount'],
    description: 'Heavy postured punches opening submission and stoppage windows.',
    backgrounds: ['combat-sambo', 'wrestling', 'mma', 'none'],
  },

  // Jeet Kune Do (JKD) - 15 Strikes
  { id: 'jkd-strike-straight-lead', label: 'Straight Lead', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.09, positions: ['long-range', 'boxing-range'], description: 'Non-telegraphed lead punch firing directly down the centerline.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-intercept-straight', label: 'Intercepting Straight Lead', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.09, positions: ['long-range', 'boxing-range'], description: 'Stop-hit lead punch interrupting an advancing attack before it lands.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-rear-straight', label: 'Rear Straight', category: 'strike', simKeys: ['cross'], relativeBonus: 1.08, positions: ['boxing-range', 'long-range'], description: 'Compact rear straight launched from a bladed JKD stance.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-backfist', label: 'Vertical Backfist', category: 'strike', simKeys: ['jab', 'hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Whiplash lead backfist snapping outside a tight guard.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-lead-hook', label: 'Lead Hook', category: 'strike', simKeys: ['hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Tight horizontal arc fired off a sudden angle step.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-rear-hook', label: 'Rear Hook', category: 'strike', simKeys: ['hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Short snapping rear hook closing trapping exchanges.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-vertical-punch', label: 'Vertical Fist Punch', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Centerline vertical fist penetrating narrow high-guard frames.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-hammer-fist', label: 'Hammer Fist', category: 'strike', simKeys: ['ground-strike', 'hook'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch', 'top-guard', 'top-mount'], description: 'Descending forearm strike off a break or clinch split.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-lead-uppercut', label: 'Lead Uppercut', category: 'strike', simKeys: ['uppercut'], relativeBonus: 1.08, positions: ['pocket', 'boxing-range'], description: 'Quick rising lead shot splitting tight pocket shells.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-rear-uppercut', label: 'Rear Uppercut', category: 'strike', simKeys: ['uppercut'], relativeBonus: 1.08, positions: ['pocket', 'boxing-range'], description: 'Driving rear uppercut intercepting dipping head entries.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-palm-strike', label: 'Open Palm Strike', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket', 'open-clinch'], description: 'Fast heel-of-palm thrust disrupting posture and guard alignment.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-elbow-slash', label: 'Slashing Elbow', category: 'strike', simKeys: ['elbow'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch', 'fence-clinch'], description: 'Tight horizontal elbow cutting inside trapped hands.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-rising-elbow', label: 'Rising Elbow', category: 'strike', simKeys: ['elbow'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Upward inside elbow meeting forward crowding pressure.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-spinning-backfist', label: 'Spinning Backfist', category: 'strike', simKeys: ['spinning-elbow', 'hook'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Deceptive turning whip fired when opponents circle toward the back.', backgrounds: ['jkd'] },
  { id: 'jkd-strike-split-entry-lead', label: 'Split-Entry Lead Punch', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.09, positions: ['boxing-range', 'long-range'], description: 'Simultaneous check and straight lead colliding into the opponent\'s punch.', backgrounds: ['jkd'] },

  // Jeet Kune Do (JKD) - Kicks (all MMA-legal)
  { id: 'jkd-kick-leading-side-kick', label: 'Leading Side Kick', category: 'strike', simKeys: ['leading-side-kick', 'side-kick'], relativeBonus: 1.1, positions: ['long-range', 'kick-range'], description: 'Bruce Lee\'s explosive lead-leg side kick built for distance control, body damage, and combo setups.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-jeet-tek', label: 'Jeet Tek (Stop Kick)', category: 'strike', simKeys: ['jeet-tek', 'low-kick'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'Intercepting lead-leg stop kick timed to halt forward pressure and open counter strikes.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-stop-kick', label: 'Lead Side Stop Kick', category: 'strike', simKeys: ['jeet-tek', 'side-kick', 'low-kick'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'Linear lead-leg check stopping an advancing base at the thigh or hip.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-oblique-thigh', label: 'Oblique Thigh Kick', category: 'strike', simKeys: ['low-kick', 'front-kick'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'MMA-legal lead-leg push to the lower thigh disrupting forward entries.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-side-body', label: 'Lead Side Kick to Body', category: 'strike', simKeys: ['leading-side-kick', 'side-kick'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'Bladed thrusting heel kick driving cleanly into the midsection.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-front-push', label: 'Intercepting Front Push Kick', category: 'strike', simKeys: ['front-kick'], relativeBonus: 1.08, positions: ['long-range', 'kick-range'], description: 'Straight lead or rear push kick halting pressure before boxing range.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-calf-snap', label: 'Snap Calf Kick', category: 'strike', simKeys: ['calf-kick'], relativeBonus: 1.08, positions: ['kick-range', 'boxing-range'], description: 'Quick low arc biting the outside calf from a neutral stance.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-low-round', label: 'Low Roundhouse Kick', category: 'strike', simKeys: ['low-kick'], relativeBonus: 1.08, positions: ['kick-range', 'boxing-range'], description: 'Economical whip chopping the outer thigh without telegraphing.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-mid-round', label: 'Body Roundhouse Kick', category: 'strike', simKeys: ['body-kick'], relativeBonus: 1.08, positions: ['kick-range', 'long-range'], description: 'Snapping mid-section round kick exploiting raised high guards.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-hook-kick', label: 'Lead Hook Kick', category: 'strike', simKeys: ['head-kick', 'body-kick'], relativeBonus: 1.07, positions: ['kick-range', 'long-range'], description: 'Lateral heel whip wrapping around a bladed guard.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-high-round', label: 'High Roundhouse Kick', category: 'strike', simKeys: ['head-kick'], relativeBonus: 1.08, positions: ['kick-range', 'long-range'], description: 'Sudden lead- or rear-leg high kick hidden behind hand feints.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-spinning-back', label: 'Spinning Back Kick', category: 'strike', simKeys: ['spinning-kick'], relativeBonus: 1.08, positions: ['kick-range', 'long-range'], description: 'Piercing turning heel thrust to the midsection.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-rear-side', label: 'Rear Side Kick', category: 'strike', simKeys: ['side-kick'], relativeBonus: 1.08, positions: ['long-range', 'kick-range'], description: 'Driving step-behind side kick pushing opponents straight to the fence.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-pendulum-side', label: 'Pendulum Side Kick', category: 'strike', simKeys: ['side-kick'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'Closing-distance shuffle straight into a stinging lead side kick.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-front-shin-body', label: 'Snapping Front Kick to Body', category: 'strike', simKeys: ['front-kick'], relativeBonus: 1.08, positions: ['long-range', 'kick-range'], description: 'Fast ball-of-foot dart beneath raised elbows.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-inside-leg', label: 'Inside Leg Kick', category: 'strike', simKeys: ['low-kick', 'calf-kick'], relativeBonus: 1.08, positions: ['kick-range', 'boxing-range'], description: 'Quick lead-leg tap disrupting stance stability and rhythm.', backgrounds: ['jkd'] },
  { id: 'jkd-kick-step-knee', label: 'Intercepting Step-Up Knee', category: 'clinch', simKeys: ['knee', 'flying-knee'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch', 'boxing-range'], description: 'Sharp rising knee timing aggressive forward ducking entries.', backgrounds: ['jkd'] },

  // Jeet Kune Do (JKD) - 12 Hand Trapping & Controls
  { id: 'jkd-trap-pak-sao', label: 'Pak Sao (Slapping Hand Trap)', category: 'strike', simKeys: ['jab', 'cross', 'hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket', 'open-clinch'], description: 'Quick inward slap clearing the opponent\'s lead hand to open the centerline.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-lop-sao', label: 'Lop Sao (Pulling Hand Control)', category: 'clinch', simKeys: ['clinch-strike', 'hook'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Pulling wrist/forearm yank collapsing balance into a tight punch or elbow.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-jut-sao', label: 'Jut Sao (Jerking Hand Clear)', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Sharp downward snap stripping a probing guard hand aside.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-tan-sao', label: 'Tan Sao (Dispersing Bridge)', category: 'strike', simKeys: ['cross', 'elbow'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch'], description: 'Forward palm-up bridge redirecting incoming pressure into a counter.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-bong-sao', label: 'Bong Sao (Wing Arm Deflection)', category: 'clinch', simKeys: ['elbow', 'clinch-strike'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch'], description: 'High-elbow wedge deflecting tight hooks into immediate counter angles.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-huan-sao', label: 'Huan Sao (Circling Trap)', category: 'strike', simKeys: ['cross', 'uppercut'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch'], description: 'Compact wrist circle switching sides to penetrate stubborn frames.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-fook-sao', label: 'Fook Sao (Controlling Bridge)', category: 'clinch', simKeys: ['clinch-strike', 'knee'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch', 'fence-clinch'], description: 'Sensory forearm control feeling weight shifts before committing.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-bil-sao', label: 'Bil Sao (Thrusting Frame)', category: 'strike', simKeys: ['jab', 'elbow'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Straight deflecting frame maintaining distance (no illegal eye strikes).', backgrounds: ['jkd'] },
  { id: 'jkd-trap-gum-sao', label: 'Gum Sao (Pinning Hand)', category: 'strike', simKeys: ['cross', 'hook'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Downward pin immobilizing a low hand to clear head shots.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-wu-sao', label: 'Wu Sao (Checking Rear Guard)', category: 'strike', simKeys: ['cross', 'uppercut'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Compact centerline check safeguarding the chin during entries.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-double-hand-trap', label: 'Cross-Hand Pin & Enter', category: 'clinch', simKeys: ['clinch-strike', 'knee', 'elbow'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Pinning both forearms briefly to slice straight into elbows or knees.', backgrounds: ['jkd'] },
  { id: 'jkd-trap-collar-check', label: 'Frame-to-Collar Check', category: 'clinch', simKeys: ['clinch-strike', 'foot-sweep'], relativeBonus: 1.07, positions: ['open-clinch', 'fence-clinch'], description: 'Bridging straight from hand contact into head control and angle exits.', backgrounds: ['jkd'] },

  // Jeet Kune Do (JKD) - 14 Footwork Techniques
  { id: 'jkd-foot-step-slide', label: 'Step-and-Slide', category: 'strike', simKeys: ['jab', 'side-kick'], relativeBonus: 1.07, positions: ['long-range', 'boxing-range'], description: 'Fundamental micro-advance keeping stance balanced and ready.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-pendulum', label: 'Pendulum Step', category: 'strike', simKeys: ['side-kick', 'jab'], relativeBonus: 1.08, positions: ['long-range', 'kick-range'], description: 'Rear-to-lead weight transfer covering huge ground explosively.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-push-shuffle', label: 'Push Shuffle', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Sudden burst forward launched off the back foot.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-quick-retreat', label: 'Quick Slide Retreat', category: 'strike', simKeys: ['front-kick', 'jab'], relativeBonus: 1.07, positions: ['long-range', 'boxing-range'], description: 'Half-step pull just outside punching reach to counter cleanly.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-circle-lead', label: 'Lead-Side Circle Step', category: 'strike', simKeys: ['jab', 'hook'], relativeBonus: 1.07, positions: ['long-range', 'boxing-range'], description: 'Gliding outside the opponent\'s power hand while keeping range.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-circle-rear', label: 'Rear-Side Angle Step', category: 'strike', simKeys: ['cross', 'body-kick'], relativeBonus: 1.07, positions: ['long-range', 'kick-range'], description: 'Slipping toward the open side to line up rear kicks and straights.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-pivot-out', label: 'Lead-Foot Pivot', category: 'strike', simKeys: ['hook', 'cross'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Crisp rotational exit turning rushing opponents onto empty air.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-quarter-turn', label: 'Quarter-Turn Cut', category: 'strike', simKeys: ['hook', 'low-kick'], relativeBonus: 1.07, positions: ['boxing-range', 'kick-range'], description: 'Tight forty-five degree step creating blind-side attack lanes.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-curved-step', label: 'Curved-Line Entry', category: 'strike', simKeys: ['cross', 'hook'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Arcing step dodging straight counters while closing safely.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-burst-step', label: 'Explosive Burst Entry', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Zero-telegraph spring across kicking range into straight punches.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-half-step-feint', label: 'Broken-Rhythm Half Step', category: 'strike', simKeys: ['jab', 'calf-kick'], relativeBonus: 1.07, positions: ['long-range', 'kick-range', 'boxing-range'], description: 'Short hesitation step triggering premature defensive reactions.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-fade-angle', label: 'Fade-and-Angle Reset', category: 'strike', simKeys: ['front-kick', 'side-kick'], relativeBonus: 1.07, positions: ['boxing-range', 'long-range'], description: 'Clean exit step re-establishing optimal intercepting distance.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-switch-step', label: 'Economic Stance Switch', category: 'strike', simKeys: ['cross', 'body-kick'], relativeBonus: 1.07, positions: ['kick-range', 'boxing-range'], description: 'Seamless stance shift lining up rear-side angles without crossing feet.', backgrounds: ['jkd'] },
  { id: 'jkd-foot-angle-reset', label: 'Lateral Center-Line Reset', category: 'strike', simKeys: ['jab', 'low-kick'], relativeBonus: 1.07, positions: ['long-range', 'boxing-range'], description: 'Constant small adjustments owning the centerline off the fence.', backgrounds: ['jkd'] },

  // Jeet Kune Do (JKD) - 12 Combo Techniques
  { id: 'jkd-combo-lead-cross', label: 'Straight Lead to Rear Cross', category: 'strike', simKeys: ['jab', 'cross', 'combination'], relativeBonus: 1.08, positions: ['boxing-range', 'long-range'], description: 'Fast two-beat centerline entry punishing high-guard reactions.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-pak-cross', label: 'Pak Sao to Rear Straight', category: 'strike', simKeys: ['cross', 'combination'], relativeBonus: 1.09, positions: ['boxing-range', 'pocket'], description: 'Slap trap immediately clearing the lead lane for a crisp cross.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-side-lead', label: 'Stop Kick to Straight Lead', category: 'strike', simKeys: ['side-kick', 'jab', 'combination'], relativeBonus: 1.09, positions: ['long-range', 'kick-range'], description: 'Low check freeze straight into an explosive closing lead punch.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-lop-hook', label: 'Lop Sao to Lead Hook', category: 'strike', simKeys: ['hook', 'combination'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Pulling hand break dragging the chin directly into a tight hook.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-backfist-cross', label: 'Backfist to Rear Cross', category: 'strike', simKeys: ['jab', 'cross', 'combination'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'High snapping distraction opening a direct straight down the pipe.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-low-high', label: 'Oblique Kick to High Straight', category: 'strike', simKeys: ['low-kick', 'cross', 'combination'], relativeBonus: 1.08, positions: ['long-range', 'kick-range'], description: 'Low-line disruption dropping the hands before firing upstairs.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-feint-intercept', label: 'Feint-Draw to Intercepting Lead', category: 'strike', simKeys: ['jab', 'cross'], relativeBonus: 1.09, positions: ['long-range', 'boxing-range'], description: 'Half-beat feint baiting a lunge straight into the stop-hit.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-trap-elbow', label: 'Trapping Clear to Slashing Elbow', category: 'clinch', simKeys: ['elbow', 'clinch-strike'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch'], description: 'Clearing both wrists inline to slice through with an inside elbow.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-pendulum-kick-hook', label: 'Pendulum Step to Body Kick & Hook', category: 'strike', simKeys: ['body-kick', 'hook', 'combination'], relativeBonus: 1.08, positions: ['kick-range', 'boxing-range'], description: 'Closing glide straight into a whipping kick and pivoting hook.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-pak-low-cross', label: 'Pak Sao, Cross & Calf Kick', category: 'strike', simKeys: ['cross', 'calf-kick', 'jab-low-kick'], relativeBonus: 1.08, positions: ['boxing-range', 'kick-range'], description: 'Classic three-beat trap, straight exit, and stinging leg chop.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-angle-upper-hook', label: 'Angle Step to Uppercut-Hook', category: 'strike', simKeys: ['uppercut-hook', 'uppercut', 'hook'], relativeBonus: 1.08, positions: ['pocket', 'boxing-range'], description: 'Stepping off the line to attack underneath and around the guard.', backgrounds: ['jkd'] },
  { id: 'jkd-combo-check-counter-exit', label: 'Check Hook to Pivot Reset', category: 'strike', simKeys: ['hook', 'side-kick'], relativeBonus: 1.08, positions: ['boxing-range', 'kick-range'], description: 'Pivoting intercept followed instantly by a clean distance reset.', backgrounds: ['jkd'] },

  // Stockton Pressure Fighting - signature move, volume boxing, body work, dirty boxing, and BJJ
  { id: 'sig-stockton-slap', label: 'Stockton Slap', category: 'strike', simKeys: ['stockton-slap'], relativeBonus: 1.09, positions: ['boxing-range', 'pocket', 'open-clinch'], description: 'Open-palm slap disrupting rhythm, stinging pride, and provoking opponents into exchanges.', backgrounds: ['stockton-pressure', 'boxing', 'mma'] },
  { id: 'stk-high-volume-jab', label: 'High-Volume Jab', category: 'strike', simKeys: ['jab'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Persistent pawing and snapping jab keeping opponents pinned on the defensive.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-long-straight', label: 'Long Straight Punch', category: 'strike', simKeys: ['cross', 'jab-cross'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Full-extension straight shots fired down the pipe at relaxed rhythm.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-repeated-straights', label: 'Repeated Straight Punches', category: 'strike', simKeys: ['jab-cross-jab-cross', 'jab-cross'], relativeBonus: 1.09, positions: ['boxing-range', 'pocket'], description: 'Non-stop straight chains that overwhelm high guards through sheer output.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-double-jab', label: 'Double Jab', category: 'strike', simKeys: ['double-jab-cross', 'double-jab-cross-hook'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Doubled lead hand measuring distance and closing straight into combinations.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-body-jab', label: 'Body Jab', category: 'strike', simKeys: ['body-punch', 'body-jab-head-cross'], relativeBonus: 1.08, positions: ['long-range', 'boxing-range'], description: 'Taxing straight probe to the solar plexus that slows opponent footwork.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-body-cross', label: 'Body Cross', category: 'strike', simKeys: ['body-punch', 'jab-body-cross-head-hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Level-changing rear straight punched deep into the ribs.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-body-hook', label: 'Body Hook', category: 'strike', simKeys: ['body-punch', 'body-hook-head-hook-cross', 'jab-cross-body-hook-head-hook'], relativeBonus: 1.09, positions: ['boxing-range', 'pocket'], description: 'Short digging hook behind the elbows wearing down cardio over long rounds.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-head-body-combo', label: 'Head-Body Combination', category: 'strike', simKeys: ['jab-body-cross-head-hook', 'jab-cross-body-hook-head-hook', 'jab-cross-body-hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Alternating high-low flurries keeping the opponent guessing where the next shot lands.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-body-head-combo', label: 'Body-Head Combination', category: 'strike', simKeys: ['body-hook-head-hook-cross', 'body-hook-head-hook'], relativeBonus: 1.08, positions: ['boxing-range', 'pocket'], description: 'Drops the hands with sharp ribs shots before wrapping hooks upstairs.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-lead-hook', label: 'Lead Hook', category: 'strike', simKeys: ['hook', 'double-jab-cross-hook'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Tight relaxed hook catching opponents retreating along the fence.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-rear-hook', label: 'Rear Hook', category: 'strike', simKeys: ['hook', 'body-hook-head-hook-cross'], relativeBonus: 1.07, positions: ['boxing-range', 'pocket'], description: 'Looping rear hook keeping volume relentless inside close exchanges.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-uppercut', label: 'Uppercut', category: 'strike', simKeys: ['uppercut', 'jab-cross-uppercut'], relativeBonus: 1.07, positions: ['pocket', 'open-clinch'], description: 'Short climbing uppercut splitting narrow guards during dirty boxing exchanges.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-dirty-boxing', label: 'Dirty Boxing', category: 'clinch', simKeys: ['clinch-strike', 'hook'], relativeBonus: 1.09, positions: ['pocket', 'open-clinch', 'fence-clinch'], description: 'Constant collar-tie peppering that drains energy and punishes resting opponents.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-short-hooks', label: 'Short Hooks', category: 'clinch', simKeys: ['clinch-strike', 'hook'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch', 'fence-clinch'], description: 'Compact close-quarters hooks landed off the break and in tight ties.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-short-uppercuts', label: 'Short Uppercuts', category: 'clinch', simKeys: ['clinch-strike', 'uppercut'], relativeBonus: 1.08, positions: ['pocket', 'open-clinch', 'fence-clinch'], description: 'Fast inside uppercuts snapping heads back in clinch fights.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-clinch-punches', label: 'Clinch Punches', category: 'clinch', simKeys: ['clinch-strike'], relativeBonus: 1.08, positions: ['open-clinch', 'fence-clinch'], description: 'Steady volume punches along the fence keeping scorecards and tempo moving.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-hand-fighting', label: 'Hand Fighting', category: 'clinch', simKeys: ['clinch-strike', 'jab'], relativeBonus: 1.07, positions: ['boxing-range', 'open-clinch', 'fence-clinch'], description: 'Active wrist control and framing to create punching lanes and stop shots.', backgrounds: ['stockton-pressure'] },
  { id: 'stk-back-control', label: 'Back Control', category: 'submission', simKeys: ['take-back', 'rear-naked-choke'], relativeBonus: 1.08, positions: ['top-side-control', 'top-mount', 'back-control', 'turtle-top'], description: 'Patient hook control and hand fighting to stay attached and hunt the neck.', backgrounds: ['stockton-pressure'] },
];

export const SIGNATURE_TECHNIQUE_BY_ID: Record<string, SignatureTechniqueDef> = Object.fromEntries(
  ALL_SIGNATURE_TECHNIQUES.map((t) => [t.id, t])
);

export const FIGHTING_BACKGROUNDS: FightingBackgroundDef[] = [
  {
    id: 'bjj',
    label: 'Brazilian Jiu-Jitsu (BJJ)',
    shortLabel: 'BJJ',
    description: 'Guard retention, positional hierarchy and high-percentage submissions.',
    statWeights: { striking: 0.72, grappling: 1.32, wrestling: 0.85, submissions: 1.38, cardio: 0.95, durability: 0.78 },
    tacticalBias: { submissionPreference: 18, cageControlPreference: -4, boxingPreference: -6 },
    compatibleCoaches: ['grappling', 'submission', 'jiu-jitsu', 'bjj', 'mma'],
    signatureIds: ['sig-triangle', 'sig-armbar', 'sig-rnc', 'sig-kimura', 'sig-guillotine', 'sig-sweep', 'sig-darce', 'sig-anaconda', 'sig-heel-hook', 'sig-omoplata', 'sig-ezekiel', 'sig-north-south', 'sig-arm-triangle'],
  },
  {
    id: 'wrestling',
    label: 'Wrestling',
    shortLabel: 'Wrestling',
    description: 'Relentless takedowns, scrambles, mat returns and positional control.',
    statWeights: { striking: 0.75, grappling: 1.08, wrestling: 1.38, submissions: 0.72, cardio: 1.15, durability: 0.92 },
    tacticalBias: { takedownPreference: 20, cageControlPreference: 12, pressurePreference: 10 },
    compatibleCoaches: ['wrestling', 'grappling', 'mma', 'strength'],
    signatureIds: ['sig-double-leg', 'sig-single-leg', 'sig-body-lock', 'sig-mat-return', 'sig-reactive-td', 'sig-guillotine', 'sig-darce', 'sig-arm-triangle', 'sig-ground-pound', 'sig-overhand'],
  },
  {
    id: 'freestyle-wrestling',
    label: 'Freestyle Wrestling',
    shortLabel: 'Freestyle',
    description: 'Explosive leg attacks, low singles and rapid scrambling chains.',
    statWeights: { striking: 0.74, grappling: 1.04, wrestling: 1.42, submissions: 0.7, cardio: 1.18, durability: 0.92 },
    tacticalBias: { takedownPreference: 22, pressurePreference: 10, counterPreference: 6 },
    compatibleCoaches: ['wrestling', 'grappling', 'mma'],
    signatureIds: ['sig-double-leg', 'sig-single-leg', 'sig-reactive-td', 'sig-inside-trip', 'sig-mat-return', 'sig-anaconda', 'sig-overhand'],
  },
  {
    id: 'greco-roman-wrestling',
    label: 'Greco-Roman Wrestling',
    shortLabel: 'Greco-Roman',
    description: 'Upper-body dominance, pummeling, body locks and fence pressure.',
    statWeights: { striking: 0.78, grappling: 1.12, wrestling: 1.36, submissions: 0.68, cardio: 1.06, durability: 1.0 },
    tacticalBias: { clinchPreference: 22, cageControlPreference: 18, takedownPreference: 14 },
    compatibleCoaches: ['wrestling', 'clinch', 'mma'],
    signatureIds: ['sig-body-lock', 'sig-hip-throw', 'sig-mat-return', 'sig-outside-trip', 'sig-inside-trip'],
  },
  {
    id: 'judo',
    label: 'Judo',
    shortLabel: 'Judo',
    description: 'Balance disruption, trips, hip throws and quick transitional arm locks.',
    statWeights: { striking: 0.72, grappling: 1.24, wrestling: 1.22, submissions: 1.04, cardio: 0.96, durability: 0.82 },
    tacticalBias: { clinchPreference: 18, takedownPreference: 14, submissionPreference: 6 },
    compatibleCoaches: ['judo', 'grappling', 'wrestling', 'mma'],
    signatureIds: ['sig-hip-throw', 'sig-outside-trip', 'sig-inside-trip', 'sig-foot-sweep', 'sig-armbar', 'sig-body-lock', 'sig-kimura', 'sig-arm-triangle', 'sig-ezekiel'],
  },
  {
    id: 'sambo',
    label: 'Sambo',
    shortLabel: 'Sambo',
    description: 'Balanced throws, leg locks and relentless top control transitions.',
    statWeights: { striking: 0.8, grappling: 1.2, wrestling: 1.18, submissions: 1.15, cardio: 0.95, durability: 0.72 },
    tacticalBias: { takedownPreference: 14, submissionPreference: 12, clinchPreference: 10 },
    compatibleCoaches: ['sambo', 'grappling', 'wrestling', 'mma'],
    signatureIds: ['sig-armbar', 'sig-kneebar', 'sig-ankle-lock', 'sig-heel-hook', 'sig-hip-throw', 'sig-outside-trip', 'sig-single-leg', 'sig-body-lock', 'sig-foot-sweep'],
  },
  {
    id: 'combat-sambo',
    label: 'Combat Sambo',
    shortLabel: 'Combat Sambo',
    description: 'Hard-nosed blending of crashing entries, throws, elbows and top submissions.',
    statWeights: { striking: 1.04, grappling: 1.12, wrestling: 1.14, submissions: 0.98, cardio: 0.92, durability: 0.8 },
    tacticalBias: { takedownPreference: 12, pressurePreference: 14, clinchPreference: 8 },
    compatibleCoaches: ['sambo', 'wrestling', 'striking', 'mma'],
    signatureIds: ['sig-overhand', 'sig-double-leg', 'sig-body-lock', 'sig-hip-throw', 'sig-outside-trip', 'sig-ground-pound', 'sig-elbow', 'sig-rnc', 'sig-arm-triangle', 'sig-kneebar'],
  },
  {
    id: 'boxing',
    label: 'Boxing',
    shortLabel: 'Boxing',
    description: 'Crisp hands, footwork, head movement and structured pocket combinations.',
    statWeights: { striking: 1.38, grappling: 0.7, wrestling: 0.74, submissions: 0.62, cardio: 1.26, durability: 1.3 },
    tacticalBias: { boxingPreference: 22, counterPreference: 10, kickPreference: -12, takedownPreference: -12 },
    compatibleCoaches: ['boxing', 'striking', 'mma'],
    signatureIds: ['sig-jab', 'sig-cross', 'sig-hook', 'sig-uppercut', 'sig-overhand', 'sig-body-shot', 'sig-combo'],
  },
  {
    id: 'kickboxing',
    label: 'Kickboxing',
    shortLabel: 'Kickboxing',
    description: 'Fluid punch-kick blending, distance management and multi-level attacks.',
    statWeights: { striking: 1.35, grappling: 0.72, wrestling: 0.74, submissions: 0.64, cardio: 1.28, durability: 1.27 },
    tacticalBias: { kickPreference: 16, boxingPreference: 12, takedownPreference: -10 },
    compatibleCoaches: ['kickboxing', 'striking', 'muay-thai', 'mma'],
    signatureIds: ['sig-jab', 'sig-cross', 'sig-low-kick', 'sig-calf-kick', 'sig-body-kick', 'sig-head-kick', 'sig-combo', 'sig-body-shot', 'sig-teep', 'sig-side-kick'],
  },
  {
    id: 'muay-thai',
    label: 'Muay Thai',
    shortLabel: 'Muay Thai',
    description: 'Eight-limbs striking with punishing kicks, knees, elbows and clinch poise.',
    statWeights: { striking: 1.36, grappling: 0.8, wrestling: 0.78, submissions: 0.62, cardio: 1.2, durability: 1.24 },
    tacticalBias: { kickPreference: 18, clinchPreference: 16, pressurePreference: 10, takedownPreference: -8 },
    compatibleCoaches: ['muay-thai', 'striking', 'kickboxing', 'mma'],
    signatureIds: ['sig-low-kick', 'sig-calf-kick', 'sig-body-kick', 'sig-head-kick', 'sig-teep', 'sig-knee', 'sig-flying-knee', 'sig-elbow', 'sig-spinning-elbow', 'sig-catch-kick-td', 'sig-foot-sweep'],
  },
  {
    id: 'dutch-kickboxing',
    label: 'Dutch Kickboxing',
    shortLabel: 'Dutch KB',
    description: 'High-guard forward pressure combining heavy punches into crushing leg kicks.',
    statWeights: { striking: 1.38, grappling: 0.72, wrestling: 0.74, submissions: 0.6, cardio: 1.24, durability: 1.32 },
    tacticalBias: { pressurePreference: 20, kickPreference: 14, boxingPreference: 14, takedownPreference: -10 },
    compatibleCoaches: ['kickboxing', 'muay-thai', 'striking', 'mma'],
    signatureIds: ['sig-combo', 'sig-low-kick', 'sig-calf-kick', 'sig-body-shot', 'sig-hook', 'sig-uppercut', 'sig-knee', 'sig-cross'],
  },
  {
    id: 'karate',
    label: 'Karate',
    shortLabel: 'Karate',
    description: 'In-and-out blitzes, bladed angles, crisp counters and distance kicks.',
    statWeights: { striking: 1.3, grappling: 0.74, wrestling: 0.76, submissions: 0.66, cardio: 1.3, durability: 1.24 },
    tacticalBias: { counterPreference: 18, kickPreference: 14, takedownPreference: -8 },
    compatibleCoaches: ['striking', 'kickboxing', 'mma'],
    signatureIds: ['sig-side-kick', 'sig-teep', 'sig-head-kick', 'sig-spinning-kick', 'sig-cross', 'sig-spinning-elbow'],
  },
  {
    id: 'taekwondo',
    label: 'Taekwondo',
    shortLabel: 'Taekwondo',
    description: 'Dynamic long-range kicking mechanics, speed and unpredictable angles.',
    statWeights: { striking: 1.32, grappling: 0.68, wrestling: 0.7, submissions: 0.66, cardio: 1.34, durability: 1.3 },
    tacticalBias: { kickPreference: 24, counterPreference: 12, takedownPreference: -12 },
    compatibleCoaches: ['striking', 'kickboxing', 'mma'],
    signatureIds: ['sig-head-kick', 'sig-body-kick', 'sig-side-kick', 'sig-spinning-kick', 'sig-teep', 'sig-flying-knee'],
  },
  {
    id: 'sanda',
    label: 'Sanda',
    shortLabel: 'Sanda',
    description: 'Chinese kickboxing fused with fast catch-kick sweeps and takedowns.',
    statWeights: { striking: 1.2, grappling: 0.88, wrestling: 1.06, submissions: 0.68, cardio: 1.18, durability: 1.0 },
    tacticalBias: { kickPreference: 12, takedownPreference: 10, counterPreference: 10 },
    compatibleCoaches: ['striking', 'kickboxing', 'wrestling', 'mma'],
    signatureIds: ['sig-catch-kick-td', 'sig-side-kick', 'sig-foot-sweep', 'sig-low-kick', 'sig-body-kick', 'sig-hip-throw', 'sig-outside-trip', 'sig-spinning-kick'],
  },
  {
    id: 'luta-livre',
    label: 'Luta Livre',
    shortLabel: 'Luta Livre',
    description: 'No-gi Brazilian grappling emphasizing front headlocks, chokes and leg attacks.',
    statWeights: { striking: 0.8, grappling: 1.26, wrestling: 0.96, submissions: 1.32, cardio: 0.92, durability: 0.74 },
    tacticalBias: { submissionPreference: 18, pressurePreference: 8 },
    compatibleCoaches: ['grappling', 'submission', 'bjj', 'mma'],
    signatureIds: ['sig-guillotine', 'sig-darce', 'sig-anaconda', 'sig-rnc', 'sig-heel-hook', 'sig-kneebar', 'sig-kimura', 'sig-triangle', 'sig-armbar', 'sig-north-south'],
  },
  {
    id: 'catch-wrestling',
    label: 'Catch Wrestling',
    shortLabel: 'Catch',
    description: 'Pinning-first grappling with ruthless rides, cranks and shoulder locks.',
    statWeights: { striking: 0.76, grappling: 1.18, wrestling: 1.26, submissions: 1.16, cardio: 0.88, durability: 0.76 },
    tacticalBias: { takedownPreference: 14, submissionPreference: 14, pressurePreference: 10 },
    compatibleCoaches: ['wrestling', 'grappling', 'submission', 'mma'],
    signatureIds: ['sig-catch-americana', 'sig-kimura', 'sig-neck-crank', 'sig-ankle-lock', 'sig-toe-hold', 'sig-kneebar', 'sig-heel-hook', 'sig-double-leg'],
  },
  {
    id: 'jkd',
    label: 'Jeet Kune Do (JKD)',
    shortLabel: 'JKD',
    description: 'Intercepting timing, economical footwork, straight leads, hand trapping and adaptable MMA striking.',
    statWeights: { striking: 1.24, grappling: 0.9, wrestling: 0.88, submissions: 0.78, cardio: 1.18, durability: 1.02 },
    tacticalBias: { counterPreference: 18, kickPreference: 8, boxingPreference: 12, pressurePreference: -2 },
    compatibleCoaches: ['jkd', 'striking', 'kickboxing', 'mma'],
    signatureIds: [
      'jkd-strike-straight-lead', 'jkd-strike-intercept-straight', 'jkd-strike-rear-straight', 'jkd-strike-backfist', 'jkd-strike-lead-hook',
      'jkd-strike-rear-hook', 'jkd-strike-vertical-punch', 'jkd-strike-hammer-fist', 'jkd-strike-lead-uppercut', 'jkd-strike-rear-uppercut',
      'jkd-strike-palm-strike', 'jkd-strike-elbow-slash', 'jkd-strike-rising-elbow', 'jkd-strike-spinning-backfist', 'jkd-strike-split-entry-lead',
      'jkd-kick-leading-side-kick', 'jkd-kick-jeet-tek',
      'jkd-kick-stop-kick', 'jkd-kick-oblique-thigh', 'jkd-kick-side-body', 'jkd-kick-front-push', 'jkd-kick-calf-snap',
      'jkd-kick-low-round', 'jkd-kick-mid-round', 'jkd-kick-hook-kick', 'jkd-kick-high-round', 'jkd-kick-spinning-back',
      'jkd-kick-rear-side', 'jkd-kick-pendulum-side', 'jkd-kick-front-shin-body', 'jkd-kick-inside-leg', 'jkd-kick-step-knee',
      'jkd-trap-pak-sao', 'jkd-trap-lop-sao', 'jkd-trap-jut-sao', 'jkd-trap-tan-sao', 'jkd-trap-bong-sao',
      'jkd-trap-huan-sao', 'jkd-trap-fook-sao', 'jkd-trap-bil-sao', 'jkd-trap-gum-sao', 'jkd-trap-wu-sao',
      'jkd-trap-double-hand-trap', 'jkd-trap-collar-check',
      'jkd-foot-step-slide', 'jkd-foot-pendulum', 'jkd-foot-push-shuffle', 'jkd-foot-quick-retreat', 'jkd-foot-circle-lead',
      'jkd-foot-circle-rear', 'jkd-foot-pivot-out', 'jkd-foot-quarter-turn', 'jkd-foot-curved-step', 'jkd-foot-burst-step',
      'jkd-foot-half-step-feint', 'jkd-foot-fade-angle', 'jkd-foot-switch-step', 'jkd-foot-angle-reset',
      'jkd-combo-lead-cross', 'jkd-combo-pak-cross', 'jkd-combo-side-lead', 'jkd-combo-lop-hook', 'jkd-combo-backfist-cross',
      'jkd-combo-low-high', 'jkd-combo-feint-intercept', 'jkd-combo-trap-elbow', 'jkd-combo-pendulum-kick-hook', 'jkd-combo-pak-low-cross',
      'jkd-combo-angle-upper-hook', 'jkd-combo-check-counter-exit',
    ],
  },
  {
    id: 'stockton-pressure',
    label: 'Stockton Pressure Fighting',
    shortLabel: 'Stockton',
    description: 'High-volume boxing pressure, taxing body work, calm composure under fire, endless cardio, and dangerous BJJ submissions.',
    statWeights: { striking: 1.18, grappling: 0.96, wrestling: 0.68, submissions: 1.08, cardio: 1.14, durability: 0.96 },
    tacticalBias: { boxingPreference: 18, pressurePreference: 20, submissionPreference: 14, clinchPreference: 10, cageControlPreference: 10, kickPreference: -10 },
    compatibleCoaches: ['stockton-pressure', 'submissions', 'striking', 'cardio', 'boxing', 'bjj', 'mma'],
    signatureIds: [
      'sig-stockton-slap',
      'stk-high-volume-jab',
      'stk-long-straight',
      'stk-repeated-straights',
      'stk-double-jab',
      'stk-body-jab',
      'stk-body-cross',
      'stk-body-hook',
      'stk-head-body-combo',
      'stk-body-head-combo',
      'stk-lead-hook',
      'stk-rear-hook',
      'stk-uppercut',
      'stk-dirty-boxing',
      'stk-short-hooks',
      'stk-short-uppercuts',
      'stk-clinch-punches',
      'stk-hand-fighting',
      'sig-rnc',
      'sig-guillotine',
      'sig-triangle',
      'sig-armbar',
      'sig-kimura',
      'sig-darce',
      'sig-anaconda',
      'stk-back-control',
      'sig-sweep',
    ],
  },
  {
    id: 'viking-berserker',
    label: 'Viking Berserker',
    shortLabel: 'Viking',
    description: 'Aggressive BJJ finisher with a heavy left hand, relentless forward pressure, active clinch work, and explosive situational takedowns. Takes risks for finishes and stays dangerous everywhere without free stat inflation.',
    statWeights: { striking: 1.06, grappling: 1.06, wrestling: 0.92, submissions: 1.12, cardio: 0.94, durability: 0.9 },
    tacticalBias: { pressurePreference: 20, submissionPreference: 22, boxingPreference: 12, clinchPreference: 14, takedownPreference: 4, cageControlPreference: 12 },
    compatibleCoaches: ['submissions', 'bjj', 'striking', 'boxing', 'grappling', 'mma'],
    signatureIds: [
      'sig-cross',
      'sig-hook',
      'sig-overhand',
      'sig-uppercut',
      'sig-body-shot',
      'stk-lead-hook',
      'stk-rear-hook',
      'stk-body-hook',
      'stk-dirty-boxing',
      'stk-clinch-punches',
      'sig-double-leg',
      'sig-single-leg',
      'sig-body-lock',
      'sig-rnc',
      'sig-guillotine',
      'sig-darce',
      'sig-anaconda',
      'sig-armbar',
      'sig-triangle',
      'sig-kimura',
      'stk-back-control',
      'sig-ground-pound',
      'sig-knee',
      'sig-elbow',
    ],
  },
  {
    id: 'mma',
    label: 'MMA',
    shortLabel: 'MMA',
    description: 'Modern all-around base trained specifically across striking, fence and mat transitions.',
    statWeights: { striking: 1.0, grappling: 1.0, wrestling: 1.0, submissions: 1.0, cardio: 1.0, durability: 1.0 },
    tacticalBias: { pressurePreference: 4, cageControlPreference: 4 },
    compatibleCoaches: ['mma', 'striking', 'grappling', 'wrestling', 'boxing', 'muay-thai'],
    signatureIds: ['sig-jab', 'sig-cross', 'sig-low-kick', 'sig-calf-kick', 'sig-double-leg', 'sig-single-leg', 'sig-body-lock', 'sig-guillotine', 'sig-rnc', 'sig-darce', 'sig-ground-pound', 'sig-elbow', 'sig-knee'],
  },
  {
    id: 'none',
    label: 'No Formal Background',
    shortLabel: 'Unorthodox',
    description: 'Raw athlete learning the sport directly inside the fight gym.',
    statWeights: { striking: 0.96, grappling: 0.9, wrestling: 0.9, submissions: 0.84, cardio: 1.18, durability: 1.22 },
    tacticalBias: { pressurePreference: 6 },
    compatibleCoaches: ['mma', 'boxing', 'muay-thai', 'wrestling', 'grappling'],
    signatureIds: ['sig-jab', 'sig-hook', 'sig-overhand', 'sig-low-kick', 'sig-double-leg', 'sig-ground-pound'],
  },
];

export const BACKGROUND_BY_ID: Record<FightingBackgroundId, FightingBackgroundDef> = Object.fromEntries(
  FIGHTING_BACKGROUNDS.map((b) => [b.id, b])
) as Record<FightingBackgroundId, FightingBackgroundDef>;

export function signaturesForBackground(id: FightingBackgroundId): SignatureTechniqueDef[] {
  const def = BACKGROUND_BY_ID[id];
  if (!def) return [];
  return def.signatureIds.map((sid) => SIGNATURE_TECHNIQUE_BY_ID[sid]).filter(Boolean);
}

/**
 * Distributes the EXACT preset point budget across the six core ratings according to the chosen
 * background's weights. Guarantees total === budget and each rating stays within [15, 90].
 */
export function allocateForBackground(id: FightingBackgroundId, budget: number): Ratings {
  const def = BACKGROUND_BY_ID[id] ?? BACKGROUND_BY_ID.mma;
  const keys: (keyof Ratings)[] = ['striking', 'grappling', 'wrestling', 'submissions', 'cardio', 'durability'];
  const weightSum = keys.reduce((s, k) => s + def.statWeights[k], 0);
  const out: Ratings = {
    striking: 15,
    grappling: 15,
    wrestling: 15,
    submissions: 15,
    cardio: 15,
    durability: 15,
  };
  let used = 0;
  const remainders: { k: keyof Ratings; frac: number }[] = [];
  for (const k of keys) {
    const exact = (budget * def.statWeights[k]) / weightSum;
    const clamped = clamp(Math.floor(exact), 15, 90);
    out[k] = clamped;
    used += clamped;
    remainders.push({ k, frac: exact - Math.floor(exact) });
  }
  let diff = budget - used;
  if (diff > 0) {
    remainders.sort((a, b) => b.frac - a.frac);
    let idx = 0;
    while (diff > 0 && idx < 300) {
      const key = remainders[idx % remainders.length].k;
      if (out[key] < 90) {
        out[key] += 1;
        diff -= 1;
      }
      idx += 1;
    }
  } else if (diff < 0) {
    remainders.sort((a, b) => a.frac - b.frac);
    let idx = 0;
    while (diff < 0 && idx < 300) {
      const key = remainders[idx % remainders.length].k;
      if (out[key] > 15) {
        out[key] -= 1;
        diff += 1;
      }
      idx += 1;
    }
  }
  return out;
}

/**
 * Returns the relative bonus multiplier (1.07 to 1.10) when an action matches one of the
 * fighter's signature techniques and is executed from a valid position.
 */
export function signatureBonusForAction(
  signatureIds: string[] | undefined,
  actionKey: string,
  position?: FightPosition
): { multiplier: number; def: SignatureTechniqueDef } | null {
  if (!signatureIds || signatureIds.length === 0) return null;
  for (const sid of signatureIds) {
    const def = SIGNATURE_TECHNIQUE_BY_ID[sid];
    if (!def) continue;
    if (!def.simKeys.includes(actionKey as any)) continue;
    if (position && !def.positions.includes(position)) continue;
    return { multiplier: def.relativeBonus, def };
  }
  return null;
}
