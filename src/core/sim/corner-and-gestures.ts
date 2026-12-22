import { clamp, type Rng } from '../rng';
import type { Fighter } from '../types/fighter';
import type { SideState } from './state';

/**
 * Between-round corner tactical instructions and personality-driven in-fight gestures.
 *
 * Every gesture and corner instruction produces real simulation state changes or events.
 * Commentary only ever describes instructions or gestures that actually occurred.
 */

export type CornerInstructionKey =
  | 'push-pressure'
  | 'keep-distance'
  | 'seek-takedowns'
  | 'avoid-strengths'
  | 'attack-body'
  | 'exploit-weakness'
  | 'conserve-energy'
  | 'change-tempo'
  | 'counter-more';

export const CORNER_INSTRUCTION_META: Record<
  CornerInstructionKey,
  { label: string; cue: string; description: string }
> = {
  'push-pressure': {
    label: 'Push pressure',
    cue: 'Walk forward and crowd their space',
    description: 'Raises forward pressure, pace, and cage cutting at higher stamina cost.',
  },
  'keep-distance': {
    label: 'Keep distance',
    cue: 'Stick to range and stay off the fence',
    description: 'Increases distance discipline and lateral resets while reducing pocket exchanges.',
  },
  'seek-takedowns': {
    label: 'Seek takedowns',
    cue: 'Mix level changes and put them on their back',
    description: 'Directs more wrestling entries, clinch shots, and top-control pursuit.',
  },
  'avoid-strengths': {
    label: 'Avoid opponent strengths',
    cue: 'Stay out of their best phase',
    description: 'Steers exchanges away from the opponent\'s highest-rated domain.',
  },
  'attack-body': {
    label: 'Attack the body',
    cue: 'Invest in body shots to drain their gas tank',
    description: 'Shifts target selection toward body punches, kicks, and knees.',
  },
  'exploit-weakness': {
    label: 'Exploit weakness',
    cue: 'Target their weakest layer repeatedly',
    description: 'Pushes volume into the opponent\'s lowest-rated phase (striking, wrestling, or mat).',
  },
  'conserve-energy': {
    label: 'Conserve energy',
    cue: 'Breathe, pick your spots, and manage output',
    description: 'Lowers output and wild swings to recover stamina and sharpen late defense.',
  },
  'change-tempo': {
    label: 'Change tempo',
    cue: 'Break the rhythm and switch gears',
    description: 'Alternates pacing to disrupt opponent timing and counters.',
  },
  'counter-more': {
    label: 'Counter more',
    cue: 'Draw the lead and punish the miss',
    description: 'Prioritizes patient reads, slips, and intercepting counters.',
  },
};

export const CORNER_INSTRUCTION_KEYS = Object.keys(CORNER_INSTRUCTION_META) as CornerInstructionKey[];

export interface AppliedCornerOutcome {
  instruction: CornerInstructionKey;
  /** 0.2 (poorly heard/ignored) to 1.15 (crisp elite execution). */
  effectiveness: number;
  tag: string;
  commentary: string;
}

/**
 * Applies a between-round corner instruction to `side.plan`.
 * Coach quality determines tactical sharpness, Fight IQ drives execution, and coach-fighter
 * relationship affects cooperation.
 */
