import type { FightingBackgroundId } from './backgrounds';
import type { FightPosition, StrikeAction } from '../types/fight';

/**
 * Canonical discipline combo catalog across Boxing, Kickboxing / Muay Thai,
 * Jeet Kune Do (JKD), MMA, and Grappling / BJJ.
 *
 * Every combo integrates directly into the existing FightSimulator action loop,
 * favorite selection UI, AI decision weights, and grounded commentary engine.
 */

export type ComboDiscipline =
  | 'boxing'
  | 'kickboxing-muay-thai'
  | 'jkd'
  | 'mma'
  | 'grappling-bjj';

export const COMBO_DISCIPLINE_LABEL: Record<ComboDiscipline, string> = {
  boxing: 'Boxing',
  'kickboxing-muay-thai': 'Kickboxing & Muay Thai',
  jkd: 'Jeet Kune Do',
  mma: 'MMA',
  'grappling-bjj': 'Grappling & BJJ',
};

export interface ComboDefinition {
  id: string;
  label: string;
  discipline: ComboDiscipline;
  kind: 'strike' | 'mma-chain' | 'grappling-chain';
  /** Exact ordered step names for display and grounded per-step commentary. */
  steps: string[];
  /** Native StrikeAction executed when kind === 'strike' (or opening strike for MMA chains). */
  strikeAction?: StrikeAction;
  /** Which backgrounds naturally learn and can favorite this combo. */
  backgrounds: FightingBackgroundId[];
  /** Valid standing/clinch/ground positions where the combo fits realistically. */
  positions: FightPosition[];
  description: string;
  /** Minimum core rating hint for realism (optional, used to soften/filter suggestions). */
  keySkill?: 'striking' | 'wrestling' | 'grappling' | 'submissions';
}

export const MAX_FAVORITE_COMBOS = 5;

const BOXING_BGS: FightingBackgroundId[] = ['boxing', 'mma', 'kickboxing', 'dutch-kickboxing', 'muay-thai', 'combat-sambo', 'sanda', 'jkd', 'none'];
const KB_MT_BGS: FightingBackgroundId[] = ['kickboxing', 'dutch-kickboxing', 'muay-thai', 'karate', 'taekwondo', 'sanda', 'mma', 'combat-sambo', 'jkd', 'none'];
const JKD_BGS: FightingBackgroundId[] = ['jkd', 'karate', 'kickboxing', 'taekwondo', 'sanda'];
const MMA_BGS: FightingBackgroundId[] = [
  'mma', 'boxing', 'kickboxing', 'dutch-kickboxing', 'muay-thai', 'wrestling', 'freestyle-wrestling',
  'greco-roman-wrestling', 'sambo', 'combat-sambo', 'sanda', 'jkd', 'judo', 'bjj', 'luta-livre', 'catch-wrestling', 'none',
];
const GRAPPLING_BGS: FightingBackgroundId[] = [
  'bjj', 'wrestling', 'freestyle-wrestling', 'greco-roman-wrestling', 'judo', 'sambo', 'combat-sambo', 'luta-livre', 'catch-wrestling', 'mma', 'none',
];

