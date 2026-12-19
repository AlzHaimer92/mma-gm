import type { Fighter, RatingKey, Ratings, Tendencies } from '../types/fighter';
import { ovrRaw } from '../types/fighter';
import { clamp } from '../rng';

export type FightingStyleProfileKey =
  | 'pressure-knockout'
  | 'technical-counter'
  | 'elite-wrestler'
  | 'bjj-finisher'
  | 'cardio-pressure'
  | 'well-rounded'
  | 'muay-thai'
  | 'kickboxer'
  | 'boxer';

export interface FightingStyleMeta {
  key: FightingStyleProfileKey;
  label: string;
  shortLabel: string;
  summary: string;
  /** Behavioral nudges read by the fight AI alongside fighter tendencies. */
  aiBias: {
    pressure: number;
    counter: number;
    distance: number;
    kicking: number;
    clinch: number;
    takedown: number;
    submission: number;
    pace: number;
    finishSeeking: number;
    bodyAttack: number;
    legKick: number;
  };
}

export const FIGHTING_STYLE_PROFILES: Record<FightingStyleProfileKey, FightingStyleMeta> = {
  'pressure-knockout': {
    key: 'pressure-knockout',
    label: 'Aggressive KO Striker',
    shortLabel: 'KO Striker',
    summary: 'Walks opponents down, cuts off the cage, and hunts decisive power shots.',
    aiBias: {
      pressure: 0.16,
      counter: -0.06,
      distance: -0.14,
      kicking: 0,
      clinch: 0.04,
      takedown: -0.08,
      submission: -0.08,
      pace: 0.06,
      finishSeeking: 0.18,
      bodyAttack: 0.04,
      legKick: -0.02,
    },
  },
  'technical-counter': {
    key: 'technical-counter',
    label: 'Technical Counter Striker',
    shortLabel: 'Counter Striker',
    summary: 'Controls space, reads entries, and punishes committed attacks with sharp counters.',
    aiBias: {
      pressure: -0.12,
      counter: 0.2,
      distance: 0.14,
      kicking: 0.06,
      clinch: -0.06,
      takedown: -0.04,
      submission: -0.04,
      pace: -0.06,
      finishSeeking: 0.02,
      bodyAttack: 0.04,
      legKick: 0.06,
    },
  },
  'elite-wrestler': {
    key: 'elite-wrestler',
    label: 'Elite Wrestler',
    shortLabel: 'Wrestler',
    summary: 'Chains level changes, fence wrestling, and top pressure to dictate where the fight happens.',
    aiBias: {
      pressure: 0.1,
      counter: -0.04,
      distance: -0.1,
      kicking: -0.08,
      clinch: 0.12,
      takedown: 0.2,
      submission: -0.02,
      pace: 0.06,
      finishSeeking: 0.0,
      bodyAttack: 0.02,
      legKick: -0.04,
    },
  },
  'bjj-finisher': {
    key: 'bjj-finisher',
    label: 'Active BJJ Finisher',
    shortLabel: 'BJJ Finisher',
    summary: 'Hunts dominant positions, guard traps, and submissions from top or bottom.',
    aiBias: {
      pressure: 0.02,
      counter: 0.04,
      distance: -0.04,
      kicking: -0.04,
      clinch: 0.04,
      takedown: 0.08,
      submission: 0.24,
      pace: 0.0,
      finishSeeking: 0.14,
      bodyAttack: -0.02,
      legKick: -0.02,
    },
  },
  'cardio-pressure': {
    key: 'cardio-pressure',
    label: 'Cardio Pressure Fighter',
    shortLabel: 'Cardio Pressure',
    summary: 'Maintains a relentless output to drown opponents across later rounds.',
    aiBias: {
      pressure: 0.14,
      counter: -0.02,
      distance: -0.06,
      kicking: 0.02,
      clinch: 0.06,
      takedown: 0.04,
      submission: 0.02,
      pace: 0.2,
      finishSeeking: -0.04,
      bodyAttack: 0.1,
      legKick: 0.04,
    },
  },
  'well-rounded': {
    key: 'well-rounded',
    label: 'Well-Rounded MMA Fighter',
    shortLabel: 'Well-Rounded',
    summary: 'Adapts between striking, wrestling, and grappling depending on the opponent.',
    aiBias: {
      pressure: 0.02,
      counter: 0.04,
      distance: 0.02,
      kicking: 0.02,
      clinch: 0.02,
      takedown: 0.02,
      submission: 0.02,
      pace: 0.02,
      finishSeeking: 0.02,
      bodyAttack: 0.02,
      legKick: 0.02,
    },
  },
  'muay-thai': {
    key: 'muay-thai',
    label: 'Muay Thai Specialist',
    shortLabel: 'Muay Thai',
    summary: 'Combines heavy kicks, clinch knees, and sharp elbows with steady forward march.',
    aiBias: {
      pressure: 0.08,
      counter: 0.02,
      distance: 0.04,
      kicking: 0.16,
      clinch: 0.16,
      takedown: -0.06,
      submission: -0.06,
      pace: 0.02,
      finishSeeking: 0.06,
      bodyAttack: 0.1,
      legKick: 0.14,
    },
  },
  kickboxer: {
    key: 'kickboxer',
    label: 'Kickboxer',
    shortLabel: 'Kickboxer',
    summary: 'Works at kicking range with varied low, body, and head kicks chained to straight punches.',
    aiBias: {
      pressure: 0.02,
      counter: 0.08,
      distance: 0.14,
      kicking: 0.2,
      clinch: -0.08,
      takedown: -0.1,
      submission: -0.08,
      pace: 0.04,
      finishSeeking: 0.06,
      bodyAttack: 0.08,
      legKick: 0.16,
    },
  },
  boxer: {
    key: 'boxer',
    label: 'Boxer',
    shortLabel: 'Boxer',
    summary: 'Relies on crisp hands, head movement, body punching, and pocket combinations.',
    aiBias: {
      pressure: 0.08,
      counter: 0.08,
      distance: -0.08,
      kicking: -0.16,
      clinch: -0.02,
      takedown: -0.1,
      submission: -0.1,
      pace: 0.08,
      finishSeeking: 0.1,
      bodyAttack: 0.12,
      legKick: -0.1,
    },
  },
};

