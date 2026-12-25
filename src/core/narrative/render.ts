import { Rng } from '../rng';
import { formatClock } from '../types/common';
import type { FightEvent, FightResult, RoundResult, RoundStatLine } from '../types/fight';
import { SUBMISSION_LABEL } from '../sim/resolve';
import {
  BLOCK_VERB,
  BODY_SHOT_FOLLOW,
  CHAIN_WRESTLING_PHRASE,
  CLEAN_ADVERB,
  CONTROL_PHRASE,
  CORNER_ADVICE,
  COUNTER_STRIKE_LEAD,
  FEELING_OUT,
  FIGHT_START,
  FINISH_CALL,
  FOUL_NAME,
  GROUND_HURT_PHRASE,
  GROUND_NOUN,
  GROUND_STRIKE_FROM,
  GROUND_STRIKE_VERB,
  GUARD_PULL_PHRASE,
  HURT_PHRASE,
  KICK_COMBO_VERBS,
  KNOCKDOWN_FOLLOW,
  KNOCKDOWN_PHRASE,
  LAND_VERB,
  LATE_ROUND_LEAD,
  MISS_VERB,
  MOMENTUM_PHRASE,
  PARTIAL_VERB,
  POSITION_NAME,
  RANGE_CHANGE_PHRASE,
  REFEREE_PHRASE,
  SLIP_VERB,
  STRIKE_NOUN,
  SUBMISSION_FAMILY_CHAIN,
  SUBMISSION_FAMILY_ENTRY,
  SUBMISSION_FAMILY_ESCAPE,
  SUBMISSION_FAMILY_MAP,
  SUBMISSION_FAMILY_SECURED,
  STUN_FOLLOW,
  STUN_STATE,
  SUBMISSION_TAP_PHRASE,
  SUBMISSION_TECHNICAL_PHRASE,
  TAKEDOWN_CAGE_COMPLETED,
  TAKEDOWN_COMPLETED,
  TAKEDOWN_PARTIAL,
  TAKEDOWN_STUFFED,
  TAKEDOWN_THROW_COMPLETED,
  TAKEDOWN_TRIP_COMPLETED,
  TAKEDOWN_VERB,
} from './lexicon';