export function applyCornerInstruction(
  side: SideState,
  opp: SideState,
  instruction: CornerInstructionKey,
  coachQuality = 65,
  coachRelationship = 65
): AppliedCornerOutcome {
  const iq = side.sub?.fightIq ?? (side.base.striking + side.base.grappling + side.base.wrestling) / 3;
  const coachTerm = clamp(0.45 + (coachQuality / 100) * 0.7, 0.4, 1.15);
  const iqTerm = clamp(0.45 + (iq / 100) * 0.65, 0.4, 1.1);
  const relTerm = clamp(0.55 + (coachRelationship / 100) * 0.55, 0.5, 1.1);
  const eff = clamp(coachTerm * iqTerm * relTerm, 0.22, 1.15);

  const p = side.plan;
  switch (instruction) {
    case 'push-pressure':
      p.pressure = clamp(p.pressure + 0.16 * eff, 0.05, 1);
      p.pace = clamp(p.pace + 0.12 * eff, 0.05, 1);
      p.distance = clamp(p.distance - 0.12 * eff, 0.05, 1);
      break;
    case 'keep-distance':
      p.distance = clamp(p.distance + 0.18 * eff, 0.05, 1);
      p.pressure = clamp(p.pressure - 0.14 * eff, 0.05, 1);
      p.caution = clamp(p.caution + 0.08 * eff, 0.05, 1);
      break;
    case 'seek-takedowns':
      p.takedown = clamp(p.takedown + 0.2 * eff, 0.05, 1);
      p.ground = clamp(p.ground + 0.12 * eff, 0.05, 1);
      p.distance = clamp(p.distance - 0.08 * eff, 0.05, 1);
      break;
    case 'avoid-strengths':
      p.avoidStrength = true;
      p.caution = clamp(p.caution + 0.1 * eff, 0.05, 1);
      if (opp.base.striking >= opp.base.wrestling + 6 && opp.base.striking >= opp.base.grappling + 6) {
        p.takedown = clamp(p.takedown + 0.14 * eff, 0.05, 1);
        p.clinch = clamp(p.clinch + 0.1 * eff, 0.05, 1);
      } else if (opp.base.wrestling >= opp.base.striking + 6 || opp.base.submissions >= opp.base.striking + 6) {
        p.distance = clamp(p.distance + 0.16 * eff, 0.05, 1);
        p.takedown = clamp(p.takedown - 0.1 * eff, 0.05, 1);
      }
      break;
    case 'attack-body':
      p.bodyAttack = clamp(p.bodyAttack + 0.24 * eff, 0.05, 1);
      break;
    case 'exploit-weakness': {
      const oppMin = Math.min(opp.base.striking, opp.base.wrestling, opp.base.grappling, opp.base.cardio);
      if (oppMin === opp.base.cardio) {
        p.pace = clamp(p.pace + 0.14 * eff, 0.05, 1);
        p.bodyAttack = clamp(p.bodyAttack + 0.12 * eff, 0.05, 1);
      } else if (oppMin === opp.base.wrestling || oppMin === opp.base.grappling) {
        p.takedown = clamp(p.takedown + 0.18 * eff, 0.05, 1);
        p.ground = clamp(p.ground + 0.12 * eff, 0.05, 1);
      } else {
        p.pressure = clamp(p.pressure + 0.14 * eff, 0.05, 1);
        p.finishSeeking = clamp(p.finishSeeking + 0.1 * eff, 0.05, 1);
      }
      break;
    }
    case 'conserve-energy':
      p.pace = clamp(p.pace - 0.18 * eff, 0.05, 1);
      p.caution = clamp(p.caution + 0.14 * eff, 0.05, 1);
      p.finishSeeking = clamp(p.finishSeeking - 0.1 * eff, 0.05, 1);
      break;
    case 'change-tempo':
      p.pace = clamp(p.pace + (p.pace > 0.55 ? -0.14 : 0.15) * eff, 0.05, 1);
      p.counter = clamp(p.counter + 0.08 * eff, 0.05, 1);
      break;
    case 'counter-more':
      p.counter = clamp(p.counter + 0.2 * eff, 0.05, 1);
      p.pressure = clamp(p.pressure - 0.08 * eff, 0.05, 1);
      p.caution = clamp(p.caution + 0.06 * eff, 0.05, 1);
      break;
  }

  side.cornerCue = instruction;
  const meta = CORNER_INSTRUCTION_META[instruction];
  const tone =
    eff >= 0.85
      ? `${side.fighter.lastName}'s corner calls to ${meta.cue.toLowerCase()}, and the adjustment shows immediately.`
      : eff >= 0.55
        ? `${side.fighter.lastName}'s corner pushes the instruction to ${meta.cue.toLowerCase()}.`
        : `${side.fighter.lastName}'s corner urges to ${meta.cue.toLowerCase()}, though execution comes in unevenly.`;

  return {
    instruction,
    effectiveness: eff,
    tag: `corner:${instruction}`,
    commentary: tone,
  };
}

// ---------------------------------------------------------------------------
// In-fight gestures & sportsmanship / disrespect moments
// ---------------------------------------------------------------------------

export type FightGestureKind =
  | 'pre-fight-handshake'
  | 'glove-touch'
  | 'pre-fight-hug'
  | 'taunt'
  | 'middle-finger'
  | 'disrespectful-gesture'
  | 'arrogant-celebration'
  | 'post-fight-handshake'
  | 'post-fight-hug';

export interface FightGestureRecord {
  kind: FightGestureKind;
  phase: 'pre-fight' | 'in-fight' | 'post-fight';
  actorId: string;
  targetId: string;
  round: number;
  tag: string;
  text: string;
  relationshipDelta: number;
  rivalryDelta: number;
}

function traitsOf(f: Fighter): Set<string> {
  return new Set(f.personality?.traits ?? []);
}

function isHostile(f: Fighter): boolean {
  const t = traitsOf(f);
  return t.has('arrogant') || t.has('hot-tempered') || t.has('trash-talker') || t.has('showman') || (f.personality?.ego ?? 50) >= 74;
}

function isRespectful(f: Fighter): boolean {
  const t = traitsOf(f);
  return t.has('humble') || t.has('respectful') || t.has('calm') || t.has('disciplined') || (f.personality?.ego ?? 50) <= 40;
}

/**
 * Emits a realistic gesture for a specific phase when personality, relationship, prior fights,
 * or rivalry justify it. Returns null most of the time so gestures stay special rather than spammy.
 */