export interface FighterProfile {
  primary: FightingStyleMeta;
  secondary: FightingStyleMeta | null;
  tags: string[];
  summary: string;
}

export type ExploitTag =
  | 'target-legs'
  | 'press-pocket'
  | 'use-range'
  | 'shoot-takedowns'
  | 'push-pace'
  | 'keep-standing'
  | 'hunt-submissions'
  | 'work-clinch'
  | 'counter-entries'
  | 'attack-body';

export interface FighterTrait {
  key: string;
  label: string;
  detail: string;
  severity: 'major' | 'moderate';
  exploitTag?: ExploitTag;
  exploitHint?: string;
}

export interface StrengthsWeaknessesReport {
  strengths: FighterTrait[];
  weaknesses: FighterTrait[];
  exploitHints: string[];
}

function styleScores(r: Ratings, t: Tendencies, officialStyle?: string | null): Record<FightingStyleProfileKey, number> {
  const mean = ovrRaw(r);
  const strDiff = r.striking - mean;
  const grpDiff = r.grappling - mean;
  const wrsDiff = r.wrestling - mean;
  const subDiff = r.submissions - mean;
  const carDiff = r.cardio - mean;
  const durDiff = r.durability - mean;
  const spread =
    Math.max(r.striking, r.grappling, r.wrestling, r.submissions, r.cardio, r.durability) -
    Math.min(r.striking, r.grappling, r.wrestling, r.submissions, r.cardio, r.durability);

  const scores: Record<FightingStyleProfileKey, number> = {
    'pressure-knockout': strDiff * 1.4 + durDiff * 0.6 + (t.pressure * 14 + t.finishSeeking * 16 + t.pocket * 8 - t.counter * 6),
    'technical-counter': strDiff * 1.3 + (t.counter * 20 + t.range * 14 + t.chinTucking * 6 - t.riskTolerance * 8),
    'elite-wrestler': wrsDiff * 1.8 + grpDiff * 0.7 + (t.takedownEntry * 18 + t.topControl * 12),
    'bjj-finisher': subDiff * 2.0 + grpDiff * 0.9 + (t.submissionHunt * 20 + t.scramble * 6),
    'cardio-pressure': carDiff * 1.8 + (t.pace * 20 + t.pressure * 12 - t.finishSeeking * 4),
    'well-rounded': (spread < 9 ? 14 : spread < 13 ? 7 : 0) + (t.scramble * 4 + t.chinTucking * 4),
    'muay-thai': strDiff * 1.2 + (t.kicking * 14 + t.clinch * 16 + t.pressure * 6),
    kickboxer: strDiff * 1.2 + (t.kicking * 18 + t.range * 12 - t.clinch * 6),
    boxer: strDiff * 1.3 + (t.pocket * 16 + t.pressure * 8 + t.chinTucking * 6 - t.kicking * 14),
  };

  if (officialStyle) {
    const s = officialStyle.toLowerCase();
    if (s.includes('jiu-jitsu') || s.includes('bjj')) scores['bjj-finisher'] += 8;
    if (s.includes('wrestler') || s.includes('sambo')) scores['elite-wrestler'] += 8;
    if (s.includes('muay thai')) scores['muay-thai'] += 9;
    if (s.includes('kickbox')) scores['kickboxer'] += 9;
    if (s.includes('boxer') || s.includes('boxing')) scores['boxer'] += 9;
    if (s.includes('karate') || s.includes('taekwondo')) scores['technical-counter'] += 6;
    if (s.includes('striker')) scores['pressure-knockout'] += 4;
  }

  return scores;
}

