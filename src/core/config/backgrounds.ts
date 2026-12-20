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