export const COMBO_CATALOG: ComboDefinition[] = [
  // 1. Boxing combos
  {
    id: 'bx-jab-cross-lead-hook',
    label: 'Jab → Cross → Lead Hook',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Cross', 'Lead Hook'],
    strikeAction: 'jab-cross-hook',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Classic three-punch sequence mixing straight speed with a tight hook finish.',
    keySkill: 'striking',
  },
  {
    id: 'bx-jab-body-cross-head-hook',
    label: 'Jab → Body Cross → Head Hook',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Body Cross', 'Head Hook'],
    strikeAction: 'jab-cross-body-hook',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Draws the high guard, drives a cross to the midsection, and wraps upstairs with the hook.',
    keySkill: 'striking',
  },
  {
    id: 'bx-double-jab-rear-uppercut',
    label: 'Double Jab → Rear Uppercut',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Jab', 'Rear Uppercut'],
    strikeAction: 'double-jab-rear-uppercut',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Blind-entry doubled jab lifting the guard right into a rear uppercut.',
    keySkill: 'striking',
  },
  {
    id: 'bx-lead-hook-cross-lead-hook',
    label: 'Lead Hook → Rear Cross → Lead Hook',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Lead Hook', 'Rear Cross', 'Lead Hook'],
    strikeAction: 'lead-hook-cross-lead-hook',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Alternating power rhythm punishing fighters who retreat straight back.',
    keySkill: 'striking',
  },
  {
    id: 'bx-jab-slip-counter-cross',
    label: 'Jab → Slip → Counter Cross',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Slip', 'Counter Cross'],
    strikeAction: 'jab-slip-counter-cross',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'long-range'],
    description: 'Probing jab that baits the return punch, slips outside, and answers with a sharp cross.',
    keySkill: 'striking',
  },
  {
    id: 'bx-jab-cross-body-hook',
    label: 'Jab → Cross → Body Hook',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Cross', 'Body Hook'],
    strikeAction: 'jab-cross-body-hook',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Brings both hands high with the one-two before digging to the liver.',
    keySkill: 'striking',
  },
  {
    id: 'bx-lead-uppercut-rear-hook-cross',
    label: 'Lead Uppercut → Rear Hook → Cross',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Lead Uppercut', 'Rear Hook', 'Cross'],
    strikeAction: 'lead-uppercut-rear-hook-cross',
    backgrounds: BOXING_BGS,
    positions: ['pocket', 'boxing-range'],
    description: 'Tight pocket barrage splitting the guard vertically before swinging around the corner.',
    keySkill: 'striking',
  },
  {
    id: 'bx-double-jab-lead-hook-cross',
    label: 'Double Jab → Lead Hook → Rear Cross',
    discipline: 'boxing',
    kind: 'strike',
    steps: ['Jab', 'Jab', 'Lead Hook', 'Rear Cross'],
    strikeAction: 'double-jab-lead-hook-cross',
    backgrounds: BOXING_BGS,
    positions: ['boxing-range', 'long-range'],
    description: 'Four-beat pressure march walking an opponent onto the fence into heavy hands.',
    keySkill: 'striking',
  },

  // 2. Kickboxing & Muay Thai combos
  {
    id: 'kb-jab-cross-low-kick',
    label: 'Jab → Cross → Low Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Jab', 'Cross', 'Low Kick'],
    strikeAction: 'jab-cross-low-kick',
    backgrounds: KB_MT_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Dutch kickboxing staple hiding a chopping thigh kick behind straight punches.',
    keySkill: 'striking',
  },
  {
    id: 'kb-cross-lead-hook-rear-roundhouse',
    label: 'Cross → Lead Hook → Rear Roundhouse',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Cross', 'Lead Hook', 'Rear Roundhouse'],
    strikeAction: 'cross-lead-hook-rear-kick',
    backgrounds: KB_MT_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Weight-transferring power combo ending with a heavy rear roundhouse kick.',
    keySkill: 'striking',
  },
  {
    id: 'kb-jab-body-kick',
    label: 'Jab → Body Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Jab', 'Body Kick'],
    strikeAction: 'jab-body-kick',
    backgrounds: KB_MT_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Measures range with the lead hand and whips a kick under the elbow into the ribs.',
    keySkill: 'striking',
  },
  {
    id: 'kb-teep-cross-low-kick',
    label: 'Teep → Cross → Low Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Teep', 'Cross', 'Low Kick'],
    strikeAction: 'teep-cross-low-kick',
    backgrounds: KB_MT_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Disrupts posture with the push kick, closes with a cross, and finishes low.',
    keySkill: 'striking',
  },
  {
    id: 'kb-body-hook-head-kick',
    label: 'Body Hook → Head Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Body Hook', 'Head Kick'],
    strikeAction: 'body-hook-head-kick',
    backgrounds: KB_MT_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Drops the elbow to protect the ribs and fires upstairs into the exposed neck.',
    keySkill: 'striking',
  },
  {
    id: 'kb-low-kick-cross-lead-hook',
    label: 'Low Kick → Cross → Lead Hook',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Low Kick', 'Cross', 'Lead Hook'],
    strikeAction: 'leg-kick-cross',
    backgrounds: KB_MT_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Freezes the lead leg first and follows immediately upstairs with two hard hands.',
    keySkill: 'striking',
  },
  {
    id: 'kb-jab-rear-knee',
    label: 'Jab → Rear Knee',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Jab', 'Rear Knee'],
    strikeAction: 'jab-rear-knee',
    backgrounds: KB_MT_BGS,
    positions: ['boxing-range', 'pocket', 'open-clinch'],
    description: 'Stiffens the chin with a blinding jab before driving a knee straight into the midsection.',
    keySkill: 'striking',
  },
  {
    id: 'kb-cross-lead-hook-body-kick',
    label: 'Cross → Lead Hook → Body Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Cross', 'Lead Hook', 'Body Kick'],
    strikeAction: 'cross-lead-hook-body-kick',
    backgrounds: KB_MT_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Classic high-to-mid combination whipping the ribs after loading the lead hook.',
    keySkill: 'striking',
  },
  {
    id: 'kb-teep-rear-roundhouse',
    label: 'Teep → Rear Roundhouse',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Teep', 'Rear Roundhouse'],
    strikeAction: 'teep-rear-roundhouse',
    backgrounds: KB_MT_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Double-kick cadence shifting from a straight teep into a heavy turning roundhouse.',
    keySkill: 'striking',
  },
  {
    id: 'kb-lead-hook-uppercut-low-kick',
    label: 'Lead Hook → Rear Uppercut → Low Kick',
    discipline: 'kickboxing-muay-thai',
    kind: 'strike',
    steps: ['Lead Hook', 'Rear Uppercut', 'Low Kick'],
    strikeAction: 'lead-hook-uppercut-low-kick',
    backgrounds: KB_MT_BGS,
    positions: ['boxing-range', 'pocket', 'kick-range'],
    description: 'Inside-out sequence turning the head, splitting the guard, and cutting the trailing leg.',
    keySkill: 'striking',
  },

  // 3. Jeet Kune Do combos
  {
    id: 'jkd-straight-lead-cross-side-kick',
    label: 'Straight Lead → Rear Cross → Side Kick',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Straight Lead', 'Rear Cross', 'Side Kick'],
    strikeAction: 'straight-lead-cross-side-kick',
    backgrounds: JKD_BGS,
    positions: ['long-range', 'kick-range', 'boxing-range'],
    description: 'Fast centerline burst ending with a pushing side kick to reclaim distance.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-stop-kick-intercepting-cross',
    label: 'Stop Kick → Intercepting Cross',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Jeet Tek (Stop Kick)', 'Intercepting Cross'],
    strikeAction: 'stop-kick-intercepting-cross',
    backgrounds: JKD_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Checks forward momentum immediately with Jeet Tek before firing an intercepting cross.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-hand-trap-lead-hook',
    label: 'Hand Trap → Straight Lead → Lead Hook',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Hand Trap', 'Straight Lead', 'Lead Hook'],
    strikeAction: 'hand-trap-lead-hook',
    backgrounds: JKD_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Clears the opponent\'s lead lane with a trapping slap straight into rapid punches.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-backfist-lead-low-kick',
    label: 'Backfist → Straight Lead → Low Kick',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Backfist', 'Straight Lead', 'Low Kick'],
    strikeAction: 'backfist-lead-low-kick',
    backgrounds: JKD_BGS,
    positions: ['boxing-range', 'kick-range'],
    description: 'Flicks a quick high backfist to raise the hands before snapping low.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-side-step-counter-hook-cross',
    label: 'Side Step → Counter Hook → Rear Cross',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Side Step', 'Counter Hook', 'Rear Cross'],
    strikeAction: 'side-step-counter-hook-cross',
    backgrounds: JKD_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Evades straight pressure offline and punishes immediately with two crisp counters.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-straight-lead-leading-side-kick',
    label: 'Straight Lead → Leading Side Kick',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Straight Lead', 'Leading Side Kick'],
    strikeAction: 'straight-lead-leading-side-kick',
    backgrounds: JKD_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Draws the eyes high with the lead hand before firing an explosive Leading Side Kick.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-jeet-tek-lead-cross',
    label: 'Jeet Tek → Straight Lead → Rear Cross',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Jeet Tek', 'Straight Lead', 'Rear Cross'],
    strikeAction: 'jeet-tek-lead-cross',
    backgrounds: JKD_BGS,
    positions: ['long-range', 'kick-range', 'boxing-range'],
    description: 'Halts the entry with Jeet Tek and explodes straight down the pipe behind it.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-leading-side-kick-cross',
    label: 'Leading Side Kick → Rear Cross',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Leading Side Kick', 'Rear Cross'],
    strikeAction: 'leading-side-kick-cross',
    backgrounds: JKD_BGS,
    positions: ['long-range', 'kick-range'],
    description: 'Blasts the body with Bruce Lee\'s Leading Side Kick and steps through with a cross.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-stop-kick-side-step-hook',
    label: 'Stop Kick → Side Step → Counter Hook',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Jeet Tek (Stop Kick)', 'Side Step', 'Counter Hook'],
    strikeAction: 'stop-kick-side-step-hook',
    backgrounds: JKD_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Stops the lunge, slips out on an angle, and clips the jaw coming forward.',
    keySkill: 'striking',
  },
  {
    id: 'jkd-straight-lead-hook-leading-side-kick',
    label: 'Straight Lead → Lead Hook → Leading Side Kick',
    discipline: 'jkd',
    kind: 'strike',
    steps: ['Straight Lead', 'Lead Hook', 'Leading Side Kick'],
    strikeAction: 'straight-lead-hook-leading-side-kick',
    backgrounds: JKD_BGS,
    positions: ['boxing-range', 'kick-range'],
    description: 'Rapid double lead-hand attack finished with a punishing Leading Side Kick exit.',
    keySkill: 'striking',
  },

  // 4. MMA combos (strike -> takedown / clinch / feint chains)
  {
    id: 'mma-jab-cross-double-leg',
    label: 'Jab → Cross → Double Leg Takedown',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Jab', 'Cross', 'Double Leg Takedown'],
    strikeAction: 'jab-cross',
    backgrounds: MMA_BGS,
    positions: ['boxing-range', 'long-range'],
    description: 'Forces hands high with the one-two before blasting underneath into a double leg.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-low-kick-cross-clinch',
    label: 'Low Kick → Cross → Clinch Entry',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Low Kick', 'Cross', 'Clinch Entry'],
    strikeAction: 'leg-kick-cross',
    backgrounds: MMA_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Chops the base, steps in on the cross, and locks up upper-body control.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-body-head-hook-takedown',
    label: 'Body Punch → Head Hook → Takedown',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Body Punch', 'Head Hook', 'Takedown'],
    strikeAction: 'body-hook-head-hook',
    backgrounds: MMA_BGS,
    positions: ['boxing-range', 'pocket'],
    description: 'Changes levels with heavy hooks before dropping straight to the hips.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-sprawl-fhl-counter',
    label: 'Sprawl → Front Headlock → Counter Strike',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Sprawl', 'Front Headlock', 'Counter Strike'],
    strikeAction: 'uppercut',
    backgrounds: MMA_BGS,
    positions: ['front-headlock-top', 'boxing-range'],
    description: 'Punishes failed shots by snapping into a front headlock and ripping counter shots.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-jab-level-change-single',
    label: 'Jab → Level Change → Single Leg Takedown',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Jab', 'Level Change', 'Single Leg Takedown'],
    strikeAction: 'jab',
    backgrounds: MMA_BGS,
    positions: ['long-range', 'boxing-range'],
    description: 'Masks a smooth level change behind the lead jab straight into the lead leg.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-cross-lead-hook-body-lock',
    label: 'Cross → Lead Hook → Body Lock Takedown',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Cross', 'Lead Hook', 'Body Lock Takedown'],
    strikeAction: 'hook-cross',
    backgrounds: MMA_BGS,
    positions: ['boxing-range', 'open-clinch', 'fence-clinch'],
    description: 'Crashes through punch range straight into locked hands and a trip.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-leg-kick-jab-double-leg',
    label: 'Leg Kick → Jab → Double Leg Attempt',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Leg Kick', 'Jab', 'Double Leg Attempt'],
    strikeAction: 'jab-low-kick',
    backgrounds: MMA_BGS,
    positions: ['kick-range', 'boxing-range'],
    description: 'Disrupts footwork low, blinds upstairs with a jab, and drives through the hips.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-clinch-knee-takedown',
    label: 'Clinch Knee → Takedown Attempt',
    discipline: 'mma',
    kind: 'mma-chain',
    steps: ['Clinch Knee', 'Takedown Attempt'],
    strikeAction: 'knee',
    backgrounds: MMA_BGS,
    positions: ['open-clinch', 'fence-clinch'],
    description: 'Drives a heavy knee inside the clinch and uses the recoil to complete the takedown.',
    keySkill: 'wrestling',
  },
  {
    id: 'mma-jab-cross-feint-hook',
    label: 'Jab → Cross → Takedown Feint → Hook',
    discipline: 'mma',
    kind: 'strike',
    steps: ['Jab', 'Cross', 'Takedown Feint', 'Hook'],
    strikeAction: 'feint-overhand',
    backgrounds: MMA_BGS,
    positions: ['boxing-range', 'long-range'],
    description: 'Drops the opponent\'s guard with a convincing level-change fake before swinging over the top.',
    keySkill: 'striking',
  },

  // 5. Grappling & BJJ chains
  {
    id: 'bjj-single-leg-top-pass',
    label: 'Single Leg → Top Control → Pass Guard',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Single Leg', 'Top Control', 'Pass Guard'],
    backgrounds: GRAPPLING_BGS,
    positions: ['boxing-range', 'top-guard'],
    description: 'Drives straight from a completed single leg into disciplined guard-passing pressure.',
    keySkill: 'grappling',
  },
  {
    id: 'bjj-double-leg-half-side',
    label: 'Double Leg → Half Guard → Side Control',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Double Leg', 'Half Guard', 'Side Control'],
    backgrounds: GRAPPLING_BGS,
    positions: ['boxing-range', 'top-half-guard'],
    description: 'Classic MMA top-game ladder clearing the knee shield into heavy side control.',
    keySkill: 'grappling',
  },
  {
    id: 'bjj-takedown-back-rnc',
    label: 'Takedown → Back Take → Rear Naked Choke',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Takedown', 'Back Take', 'Rear Naked Choke'],
    backgrounds: GRAPPLING_BGS,
    positions: ['boxing-range', 'top-side-control', 'back-control'],
    description: 'Punishes scrambles off the mat to climb onto the back and hunt the neck.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-guard-pull-triangle-armbar',
    label: 'Guard Pull → Triangle Attempt → Armbar Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Guard Pull', 'Triangle Attempt', 'Armbar Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['boxing-range', 'bottom-guard'],
    description: 'Offensive guard sequence chaining a high triangle threat directly into an armbar.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-fhl-guillotine',
    label: 'Front Headlock → Guillotine Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Front Headlock', 'Guillotine Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['front-headlock-top'],
    description: 'Snaps the chin tight in a front headlock and locks up the high-elbow choke.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-half-sweep-mount-armbar',
    label: 'Half Guard Sweep → Mount → Armbar Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Half Guard Sweep', 'Mount', 'Armbar Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['bottom-half-guard', 'top-mount'],
    description: 'Reverses position from bottom half, climbs to mount, and isolates the arm.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-side-north-south-sub',
    label: 'Side Control → North-South Transition → Submission Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Side Control', 'North-South Transition', 'Submission Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['top-side-control'],
    description: 'Rotates over the shoulders to kill defensive frames before attacking a choke.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-back-seatbelt-rnc',
    label: 'Back Take → Seatbelt Control → Rear Naked Choke Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Back Take', 'Seatbelt Control', 'Rear Naked Choke Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['back-control'],
    description: 'Locks in chest-to-back seatbelt control to hand-fight patiently for the choke.',
    keySkill: 'submissions',
  },
  {
    id: 'bjj-tdd-fhl-guillotine',
    label: 'Takedown Defense → Front Headlock → Guillotine Attempt',
    discipline: 'grappling-bjj',
    kind: 'grappling-chain',
    steps: ['Takedown Defense', 'Front Headlock', 'Guillotine Attempt'],
    backgrounds: GRAPPLING_BGS,
    positions: ['front-headlock-top', 'boxing-range'],
    description: 'Stuffs an incoming shot into front headlock and immediately drops onto the neck.',
    keySkill: 'submissions',
  },
];

export const COMBO_BY_ID: Record<string, ComboDefinition> = Object.fromEntries(
  COMBO_CATALOG.map((c) => [c.id, c])
);

export function availableCombosForBackground(backgroundId: FightingBackgroundId | null | undefined): ComboDefinition[] {
  const bg = backgroundId ?? 'mma';
  return COMBO_CATALOG.filter((c) => c.backgrounds.includes(bg));
}

export function sanitizeFavoriteCombos(
  ids: string[] | null | undefined,
  backgroundId?: FightingBackgroundId | null
): string[] {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const allowed = backgroundId ? new Set(availableCombosForBackground(backgroundId).map((c) => c.id)) : null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!COMBO_BY_ID[id] || seen.has(id)) continue;
    if (allowed && !allowed.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_FAVORITE_COMBOS) break;
  }
  return out;
}