/**
 * Derives a fighter's multi-trait style profile from ratings, tendencies, and optional training focus.
 * Pure and safe on old saves (no required new fields).
 */
export function deriveFighterProfile(fighter: Pick<Fighter, 'ratings' | 'tendencies' | 'officialStats' | 'preferredStyle'>): FighterProfile {
  const scores = styleScores(fighter.ratings, fighter.tendencies, fighter.officialStats?.fightingStyle ?? null);
  if (fighter.preferredStyle && fighter.preferredStyle in FIGHTING_STYLE_PROFILES) {
    scores[fighter.preferredStyle as FightingStyleProfileKey] += 9;
  }

  const ranked = (Object.keys(scores) as FightingStyleProfileKey[])
    .map((key) => ({ key, score: scores[key] }))
    .sort((a, b) => b.score - a.score);

  const primary = FIGHTING_STYLE_PROFILES[ranked[0].key];
  const secondaryCandidate = ranked[1];
  const secondary =
    secondaryCandidate && secondaryCandidate.score >= ranked[0].score - 10 && secondaryCandidate.score > 4
      ? FIGHTING_STYLE_PROFILES[secondaryCandidate.key]
      : null;

  const tags = [primary.shortLabel];
  if (secondary) tags.push(secondary.shortLabel);
  if (fighter.tendencies.legKickDefense < 0.38) tags.push('Low kick vulnerable');
  if (fighter.tendencies.kicking > 0.72 && primary.key !== 'kickboxer' && primary.key !== 'muay-thai') tags.push('Active kicker');
  if (fighter.tendencies.submissionHunt > 0.7 && primary.key !== 'bjj-finisher') tags.push('Sub hunter');
  if (fighter.tendencies.counter > 0.72 && primary.key !== 'technical-counter') tags.push('Counter threat');

  return {
    primary,
    secondary,
    tags,
    summary: secondary
      ? `${primary.summary} Secondary layer: ${secondary.shortLabel}.`
      : primary.summary,
  };
}

/**
 * Derives readable strengths, weaknesses, and concrete tactical exploit hints from a fighter's
 * attributes and tendencies. Two fighters with the same Ovr can produce completely different scouting cards.
 */