export function maybeEmitGesture(
  actor: Fighter,
  target: Fighter,
  phase: 'pre-fight' | 'in-fight' | 'post-fight',
  round: number,
  rng: Rng,
  ctx: {
    rivalryHeat?: number;
    relationshipScore?: number;
    priorFights?: number;
    wasFinish?: boolean;
    actorWon?: boolean;
    wasCloseWar?: boolean;
  } = {}
): FightGestureRecord | null {
  const heat = ctx.rivalryHeat ?? 0;
  const rel = ctx.relationshipScore ?? 0; // -100 to +100
  const prior = ctx.priorFights ?? 0;
  const hostile = isHostile(actor);
  const respectful = isRespectful(actor);
  const badBlood = heat >= 45 || rel <= -30;
  const warmBond = rel >= 25 || (prior >= 1 && heat < 25 && respectful);

  if (phase === 'pre-fight') {
    if (badBlood) {
      // Bad blood occasionally skips the glove touch completely or draws a heated glare/gesture.
      if (hostile && rng.chance(0.28)) {
        return {
          kind: 'disrespectful-gesture',
          phase,
          actorId: actor.id,
          targetId: target.id,
          round: 1,
          tag: 'gesture:disrespectful-gesture',
          text: `${actor.name} refuses the glove touch and gestures coldly toward ${target.lastName} as the referee steps back.`,
          relationshipDelta: -6,
          rivalryDelta: 5,
        };
      }
      return null;
    }
    if (warmBond && rng.chance(0.35)) {
      return {
        kind: 'pre-fight-hug',
        phase,
        actorId: actor.id,
        targetId: target.id,
        round: 1,
        tag: 'gesture:pre-fight-hug',
        text: `${actor.name} and ${target.name} share a brief respectful embrace at the center before touching gloves.`,
        relationshipDelta: 4,
        rivalryDelta: -2,
      };
    }
    if (respectful && rng.chance(0.38)) {
      return {
        kind: 'glove-touch',
        phase,
        actorId: actor.id,
        targetId: target.id,
        round: 1,
        tag: 'gesture:glove-touch',
        text: `${actor.lastName} meets ${target.lastName} at the center for a clean glove touch before the opening exchange.`,
        relationshipDelta: 2,
        rivalryDelta: 0,
      };
    }
    if (rng.chance(0.18)) {
      return {
        kind: 'pre-fight-handshake',
        phase,
        actorId: actor.id,
        targetId: target.id,
        round: 1,
        tag: 'gesture:pre-fight-handshake',
        text: `${actor.lastName} and ${target.lastName} trade a quick handshake during referee instructions.`,
        relationshipDelta: 2,
        rivalryDelta: 0,
      };
    }
    return null;
  }

  if (phase === 'in-fight') {
    if (!hostile && !badBlood) return null;
    const chance = (hostile ? 0.16 : 0.04) + (badBlood ? 0.12 : 0);
    if (!rng.chance(chance)) return null;
    if (badBlood && (actor.personality?.temper ?? 50) >= 65 && rng.chance(0.34)) {
      return {
        kind: 'middle-finger',
        phase,
        actorId: actor.id,
        targetId: target.id,
        round,
        tag: 'gesture:middle-finger',
        text: `Frustration spills over as ${actor.lastName} flips the middle finger at ${target.lastName} in the middle of the exchange.`,
        relationshipDelta: -10,
        rivalryDelta: 9,
      };
    }
    return {
      kind: 'taunt',
      phase,
      actorId: actor.id,
      targetId: target.id,
      round,
      tag: 'gesture:taunt',
      text: `${actor.lastName} drops the hands and taunts ${target.lastName}, waving them forward to trade.`,
      relationshipDelta: -4,
      rivalryDelta: 4,
    };
  }

  // post-fight
  if (ctx.actorWon && hostile && (badBlood || ctx.wasFinish) && rng.chance(badBlood ? 0.42 : 0.24)) {
    return {
      kind: 'arrogant-celebration',
      phase,
      actorId: actor.id,
      targetId: target.id,
      round,
      tag: 'gesture:arrogant-celebration',
      text: `${actor.name} stands tall after the horn and lets loose an arrogant celebration toward ${target.lastName}'s corner.`,
      relationshipDelta: -8,
      rivalryDelta: 7,
    };
  }
  if ((ctx.wasCloseWar || warmBond || (respectful && !badBlood)) && rng.chance(ctx.wasCloseWar ? 0.55 : 0.34)) {
    const hug = ctx.wasCloseWar || warmBond;
    return {
      kind: hug ? 'post-fight-hug' : 'post-fight-handshake',
      phase,
      actorId: actor.id,
      targetId: target.id,
      round,
      tag: hug ? 'gesture:post-fight-hug' : 'gesture:post-fight-handshake',
      text: hug
        ? `${actor.name} and ${target.name} embrace after the final bell, showing mutual respect after sharing the cage.`
        : `${actor.lastName} walks across the cage to shake ${target.lastName}'s hand once the result is settled.`,
      relationshipDelta: hug ? 8 : 5,
      rivalryDelta: badBlood ? -4 : -2,
    };
  }
  return null;
}