/** "an elbow", "a hook". The phrase banks are written bare, so the article is chosen here. */
export function withArticle(noun: string): string {
  return /^[aeiou]/i.test(noun) && !/^one\b/i.test(noun) ? `an ${noun}` : `a ${noun}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function fillNames(template: string, actor: string, defender: string, extra: Record<string, string> = {}, sentence = true): string {
  let out = template.split('{a}').join(actor).split('{d}').join(defender);
  for (const [k, v] of Object.entries(extra)) out = out.split(`{${k}}`).join(v);
  return sentence ? capitalize(out) : out;
}

export interface NarrativeFighter {
  id: string;
  name: string;
  lastName: string;
  nickname: string | null;
}

/**
 * Tracks what has already been said so the same construction does not appear twice in
 * quick succession. This is the difference between a template engine and something that
 * reads like commentary.
 */
class AntiRepeat {
  private recent = new Map<string, string[]>();
  private window: number;

  constructor(window = 9) {
    this.window = window;
  }

  pick(rng: Rng, bucket: string, options: readonly string[]): string {
    if (options.length === 0) return '';
    const used = this.recent.get(bucket) ?? [];
    const fresh = options.filter((o) => !used.includes(o));
    const pool = fresh.length > 0 ? fresh : options;
    const choice = rng.pick(pool);
    used.push(choice);
    while (used.length > Math.min(this.window, options.length - 1)) used.shift();
    this.recent.set(bucket, used);
    return choice;
  }

  /** Returns true when this exact structure was used too recently to reuse. */
  structureBlocked(key: string): boolean {
    const used = this.recent.get('__structure') ?? [];
    return used.includes(key);
  }

  markStructure(key: string): void {
    const used = this.recent.get('__structure') ?? [];
    used.push(key);
    while (used.length > 4) used.shift();
    this.recent.set('__structure', used);
  }

  reset(): void {
    this.recent.clear();
  }
}

export class FightNarrator {
  private rng: Rng;
  private anti = new AntiRepeat();
  private a: NarrativeFighter;
  private b: NarrativeFighter;
  /** Counts how often each fighter has been named recently, to vary the reference form. */
  private nameUse = new Map<string, number>();
  private lastMomentumHolder: string | null = null;
  /** Exact sentences emitted recently, so the same line never appears twice in a row. */
  private recentSentences: string[] = [];

  constructor(a: NarrativeFighter, b: NarrativeFighter, seed: number) {
    this.a = a;
    this.b = b;
    this.rng = new Rng(seed ^ 0x5eed10);
  }

  private who(id: string): NarrativeFighter {
    return id === this.a.id ? this.a : this.b;
  }

  /** Varies between surname, full name and nickname so the prose does not drone. */
  private ref(id: string, forceLast = false): string {
    const f = this.who(id);
    const count = (this.nameUse.get(id) ?? 0) + 1;
    this.nameUse.set(id, count);
    if (forceLast) return f.lastName;
    if (count % 9 === 1) return f.name;
    if (f.nickname && count % 13 === 0) return `"${f.nickname}" ${f.lastName}`;
    return f.lastName;
  }

  fightStart(): string {
    return this.anti.pick(this.rng, 'start', FIGHT_START);
  }

  feelingOut(): string {
    return this.anti.pick(this.rng, 'feel', FEELING_OUT);
  }

  /**
   * Renders one semantic event. The renderer reads the event only. It never inspects or
   * modifies simulation state, so commentary can never change what happened.
   */
  render(e: FightEvent): string | null {
    if (e.text && (e.tags.includes('gesture') || e.tags.includes('corner'))) {
      this.remember(e.text);
      return e.text;
    }
    let text = this.renderRaw(e);
    if (text === null) return null;
    // A big shot in the last seconds of a round is called as one. The clock is the event's own,
    // so the line is never placed anywhere it did not happen.
    const lateWorthy = e.importance === 'notable' || e.importance === 'major' || (e.importance === 'decisive' && !e.tags.includes('finish'));
    if (lateWorthy && e.clockSecondsRemaining <= 10 && e.clockSecondsRemaining > 0 && e.action.kind !== 'referee') {
      const lead = this.anti.pick(this.rng, 'late', LATE_ROUND_LEAD);
      text = `${lead}${/^(A|An|The) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text}`;
    }
    // A sentence that has just been said is dropped unless the moment is important
    // enough that leaving it out would break the account of the fight.
    if (this.recentSentences.includes(text)) {
      if (e.importance === 'trivial' || e.importance === 'minor') return null;
      const varied = `${text.slice(0, -1)} again.`;
      if (this.recentSentences.includes(varied)) return null;
      this.remember(varied);
      return varied;
    }
    if (
      e.tags.includes('signature') &&
      (e.importance === 'major' || e.importance === 'decisive' || e.tags.includes('entry-secured')) &&
      e.action.kind !== 'referee'
    ) {
      text = `${text} Right into the signature wheelhouse.`;
    }
    this.remember(text);
    return text;
  }

  private remember(text: string): void {
    this.recentSentences.push(text);
    if (this.recentSentences.length > 14) this.recentSentences.shift();
  }

  private renderRaw(e: FightEvent): string | null {
    const actor = this.ref(e.actorId);
    const target = this.ref(e.defenderId, true);

    switch (e.action.kind) {
      case 'strike':
        return this.renderStrike(e, actor, target);
      case 'wrestle':
        return this.renderWrestle(e, actor, target);
      case 'grapple':
        return this.renderGrapple(e, actor, target);
      case 'submission':
        return this.renderSubmission(e, actor, target);
      case 'movement':
        return this.renderMovement(e, actor);
      case 'defense':
        if (e.tags.includes('fence-escape')) {
          return `${actor} cuts an angle off the fence and resets in open space.`;
        }
        return e.action.name === 'shell' && e.importance !== 'trivial' ? `${actor} tightens up behind the guard.` : null;
      case 'referee':
        return this.renderReferee(e, actor, target);
    }
  }

  private renderStrike(e: FightEvent, actor: string, target: string): string | null {
    if (e.action.kind !== 'strike') return null;
    const name = e.action.name;
    const groundName = name === 'ground-strike' || name === 'ground-elbow' ? name : null;
    // Where a ground strike comes from is named on its own, so the noun must not name a place too:
    // "a punch from the top from side control" said the position twice.
    const from = groundName ? GROUND_STRIKE_FROM[e.stateBefore] : undefined;
    const noun = this.anti.pick(this.rng, `noun-${name}`, from && groundName ? GROUND_NOUN[groundName] : STRIKE_NOUN[name]);
    const aNoun = withArticle(noun);
    const area = e.target === 'leg' ? 'the lead leg' : e.target === 'body' ? 'the body' : 'the head';
    const onGround = Boolean(groundName) || e.stateBefore.startsWith('top-') || e.stateBefore === 'back-control';

    if (e.result === 'clean-land') {
      const verb = this.anti.pick(this.rng, 'land-verb', LAND_VERB);
      // A knockdown, a leg that gives way and a hurt fighter are the moments of a fight, so each
      // has its own sentences rather than a clause bolted onto a routine one.
      if (onGround && (e.tags.includes('knockdown') || e.tags.includes('stun'))) {
        // Nobody falls down from the bottom of a pin. The same moment underneath is a fighter
        // going limp or no longer defending.
        const hurt = this.anti.pick(this.rng, 'ground-hurt', GROUND_HURT_PHRASE);
        return this.anti.pick(this.rng, 'ground-hurt-structure', [
          `${actor} ${verb} ${aNoun}${from ? ` ${from}` : ''} and ${target} ${hurt}.`,
          `${capitalize(aNoun)} from ${actor} and ${target} ${hurt}!`,
        ]);
      }
      if (e.tags.includes('knockdown')) {
        const kd = this.anti.pick(this.rng, 'kd', KNOCKDOWN_PHRASE);
        const follow = this.anti.pick(this.rng, 'kd-follow', KNOCKDOWN_FOLLOW);
        const structures = [
          `${actor} ${verb} ${aNoun} and ${target} ${kd}.`,
          `${capitalize(aNoun)} from ${actor} and ${target} ${kd}! ${follow}`,
          `Down goes ${target}! ${actor} ${verb} ${aNoun} right on the chin.`,
          `${actor} ${verb} ${aNoun} and ${target} ${kd}. ${follow}`,
        ];
        return e.target === 'body'
          ? `${actor} ${verb} ${aNoun} to the body and ${target} folds to the canvas.`
          : this.anti.pick(this.rng, 'kd-structure', structures);
      }
      if (e.tags.includes('leg-drop')) {
        return this.anti.pick(this.rng, 'leg-drop', [
          `${actor} ${verb} ${aNoun} and the leg gives out on ${target}.`,
          `${capitalize(aNoun)} from ${actor} chops ${target} down to the mat.`,
          `${target} goes down off ${aNoun} from ${actor}. That leg is compromised.`,
        ]);
      }
      if (e.tags.includes('stun')) {
        const hurt = this.anti.pick(this.rng, 'hurt', HURT_PHRASE);
        const structures = [
          `${actor} ${verb} ${aNoun} and ${target} ${hurt}.`,
          `${capitalize(aNoun)} from ${actor} and ${target} ${hurt}!`,
          `${target} ${this.anti.pick(this.rng, 'stun-state', STUN_STATE)} by ${aNoun} from ${actor} ${this.anti.pick(this.rng, 'stun-follow', STUN_FOLLOW)}`,
        ];
        return this.anti.pick(this.rng, 'stun-structure', structures);
      }
      if (e.tags.includes('cut')) {
        return this.anti.pick(this.rng, 'cut', [
          `${capitalize(aNoun)} from ${actor} opens ${target} up.`,
          `${actor} ${verb} ${aNoun} and there is blood on ${target}.`,
          `${target} is cut by ${aNoun} from ${actor}.`,
        ]);
      }
      if (from) {
        const gverb = this.anti.pick(this.rng, 'ground-verb', GROUND_STRIKE_VERB);
        const structures = [
          `${actor} ${gverb} ${aNoun} ${from}.`,
          `${capitalize(from)}, ${actor} ${verb} ${aNoun}.`,
          `${target} eats ${aNoun} ${from}.`,
        ];
        return this.rng.pick(structures);
      }
      // A noun such as "kick to the ribs" already names its target, so appending the
      // target clause again would read as a duplication.
      const nounNamesTarget = /\bto the\b|\bbody\b|\bleg\b|\bcalf\b|\bhead\b|\bhigh\b|upstairs/.test(noun);
      if (e.tags.includes('leading-side-kick') && name === 'leading-side-kick') {
        return e.tags.includes('disrupt')
          ? `${actor} snaps out a Leading Side Kick into ${area} and pushes ${target} back off line.`
          : `${actor} drives a Leading Side Kick cleanly into ${target}.`;
      }
      if (e.tags.includes('jeet-tek') && name === 'jeet-tek') {
        return e.tags.includes('intercept')
          ? `${actor} intercepts ${target}'s forward pressure with a crisp Jeet Tek stop kick.`
          : `${actor} checks ${target} with a quick Jeet Tek stop kick.`;
      }
      if (e.tags.includes('stockton-slap') && name === 'stockton-slap') {
        const frust = e.tags.includes('opponent-frustrated') ? ` ${target} looks visibly rattled by the provocation and presses back harder.` : '';
        return e.tags.includes('provocation')
          ? `${actor} cracks ${target} with an open-palm Stockton Slap, disrupting rhythm and trying to pull ${target} into a fire fight.${frust}`
          : `${actor} tags ${target} with a Stockton Slap.`;
      }
      if (e.tags.includes('pressed-through-damage')) {
        if (e.tags.includes('no-sell-reaction')) {
          const frust = e.tags.includes('opponent-frustrated') ? ` ${actor} starts rushing the pace in frustration.` : '';
          return `${actor} ${verb} ${aNoun} cleanly, yet ${target} walks right through it without breaking posture.${frust}`;
        }
        return `${actor} ${verb} ${aNoun} cleanly, yet ${target} absorbs the shot and stays right in front of ${actor}.`;
      }
      if (e.tags.includes('stockton-pressure') && e.tags.includes('body-volume')) {
        const drain = e.tags.includes('body-drain') ? ` The accumulated body work is visibly slowing ${target} down.` : '';
        const surge = e.tags.includes('late-round-surge') ? ` ${actor} refuses to dip in output late.` : '';
        return `${actor} walks ${target} back with a high-volume ${noun}, mixing punishing body work upstairs to the head.${drain}${surge}`;
      }
      if (e.tags.includes('stockton-pressure')) {
        const fence = e.tags.includes('fence-work') ? ' near the fence' : '';
        const surge = e.tags.includes('late-round-surge') ? ` ${actor} keeps the late-round volume pouring on.` : '';
        return `${actor} keeps pressing forward with a long ${noun}${fence}, forcing ${target} onto the defensive.${surge}`;
      }
      if (e.tags.includes('body-drain') && e.target === 'body') {
        return `${actor} digs ${aNoun} to the body, and the cumulative wear starts taxing ${target}'s breathing and movement.`;
      }
      if (e.tags.includes('fence-work') && e.importance !== 'trivial' && this.rng.chance(0.45)) {
        return `${actor} stays tight near the fence and lands ${aNoun} inside.`;
      }
      if (e.tags.includes('opponent-frustrated') && e.importance !== 'trivial') {
        return `${actor} ${verb} ${aNoun}, and ${target} starts pressing forward with growing frustration.`;
      }
      const angleExit = e.tags.includes('angle-exit') ? ' and angles out' : '';
      const isCounter = e.tags.includes('counter');
      const isKickCombo = name.includes('kick') && name.includes('-');
      const kickVerb = isKickCombo ? this.anti.pick(this.rng, 'kick-combo-verb', KICK_COMBO_VERBS) : verb;
      const bodyFollow =
        e.target === 'body' && e.importance !== 'trivial' && this.rng.chance(0.28)
          ? ` ${this.anti.pick(this.rng, 'body-follow', BODY_SHOT_FOLLOW)}`
          : '';
      const lead = isCounter
        ? this.anti.pick(this.rng, 'counter-lead', COUNTER_STRIKE_LEAD)
        : e.tags.includes('explosive-burst')
          ? 'In an explosive burst, '
          : '';
      const structures = [
        `${lead}${actor} ${kickVerb} ${aNoun}${angleExit}.${bodyFollow}`,
        nounNamesTarget
          ? `${lead}${actor} ${kickVerb} the ${noun}${angleExit}.${bodyFollow}`
          : `${lead}${actor} ${kickVerb} the ${noun} to ${area}${angleExit}.${bodyFollow}`,
        `${lead}${lead ? aNoun : capitalize(aNoun)} from ${actor} lands ${this.anti.pick(this.rng, 'clean', CLEAN_ADVERB)}${angleExit}.${bodyFollow}`,
        `${lead}${target} eats ${aNoun}.${bodyFollow}`,
      ];
      const chosen = this.anti.pick(this.rng, `strike-struct-${e.target ?? 'head'}`, structures);
      return chosen;
    }
    if (e.result === 'partial-land') {
      const angleExit = e.tags.includes('angle-exit') ? ', then pivots off the center line' : '';
      const counterLead = e.tags.includes('counter') ? this.anti.pick(this.rng, 'counter-lead', COUNTER_STRIKE_LEAD) : '';
      const partialTag = e.tags.find((t) => t.startsWith('combo-landed:'));
      if (partialTag) {
        return `${counterLead}${actor} lands part of the ${noun} (${partialTag.replace('combo-landed:', '')}) while ${target} defends the rest${angleExit}.`;
      }
      if (e.tags.includes('leading-side-kick') && name === 'leading-side-kick') {
        return `${actor} grazes ${target} with the Leading Side Kick and keeps distance.`;
      }
      if (e.tags.includes('jeet-tek') && name === 'jeet-tek') {
        return `${actor} clips ${target}'s entry with a partial Jeet Tek stop kick.`;
      }
      if (e.tags.includes('stockton-slap') && name === 'stockton-slap') {
        return `${actor} grazes ${target} with a Stockton Slap and keeps talking forward.`;
      }
      return `${counterLead}${actor} ${this.anti.pick(this.rng, 'partial', PARTIAL_VERB)} ${aNoun}${from ? ` ${from}` : ''}${angleExit}.`;
    }
    if (e.result === 'blocked') {
      if (e.tags.includes('combo-interrupted')) {
        return `${target} shells up and interrupts the ${noun} from ${actor}.`;
      }
      if (e.tags.includes('stockton-slap') && name === 'stockton-slap') {
        return `${target} catches the Stockton Slap on the guard.`;
      }
      return e.importance === 'trivial' && this.rng.chance(0.55) ? null : `The ${noun} from ${actor} ${this.anti.pick(this.rng, 'block', BLOCK_VERB)}.`;
    }
    if (e.result === 'slipped') {
      if (e.tags.includes('combo-interrupted')) {
        return `${target} slips off the line and breaks up the ${noun} from ${actor}.`;
      }
      if (e.tags.includes('stockton-slap') && name === 'stockton-slap') {
        return `${target} slips past the Stockton Slap.`;
      }
      return this.rng.chance(0.5) ? null : `${actor} throws the ${noun} and it ${this.anti.pick(this.rng, 'slip', SLIP_VERB)}.`;
    }
    return this.rng.chance(0.62) ? null : `${actor} ${this.anti.pick(this.rng, 'miss', MISS_VERB)} ${aNoun}.`;
  }

  private renderWrestle(e: FightEvent, actor: string, target: string): string | null {
    if (e.action.kind !== 'wrestle') return null;
    const name = e.action.name;
    if (name === 'stand-up' || name === 'wall-walk') {
      if (e.result === 'completed') {
        return name === 'wall-walk' ? `${actor} wall walks back up to the feet.` : `${actor} works back to standing.`;
      }
      return this.rng.chance(0.5) ? null : `${actor} tries to get up and is dragged back down.`;
    }
    if (e.tags.includes('clinch-entry')) {
      return e.result === 'completed'
        ? `${actor} closes in and ties ${target} up${e.stateAfter === 'fence-clinch' ? ' against the fence' : ''}.`
        : this.rng.chance(0.5)
          ? null
          : `${actor} tries to tie up and ${target} circles away.`;
    }
    const td = this.anti.pick(this.rng, `td-${name}`, TAKEDOWN_VERB[name] ?? ['a takedown']);
    const posAfter = POSITION_NAME[e.stateAfter];
    if (name === 'guard-pull') {
      if (e.result === 'completed') {
        const bank = e.tags.includes('guard-pull-threat')
          ? GUARD_PULL_PHRASE.threat
          : e.tags.includes('guard-pull-awkward')
            ? GUARD_PULL_PHRASE.awkward
            : GUARD_PULL_PHRASE.completed;
        return fillNames(this.anti.pick(this.rng, 'guard-pull-ok', bank), actor, target, { pos: posAfter });
      }
      return fillNames(this.anti.pick(this.rng, 'guard-pull-no', GUARD_PULL_PHRASE.denied), actor, target);
    }
    if (e.result === 'completed') {
      const tdCap = capitalize(td);
      if (e.tags.includes('throw')) {
        return fillNames(this.anti.pick(this.rng, 'td-throw', TAKEDOWN_THROW_COMPLETED), actor, target, { td, tdCap, pos: posAfter });
      }
      if (e.tags.includes('trip')) {
        return fillNames(this.anti.pick(this.rng, 'td-trip', TAKEDOWN_TRIP_COMPLETED), actor, target, { td, tdCap, pos: posAfter });
      }
      if (e.tags.includes('cage') || e.stateBefore === 'fence-clinch' || name === 'fence-takedown') {
        return fillNames(this.anti.pick(this.rng, 'td-cage', TAKEDOWN_CAGE_COMPLETED), actor, target, { td, tdCap, pos: posAfter });
      }
      return fillNames(this.anti.pick(this.rng, 'td-done', TAKEDOWN_COMPLETED), actor, target, { td, tdCap, pos: posAfter });
    }
    if (e.result === 'partial') {
      return fillNames(this.anti.pick(this.rng, 'td-partial', TAKEDOWN_PARTIAL), actor, target, { td });
    }
    if (e.tags.includes('counter-position')) {
      return `${actor} shoots ${td} and ${target} turns it around into ${posAfter}.`;
    }
    if (e.tags.includes('timing-td-intercept')) {
      return `${target} times ${td} from ${actor}, stuffs it, and makes them pay on the entry.`;
    }
    const chainTag = e.tags.find((t) => CHAIN_WRESTLING_PHRASE[t]);
    if (chainTag) {
      return fillNames(this.anti.pick(this.rng, `chain-${chainTag}`, CHAIN_WRESTLING_PHRASE[chainTag]), actor, target, { td });
    }
    return fillNames(this.anti.pick(this.rng, 'td-stuffed', TAKEDOWN_STUFFED), actor, target, { td });
  }

  private renderGrapple(e: FightEvent, actor: string, target: string): string | null {
    if (e.action.kind !== 'grapple') return null;
    const posAfter = POSITION_NAME[e.stateAfter];
    switch (e.action.name) {
      case 'advance-position': {
        if (e.result === 'completed') {
          if (e.tags.includes('underhook')) return `${actor} digs an underhook and advances to ${posAfter}.`;
          if (e.tags.includes('guard-pass')) return `${actor} clears the legs and passes into ${posAfter}.`;
          return `${actor} transitions into ${posAfter}.`;
        }
        if (e.result === 'escaped') {
          return `${actor} forces the pass and ${target} scrambles out into ${posAfter}.`;
        }
        return this.rng.chance(0.55)
          ? null
          : `${actor} works to pass from ${POSITION_NAME[e.stateBefore]} and ${target} maintains the frames.`;
      }
      case 'hold-position':
        return this.rng.chance(0.55) ? null : `${actor} ${this.anti.pick(this.rng, 'control', CONTROL_PHRASE)} from ${posAfter}.`;
      case 'rest-in-position':
        return this.rng.chance(0.7) ? null : `${actor} stalls out the position and catches a breath.`;
      case 'sweep':
        if (e.result === 'reversed' && e.tags?.includes('leg-entry')) {
          return `${actor} dives underneath from ${POSITION_NAME[e.stateBefore]} and isolates the legs in an entanglement.`;
        }
        if (e.result === 'reversed' && e.tags?.includes('underhook')) {
          return `${actor} wins the underhook battle, sweeps ${target}, and takes top position in ${posAfter}.`;
        }
        return e.result === 'reversed' ? `${actor} sweeps from ${POSITION_NAME[e.stateBefore]} and comes up on top in ${posAfter}.` : this.rng.chance(0.6) ? null : `${actor} looks for the sweep and cannot get the angle.`;
      case 'reversal':
        return e.result === 'reversed' ? `${actor} reverses the position into ${posAfter}.` : null;
      case 'guard-recovery':
        return e.result === 'escaped'
          ? e.stateAfter === 'scramble'
            ? `${actor} fights the hips free and it turns into a scramble.`
            : `${actor} recovers ${posAfter}.`
          : this.rng.chance(0.6) ? null : `${actor} tries to reset the guard and cannot.`;
      case 'escape-back':
        return e.result === 'escaped' ? `${actor} peels the hooks off and escapes to ${posAfter}.` : `${actor} fights the hands with the back taken.`;
      case 'take-back':
        return e.result === 'completed' ? `${actor} works to the hooks and takes the back.` : null;
      case 'scramble-reset':
        if (e.result === 'completed' && e.tags?.includes('leg-entry')) {
          return `${actor} wins the scramble and drops straight into a leg entanglement.`;
        }
        return e.result === 'completed' ? `${actor} wins the scramble and lands on top in ${posAfter}.` : `The scramble goes ${target}'s way into ${posAfter}.`;
      case 'posture-up':
        return this.rng.chance(0.7) ? null : `${actor} postures up inside ${POSITION_NAME[e.stateBefore]}.`;
      case 'turtle-transition':
        return `${actor} turns to the turtle.`;
      default:
        return null;
    }
  }

  private renderSubmission(e: FightEvent, actor: string, target: string): string | null {
    if (e.action.kind !== 'submission') return null;
    const label = SUBMISSION_LABEL[e.action.name];
    const subArt = withArticle(label);
    const family = SUBMISSION_FAMILY_MAP[e.action.name];
    const isChain = e.tags.includes('chain');
    const posBefore = POSITION_NAME[e.stateBefore];
    const fromClause = posBefore && e.stateBefore !== 'standing-reset' ? ` from ${posBefore}` : '';
    switch (e.action.stage) {
      case 'entry':
        if (e.result === 'completed') {
          if (isChain) {
            const chainLine = this.anti.pick(this.rng, 'sub-chain', SUBMISSION_FAMILY_CHAIN);
            return `${actor} ${fillNames(chainLine, actor, target, { sub: subArt }, false)}${fromClause}.`;
          }
          const entryLine = this.anti.pick(this.rng, `sub-entry-${family}`, SUBMISSION_FAMILY_ENTRY[family]);
          return `${actor} ${fillNames(entryLine, actor, target, { sub: subArt }, false)}${fromClause}.`;
        }
        return this.rng.chance(0.45)
          ? null
          : isChain
            ? `${actor} tries to chain into ${subArt}${fromClause}, but ${target} stays ahead of it.`
            : `${actor} looks for ${subArt}${fromClause}, but ${target} shuts down the setup.`;
      case 'secured': {
        const securedLine = this.anti.pick(this.rng, `sub-secured-${family}`, SUBMISSION_FAMILY_SECURED[family]);
        return `${actor} ${fillNames(securedLine, actor, target, { sub: `the ${label}` }, false)}.`;
      }
      case 'defense': {
        const escapeLine = this.anti.pick(this.rng, `sub-escape-${family}`, SUBMISSION_FAMILY_ESCAPE[family]);
        return `${target} ${escapeLine}.`;
      }
      case 'adjustment':
        return `${target} rides out the ${label}${fromClause} and survives the attack.`;
      case 'resolution':
        return e.result === 'technical-submission'
          ? `${target} ${this.anti.pick(this.rng, 'tech-sub', SUBMISSION_TECHNICAL_PHRASE)}. The ${label} is the finish.`
          : `${target} ${this.anti.pick(this.rng, 'tap', SUBMISSION_TAP_PHRASE)} to the ${label}.`;
    }
  }

  private renderMovement(e: FightEvent, actor: string): string | null {
    if (e.action.kind !== 'movement') return null;
    if (e.tags.includes('setback-reset')) {
      return `${actor} steadies between rounds and returns to the game plan without panicking.`;
    }
    if (e.result === 'no-effect' && !e.tags.includes('fence-cutoff') && this.rng.chance(0.8)) return null;
    switch (e.action.name) {
      case 'press-forward':
        if (e.tags.includes('cage-walkdown')) {
          return `${actor} marches forward calmly and walks the opponent back toward the fence.`;
        }
        if (e.tags.includes('fence-pin')) {
          return `${actor} pins the opponent near the fence.`;
        }
        if (e.tags.includes('stockton-march')) {
          return this.rng.chance(0.35) ? null : `${actor} keeps closing distance with relentless forward pressure.`;
        }
        return this.rng.chance(0.55) ? null : `${actor} ${this.anti.pick(this.rng, 'closing', RANGE_CHANGE_PHRASE.closing)}.`;
      case 'retreat':
        if (e.tags.includes('clinch-break')) {
          return e.tags.includes('fence-escape')
            ? `${actor} breaks off the fence clinch and gets back to range.`
            : `${actor} breaks the clinch and gets back to range.`;
        }
        if (e.tags.includes('fence-cutoff')) {
          return `${actor} tries to back out off the fence, but the exit is cut off.`;
        }
        if (e.tags.includes('fence-escape')) {
          return `${actor} backs safely off the fence and finds open space.`;
        }
        if (e.tags.includes('jkd-angle-control')) {
          return this.rng.chance(0.45) ? null : `${actor} slides off the line economically to maintain intercepting range.`;
        }
        return this.rng.chance(0.68)
          ? null
          : `${actor} ${this.anti.pick(this.rng, 'opening', RANGE_CHANGE_PHRASE.opening)}.`;
      case 'circle':
        if (e.tags.includes('fence-escape')) {
          return `${actor} circles laterally off the fence to relieve the pressure.`;
        }
        if (e.tags.includes('fence-cutoff')) {
          return `${actor} looks to circle out, but is tracked back toward the fence.`;
        }
        if (e.tags.includes('jkd-angle-control')) {
          return this.rng.chance(0.45) ? null : `${actor} cuts a sharp angle off the center line to read the incoming entry.`;
        }
        return this.rng.chance(0.75) ? null : `${actor} ${this.anti.pick(this.rng, 'circling', RANGE_CHANGE_PHRASE.circling)}.`;
      case 'feint':
        if (e.tags.includes('jkd-angle-control')) {
          return this.rng.chance(0.45) ? null : `${actor} flicks a tight feint, controlling distance for an intercepting counter.`;
        }
        return this.rng.chance(0.7) ? null : `${actor} ${this.anti.pick(this.rng, 'feint', RANGE_CHANGE_PHRASE.feint)}.`;
      case 'reset':
        return e.tags.includes('let-up')
          ? `${actor} waves them back up rather than follow to the ground.`
          : e.tags.includes('fence-cutoff')
            ? `${actor} tries to separate off the fence, but stays tied up.`
            : e.tags.includes('clinch-break')
              ? `${actor} separates.`
              : null;
      case 'recover':
        return `${actor} buys a moment to clear the head.`;
    }
  }

  private renderReferee(e: FightEvent, actor: string, target: string): string | null {
    if (e.action.kind !== 'referee') return null;
    switch (e.action.name) {
      case 'stand-up':
        return this.anti.pick(this.rng, 'standup', REFEREE_PHRASE.standUp);
      case 'warning': {
        const foul = e.tags.find((t) => FOUL_NAME[t]);
        return foul ? `${actor} lands ${FOUL_NAME[foul]} and the referee warns them.` : this.anti.pick(this.rng, 'warn', REFEREE_PHRASE.warning);
      }
      case 'point-deduction': {
        const foul = e.tags.find((t) => FOUL_NAME[t]);
        if (e.tags.includes('disqualification')) {
          return `${foul ? `${actor} lands ${FOUL_NAME[foul]}. ` : ''}That is one foul too many after two point deductions, and the referee disqualifies ${actor}.`;
        }
        return `${foul ? `${actor} lands ${FOUL_NAME[foul]}. ` : ''}${this.anti.pick(this.rng, 'deduct', REFEREE_PHRASE.deduction)} ${target} gets time to recover.`;
      }
      case 'doctor-check':
        return this.anti.pick(this.rng, 'doc', REFEREE_PHRASE.doctorCheck);
      case 'timeout': {
        // The engine closes every stoppage with this event, tagged with the method. It was left
        // silent, so a knockout scrolled past without the referee ever being mentioned.
        if (!e.tags.includes('finish')) return null;
        const method = e.tags.find((t) => FINISH_CALL[t]);
        if (!method) return null;
        return fillNames(this.anti.pick(this.rng, `finish-${method}`, FINISH_CALL[method]), actor, target);
      }
      case 'break':
        return null;
    }
  }

  momentumShift(newHolderId: string): string | null {
    if (this.lastMomentumHolder === newHolderId) return null;
    this.lastMomentumHolder = newHolderId;
    return this.anti.pick(this.rng, 'momentum', MOMENTUM_PHRASE);
  }

  cornerAdvice(kind: keyof typeof CORNER_ADVICE): string {
    return this.anti.pick(this.rng, `corner-${kind}`, CORNER_ADVICE[kind]);
  }

  /**
   * Round summary built strictly from the round's own statistics. It names who had the
   * better round, the single most important moment, the tactical pattern, and the trend.
   * It never emits a generic line such as both fighters having success.
   */
  roundSummary(round: RoundResult, events: FightEvent[]): string {
    const aStats = round.statsA;
    const bStats = round.statsB;
    if (!aStats || !bStats) return round.summary;
    const leadA = round.trueScoreA >= 0;
    const leaderName = leadA ? this.a.lastName : this.b.lastName;
    const trailerName = leadA ? this.b.lastName : this.a.lastName;
    const leader = leadA ? aStats : bStats;
    const trailer = leadA ? bStats : aStats;
    const margin = Math.abs(round.trueScoreA);
    const outlanded = leader.sigStrikesLanded - trailer.sigStrikesLanded;

    const parts: string[] = [];

    // Opening clause describes the dominant mode of the round for the round winner. Every branch
    // has to agree with the numbers it prints: the old fallback called a 39 to 3 round close and
    // then added that it was a clear round.
    const groundHeavy = leader.controlSeconds > 110;
    const strikeHeavy = leader.sigStrikesLanded >= 12 && leader.controlSeconds < 90;
    const grindy = leader.sigStrikesLanded < 10 && leader.controlSeconds > 60;
    const strikingAndPosition = leader.sigStrikesLanded >= 12 && outlanded >= 8 && leader.controlSeconds >= 90;
    const evenRound = margin < 0.5;
    const closeRound = margin < 8;

    if (evenRound) {
      parts.push(
        `There was almost nothing between them, ${this.a.lastName} ${aStats.sigStrikesLanded} and ${this.b.lastName} ${bStats.sigStrikesLanded} in significant strikes.`
      );
    } else if (outlanded < 0) {
      // The round winner landed less, so something else won it. Say what.
      const reason =
        leader.knockdowns > trailer.knockdowns
          ? 'on the knockdown'
          : leader.takedownsLanded > trailer.takedownsLanded && leader.controlSeconds > trailer.controlSeconds
            ? 'on takedowns and control'
            : leader.takedownsLanded > trailer.takedownsLanded
              ? 'on takedowns'
              : leader.controlSeconds > trailer.controlSeconds + 20
                ? 'on control'
                : leader.submissionAttempts > trailer.submissionAttempts
                  ? 'on the submission threat'
                  : 'on the heavier shots';
      parts.push(`${leaderName} won it ${reason} despite being out landed ${leader.sigStrikesLanded} to ${trailer.sigStrikesLanded}.`);
    } else if (strikingAndPosition) {
      parts.push(
        `${leaderName} controlled the striking and the position, out landing ${trailerName} ${leader.sigStrikesLanded} to ${trailer.sigStrikesLanded} with ${formatClock(Math.round(leader.controlSeconds))} of control.`
      );
    } else if (groundHeavy) {
      parts.push(
        `${leaderName} spent ${formatClock(Math.round(leader.controlSeconds))} in control on the ground and landed ${leader.groundLanded} strikes from position.`
      );
    } else if (strikeHeavy) {
      const target =
        leader.legLanded > leader.bodyLanded && leader.legLanded > leader.headLanded / 2
          ? 'working the legs'
          : leader.bodyLanded >= leader.headLanded * 0.6
            ? 'investing in the body'
            : 'headhunting';
      parts.push(`${leaderName} controlled the striking, ${target}, and out landed ${trailerName} ${leader.sigStrikesLanded} to ${trailer.sigStrikesLanded}.`);
    } else if (grindy) {
      parts.push(`${leaderName} won a low output round on position, holding ${formatClock(Math.round(leader.controlSeconds))} of control.`);
    } else if (closeRound) {
      parts.push(`${leaderName} edged a close round ${leader.sigStrikesLanded} to ${trailer.sigStrikesLanded} in significant strikes.`);
    } else {
      parts.push(`${leaderName} took the round, out landing ${trailerName} ${leader.sigStrikesLanded} to ${trailer.sigStrikesLanded}.`);
    }

    // Most important single moment, taken from the event stream rather than invented.
    const key = events.find((e) => e.seq === round.keyMomentSeq);
    if (key && key.importance !== 'trivial' && key.importance !== 'minor') {
      const who = this.who(key.actorId).lastName;
      const against = this.who(key.defenderId).lastName;
      if (key.tags.includes('knockdown')) parts.push(`The moment of the round was the knockdown ${who} scored on ${against}.`);
      else if (key.tags.includes('submission-secured')) parts.push(`${who} came close with a submission that ${against} had to fight out of.`);
      else if (key.tags.includes('takedown')) parts.push(`${who} changed the round with a takedown.`);
      else if (key.tags.includes('sweep')) parts.push(`${who} flipped the position with a sweep.`);
      else if (key.tags.includes('stun')) parts.push(`${who} had ${against} hurt for a moment.`);
    }

    // Counter narrative for the losing fighter, only when there is something real to say.
    if (trailer.takedownsLanded > leader.takedownsLanded) {
      parts.push(`${trailerName} was the fighter getting takedowns, with ${trailer.takedownsLanded}.`);
    } else if (trailer.submissionAttempts > 0 && leader.submissionAttempts === 0) {
      parts.push(`${trailerName} had the only real submission threat of the round.`);
    } else if (trailer.knockdowns > 0) {
      parts.push(`${trailerName} still had the best single shot of the round.`);
    }

    // Cardio trend, only when it is actually meaningful.
    const staminaLeader = leadA ? round.staminaEndA : round.staminaEndB;
    const staminaTrailer = leadA ? round.staminaEndB : round.staminaEndA;
    if (staminaLeader !== undefined && staminaTrailer !== undefined) {
      if (staminaTrailer < 38 && staminaTrailer < staminaLeader - 12) {
        parts.push(`${trailerName} is clearly breathing hard heading to the corner.`);
      } else if (staminaLeader < 38 && staminaLeader < staminaTrailer - 12) {
        parts.push(`${leaderName} spent a lot of energy winning it.`);
      }
    }

    // The verdict never contradicts the opening: a round described as close or even is not then
    // called clear.
    const verdict =
      margin < 3 ? 'It was close enough that it could go either way on the cards.' : margin > 17 && !closeRound ? 'That was a clear round.' : '';
    if (verdict) parts.push(verdict);

    return parts.join(' ');
  }

  /**
   * Finish description assembled from the actual closing sequence, including the setup,
   * the technique, the target, the defensive failure and the official time.
   */
  finishDescription(result: FightResult, events: FightEvent[]): string {
    const time = `${formatClock(result.endTimeSeconds)} of round ${result.endRound}`;
    if (!result.winnerId) return `The fight goes the distance and to the judges after ${result.endRound} rounds.`;
    const winner = this.who(result.winnerId).lastName;
    const loser = result.loserId ? this.who(result.loserId).lastName : 'the opponent';

    const tail = events.slice(-14);
    const setup = tail.find((e) => e.action.kind === 'strike' && e.result === 'clean-land' && e.seq < (tail[tail.length - 1]?.seq ?? 0) - 1);
    const finisher = [...tail].reverse().find((e) => e.action.kind === 'strike' && (e.result === 'clean-land' || e.tags.includes('knockdown')));

    switch (result.method) {
      case 'ko': {
        const noun = finisher && finisher.action.kind === 'strike' ? STRIKE_NOUN[finisher.action.name][0] : 'clean shot';
        const setupNoun = setup && setup.action.kind === 'strike' ? STRIKE_NOUN[setup.action.name][0] : null;
        const area = finisher?.target === 'body' ? 'the body' : 'the head';
        return `${setupNoun ? `${winner} set it up with the ${setupNoun}, then ` : `${winner} `}landed the ${noun} to ${area}. ${loser} went down and did not recover. The referee did not need a second look. Knockout at ${time}.`;
      }
      case 'tko-strikes': {
        // A stoppage in the seconds after a knockdown is described as one: the drop, then the
        // follow up on the floor.
        const drop = [...tail].reverse().find((e) => e.tags.includes('knockdown') && e.actorId === result.winnerId);
        if (drop && drop.action.kind === 'strike') {
          const dropNoun = STRIKE_NOUN[drop.action.name][0];
          return `${winner} dropped ${loser} with the ${dropNoun} and swarmed with follow up shots on the ground until the referee stepped in. TKO at ${time}.`;
        }
        const noun = finisher && finisher.action.kind === 'strike' ? STRIKE_NOUN[finisher.action.name][0] : 'combination';
        return `${winner} hurt ${loser} with a ${noun} and stayed on it. ${loser} stopped answering back and covered up, and the referee stepped in. TKO at ${time}.`;
      }
      case 'tko-ground-strikes':
        return `${winner} landed the finishing sequence from the top. ${loser} could not improve position or defend, and the referee waved it off. TKO by ground strikes at ${time}.`;
      case 'submission': {
        const label = result.submissionName ? SUBMISSION_LABEL[result.submissionName] : 'submission';
        const entry = [...tail].reverse().find((e) => e.action.kind === 'submission' && e.action.stage === 'entry');
        const posText = entry ? POSITION_NAME[entry.stateBefore] : 'position';
        return `${winner} worked into ${posText}, secured the ${label} and adjusted once. ${loser} tried to defend the grip, could not, and tapped at ${time}.`;
      }
      case 'technical-submission': {
        const label = result.submissionName ? SUBMISSION_LABEL[result.submissionName] : 'choke';
        return `${winner} locked in the ${label} and ${loser} refused to tap. The referee stepped in when ${loser} went out. Technical submission at ${time}.`;
      }
      case 'doctor-stoppage':
        return `The doctor looked at the damage between rounds and would not let it continue. ${winner} wins by doctor stoppage after round ${result.endRound}.`;
      case 'corner-stoppage':
        return `${loser}'s corner made the call and pulled their fighter before round ${result.endRound + 1}. ${winner} wins by corner stoppage.`;
      case 'retirement':
        return `${loser} could not answer the horn for round ${result.endRound + 1}. ${winner} wins by retirement.`;
      case 'disqualification':
        return `${loser} kept fouling after two point deductions and the referee disqualified them at ${time}. ${winner} wins by disqualification.`;
      default:
        return `The fight goes the distance and to the judges after ${result.endRound} rounds.`;
    }
  }

  /** Two sentence recap used on event pages and news items. */
  fightRecap(result: FightResult, rounds: RoundResult[]): string {
    if (!result.winnerId) {
      return `${this.a.lastName} and ${this.b.lastName} went the distance and the judges could not separate them.`;
    }
    const winner = this.who(result.winnerId).lastName;
    const loser = result.loserId ? this.who(result.loserId).lastName : 'the opponent';
    const winnerIsA = result.winnerId === this.a.id;
    const totals: RoundStatLine = winnerIsA ? result.totalsA : result.totalsB;
    const oppTotals: RoundStatLine = winnerIsA ? result.totalsB : result.totalsA;

    if (result.method.startsWith('decision')) {
      // Only claim the striking when the winner actually landed more. Otherwise name what did
      // win it, so the recap never reads "out struck him 41 to 46".
      const style =
        totals.controlSeconds > oppTotals.controlSeconds + 120
          ? `controlled the grappling for ${formatClock(Math.round(totals.controlSeconds))}`
          : totals.sigStrikesLanded > oppTotals.sigStrikesLanded
            ? `out struck ${loser} ${totals.sigStrikesLanded} to ${oppTotals.sigStrikesLanded}`
            : totals.takedownsLanded > oppTotals.takedownsLanded
              ? `won the takedown battle ${totals.takedownsLanded} to ${oppTotals.takedownsLanded}`
              : totals.knockdowns > oppTotals.knockdowns
                ? `scored the ${totals.knockdowns === 1 ? 'only knockdown' : 'knockdowns'}`
                : totals.controlSeconds > oppTotals.controlSeconds
                  ? 'held the better positions'
                  : 'edged the rounds that mattered';
      // The method word already says when the judges were split.
      return `${winner} ${style} and took the ${result.method === 'decision-split' ? 'split' : result.method === 'decision-majority' ? 'majority' : 'unanimous'} decision over ${rounds.length} rounds.`;
    }
    return this.finishDescription(result, result.events);
  }
}