export function deriveStrengthsWeaknesses(
  fighter: Pick<Fighter, 'ratings' | 'tendencies' | 'record' | 'reachIn' | 'heightIn'>
): StrengthsWeaknessesReport {
  const r = fighter.ratings;
  const t = fighter.tendencies;
  const mean = ovrRaw(r);
  const strengths: FighterTrait[] = [];
  const weaknesses: FighterTrait[] = [];

  const pushS = (key: string, label: string, detail: string, severity: 'major' | 'moderate' = 'moderate') =>
    strengths.push({ key, label, detail, severity });
  const pushW = (
    key: string,
    label: string,
    detail: string,
    exploitTag: ExploitTag,
    exploitHint: string,
    severity: 'major' | 'moderate' = 'moderate'
  ) => weaknesses.push({ key, label, detail, severity, exploitTag, exploitHint });

  // Core rating spreads relative to own mean AND absolute bar.
  const specs: { key: RatingKey; high: string; low: string; exploitTag: ExploitTag; exploitHint: string }[] = [
    {
      key: 'striking',
      high: 'Clean standup offense and striking mechanics',
      low: 'Limited striking accuracy and defensive layers on the feet',
      exploitTag: 'keep-standing',
      exploitHint: 'Keep exchanges at range and out-strike in open space.',
    },
    {
      key: 'wrestling',
      high: 'Strong takedowns, hips, and cage wrestling',
      low: 'Vulnerable to level changes and fence wrestling',
      exploitTag: 'shoot-takedowns',
      exploitHint: 'Chain takedowns and pin against the fence.',
    },
    {
      key: 'grappling',
      high: 'Sharp positional control, sweeps, and mat scrambling',
      low: 'Struggles to defend passes and recover guard once grounded',
      exploitTag: 'shoot-takedowns',
      exploitHint: 'Secure top position and advance past the guard.',
    },
    {
      key: 'submissions',
      high: 'Dangerous submission setups and tight finishing mechanics',
      low: 'Predictable mat escapes and exposure to locks or chokes',
      exploitTag: 'hunt-submissions',
      exploitHint: 'Force scrambles and attack opportunistic submissions.',
    },
    {
      key: 'cardio',
      high: 'High sustainable output across deep rounds',
      low: 'Output and sharpness drop noticeably under sustained pace',
      exploitTag: 'push-pace',
      exploitHint: 'Push a high tempo early and target the body to drain stamina.',
    },
    {
      key: 'durability',
      high: 'Absorbs heavy exchanges without losing composure',
      low: 'Can be hurt by clean power shots and accumulated damage',
      exploitTag: 'press-pocket',
      exploitHint: 'Force clean pocket exchanges and follow up aggressively when hurt.',
    },
  ];

  for (const s of specs) {
    const val = r[s.key];
    const diff = val - mean;
    if (val >= 83 || diff >= 6) {
      pushS(
        `str-${s.key}`,
        `${s.key.charAt(0).toUpperCase() + s.key.slice(1)} edge`,
        s.high,
        val >= 86 || diff >= 10 ? 'major' : 'moderate'
      );
    } else if (val <= 65 || diff <= -6) {
      pushW(
        `wk-${s.key}`,
        `${s.key.charAt(0).toUpperCase() + s.key.slice(1)} gap`,
        s.low,
        s.exploitTag,
        s.exploitHint,
        val <= 60 || diff <= -10 ? 'major' : 'moderate'
      );
    }
  }

  // Tendency-based tactical strengths & openings (distinct even when ratings are identical).
  if (t.legKickDefense <= 0.36) {
    pushW(
      'wk-leg-def',
      'Weak low-kick defense',
      'Keeps weight heavy on the lead leg and absorbs calf or low kicks.',
      'target-legs',
      'Invest in early low kicks and calf kicks to slow movement.',
      t.legKickDefense <= 0.25 ? 'major' : 'moderate'
    );
  }
  if (t.chinTucking <= 0.35) {
    pushW(
      'wk-chin-tuck',
      'Leaves chin exposed in exchanges',
      'Stands upright when exiting the pocket and absorbs clean counters.',
      'counter-entries',
      'Slip the first shot and fire back with sharp counters.',
      'moderate'
    );
  }
  if (t.riskTolerance >= 0.78 && t.counter <= 0.48) {
    pushW(
      'wk-overcommits',
      'Overcommits on entries',
      'Wild commitment opens clean counter windows and takedown timing.',
      'counter-entries',
      'Draw out lunging attacks with feints and counter.',
      'moderate'
    );
  }
  if (t.kicking >= 0.72 && r.wrestling < 72) {
    pushW(
      'wk-kick-td',
      'Vulnerable during high kicks',
      'Throws frequent kicks without elite takedown insurance underneath.',
      'shoot-takedowns',
      'Time kicks for reactive takedowns or press into boxing range.',
      'moderate'
    );
  }
  if (t.pace >= 0.76 && r.cardio < 74) {
    pushW(
      'wk-fades',
      'Over-paces early',
      'Burns energy aggressively in the opening rounds relative to gas tank.',
      'push-pace',
      'Stay composed early, attack the body, and take over late.',
      'moderate'
    );
  }
  if (t.clinch <= 0.3 && r.wrestling < 75) {
    pushW(
      'wk-clinch',
      'Uncomfortable in the clinch',
      'Gives up underhooks and absorbs knees along the fence.',
      'work-clinch',
      'Tie up against the fence, win inside control, and land knees.',
      'moderate'
    );
  }
  if (t.range >= 0.72 && t.pocket <= 0.35) {
    pushW(
      'wk-pocket',
      'Prefers space over pocket exchanges',
      'Less effective when pressured inside boxing distance.',
      'press-pocket',
      'Close distance behind a high guard and work in the pocket.',
      'moderate'
    );
  }
  if (t.pressure >= 0.76 && t.range <= 0.38) {
    pushW(
      'wk-range',
      'Can be picked apart at distance',
      'Marches forward in straight lines and struggles against lateral movement.',
      'use-range',
      'Angle out, stay behind the jab, and punish entries with kicks.',
      'moderate'
    );
  }
  if (t.submissionHunt >= 0.74 && r.submissions >= 75) {
    pushS('str-sub-threat', 'Constant submission threat', 'Threatens chokes and joint locks from scrambles and guard.', 'major');
  }
  if (t.counter >= 0.74 && r.striking >= 75) {
    pushS('str-counter', 'Sharp counter timing', 'Punishes predictable leads and overextended combinations.', 'major');
  }
  if (t.kicking >= 0.75 && r.striking >= 72) {
    pushS('str-kick', 'Versatile kicking game', 'Controls kicking range and stacks damage to legs, body, and head.');
  }
  if (t.legKickDefense >= 0.76) {
    pushS('str-check', 'Disciplined kick checking', 'Checks low kicks reliably and disrupts rhythm strikers.');
  }
  if (t.takedownEntry >= 0.74 && r.wrestling >= 75) {
    pushS('str-td', 'Relentless takedown pressure', 'Changes levels frequently to force draining wrestling exchanges.');
  }
  if (r.cardio >= 80 && t.pace >= 0.65) {
    pushS('str-pace', 'Deep-water pressure', 'Maintains volume and sharpness into championship rounds.');
  }

  const totalBouts = fighter.record.wins + fighter.record.losses + fighter.record.draws;
  if (totalBouts >= 20) {
    pushS('str-exp', 'Seasoned fight IQ', 'Veteran reads adjustments faster between rounds.');
  } else if (totalBouts <= 5) {
    pushW(
      'wk-exp',
      'Limited pro experience',
      'Can be rattled by unfamiliar looks and veteran pacing.',
      'attack-body',
      'Mix feints, body work, and tempo changes to test composure.',
      'moderate'
    );
  }

  // Fallback so every fighter has at least one identifiable strength & opening.
  if (strengths.length === 0) {
    const best = (Object.keys(r) as RatingKey[]).sort((a, b) => r[b] - r[a])[0];
    pushS(`str-${best}`, `Reliable ${best}`, `Most dependable area relative to Ovr.`);
  }
  if (weaknesses.length === 0) {
    const worst = (Object.keys(r) as RatingKey[]).sort((a, b) => r[a] - r[b])[0];
    const spec = specs.find((x) => x.key === worst)!;
    pushW(`wk-${worst}`, `Modest ${worst}`, spec.low, spec.exploitTag, spec.exploitHint, 'moderate');
  }

  // Sort majors first and deduplicate exploit hints.
  const sortFn = (a: FighterTrait, b: FighterTrait) => (a.severity === b.severity ? 0 : a.severity === 'major' ? -1 : 1);
  strengths.sort(sortFn);
  weaknesses.sort(sortFn);

  const exploitHints = Array.from(new Set(weaknesses.map((w) => w.exploitHint).filter((x): x is string => Boolean(x)))).slice(0, 4);

  return {
    strengths: strengths.slice(0, 5),
    weaknesses: weaknesses.slice(0, 5),
    exploitHints,
  };
}

/**
 * Returns a 0..1 tactical reading score representing how sharply a fighter identifies and
 * exploits an opponent's weaknesses. High-level experienced UFC fighters score much higher
 * than green prospects.
 */
export function tacticalReadQuality(fighter: Pick<Fighter, 'ratings' | 'record'>, tacticalFamiliarity = 0.5): number {
  const mean = ovrRaw(fighter.ratings);
  const bouts = fighter.record.wins + fighter.record.losses + fighter.record.draws;
  const skillFactor = clamp((mean - 55) / 40, 0, 1);
  const expFactor = clamp(bouts / 22, 0, 1);
  return clamp(skillFactor * 0.45 + expFactor * 0.35 + tacticalFamiliarity * 0.2, 0.08, 1);
}

/**
 * Computes subtle AI plan adjustments derived from the fighter's style profile and their
 * read on the opponent's weaknesses. Values are small additive deltas so core ratings
 * and fight engine finish rates remain balanced.
 */
export function tacticalProfileDelta(
  actor: Pick<Fighter, 'ratings' | 'tendencies' | 'record' | 'officialStats' | 'preferredStyle'>,
  opp: Pick<Fighter, 'ratings' | 'tendencies' | 'record' | 'reachIn' | 'heightIn'>,
  tacticalFamiliarity: number
): {
  legKick: number;
  bodyAttack: number;
  takedown: number;
  submission: number;
  clinch: number;
  pressure: number;
  distance: number;
  counter: number;
  pace: number;
  kicking: number;
} {
  const profile = deriveFighterProfile(actor);
  const oppReport = deriveStrengthsWeaknesses(opp);
  const read = tacticalReadQuality(actor, tacticalFamiliarity);

  const out = {
    legKick: profile.primary.aiBias.legKick * 0.35,
    bodyAttack: profile.primary.aiBias.bodyAttack * 0.35,
    takedown: profile.primary.aiBias.takedown * 0.25,
    submission: profile.primary.aiBias.submission * 0.25,
    clinch: profile.primary.aiBias.clinch * 0.3,
    pressure: profile.primary.aiBias.pressure * 0.3,
    distance: profile.primary.aiBias.distance * 0.3,
    counter: profile.primary.aiBias.counter * 0.3,
    pace: profile.primary.aiBias.pace * 0.25,
    kicking: profile.primary.aiBias.kicking * 0.3,
  };

  for (const w of oppReport.weaknesses) {
    const k = (w.severity === 'major' ? 0.06 : 0.03) * read;
    switch (w.exploitTag) {
      case 'target-legs':
        out.legKick += k * 1.4;
        break;
      case 'attack-body':
        out.bodyAttack += k * 1.2;
        break;
      case 'shoot-takedowns':
        out.takedown += k * 0.9;
        break;
      case 'hunt-submissions':
        out.submission += k * 0.9;
        break;
      case 'work-clinch':
        out.clinch += k * 1.0;
        break;
      case 'press-pocket':
        out.pressure += k * 1.0;
        out.distance -= k * 0.6;
        break;
      case 'use-range':
        out.distance += k * 1.0;
        out.pressure -= k * 0.6;
        break;
      case 'counter-entries':
        out.counter += k * 1.0;
        break;
      case 'push-pace':
        out.pace += k * 0.9;
        out.bodyAttack += k * 0.5;
        break;
      case 'keep-standing':
        out.takedown -= k * 0.8;
        out.distance += k * 0.4;
        break;
      default:
        break;
    }
  }

  return out;
}