export interface NarrationOptions {
  /** Render a line for every event. Off for background fights. */
  playByPlay?: boolean;
  /** Write a summary for each round. */
  roundSummaries?: boolean;
}

/**
 * Attaches rendered text to a finished result.
 *
 * The recap is always written, because every fight needs a readable one line account for
 * news, records and fighter pages. The play by play and the round summaries are optional,
 * which is what makes a background preliminary cheap to simulate and cheap to store.
 */
export function narrateResult(
  result: FightResult,
  a: NarrativeFighter,
  b: NarrativeFighter,
  opts: NarrationOptions = {}
): FightResult {
  const playByPlay = opts.playByPlay ?? true;
  const roundSummaries = opts.roundSummaries ?? true;
  const narrator = new FightNarrator(a, b, result.seed);

  if (playByPlay) {
    let currentRound = 0;
    for (const e of result.events) {
      if (e.round !== currentRound) {
        currentRound = e.round;
        narrator.fightStart();
      }
      const text = narrator.render(e);
      if (text) e.text = text;
    }
  }

  if (roundSummaries) {
    for (const r of result.rounds) {
      r.summary = narrator.roundSummary(
        r,
        result.events.filter((e) => e.round === r.round)
      );
    }
  }

  result.narrativeSummary = narrator.fightRecap(result, result.rounds);
  return result;
}
