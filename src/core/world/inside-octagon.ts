import { hashString, Rng } from '../rng';
import type { BoutId, FighterId, IsoDate } from '../types/common';
import type { Bout } from '../types/fight';
import { ovrDisplayed, type Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { deriveFighterProfile, deriveStrengthsWeaknesses } from './profiles';
import { promotionConfig } from './regional';

/**
 * Inside the Octagon style expert preview show.
 *
 * Strictly read-only presentation: it NEVER touches fight outcomes, simulation probabilities,
 * or the shared world RNG stream. Every episode uses an isolated deterministic seed derived
 * from the bout id and fighters.
 */

export interface AnalystPersona {
  id: 'striking-analyst' | 'grappling-analyst';
  name: string;
  role: string;
  lean: 'striking' | 'grappling';
}

export const ANALYSTS: [AnalystPersona, AnalystPersona] = [
  {
    id: 'striking-analyst',
    name: 'Mikael Lindholm',
    role: 'Striking & film analyst',
    lean: 'striking',
  },
  {
    id: 'grappling-analyst',
    name: 'Daniel Brooks',
    role: 'Wrestling & grappling analyst',
    lean: 'grappling',
  },
];

export interface DialogueLine {
  speaker: AnalystPersona['name'];
  speakerRole: AnalystPersona['role'];
  topic: 'striking' | 'wrestling' | 'grappling' | 'defense-cardio' | 'styles' | 'x-factor' | 'prediction';
  text: string;
}

export interface InsideOctagonPreview {
  boutId: BoutId;
  eventName: string;
  promotionName: string;
  isRegional: boolean;
  isTitleFight: boolean;
  date: IsoDate;
  fighterAId: FighterId;
  fighterBId: FighterId;
  fighterAName: string;
  fighterBName: string;
  headline: string;
  summary: string;
  keyFactors: string[];
  dialogue: DialogueLine[];
  analystPicks: {
    speaker: string;
    pickId: FighterId;
    pickName: string;
    methodLean: string;
    confidence: 'Slight lean' | 'Solid pick' | 'Strong conviction';
  }[];
  disagreed: boolean;
}

function edgeText(rng: Rng, aName: string, bName: string, diff: number, area: string, closePool: string[], clearPool: string[]): string {
  if (Math.abs(diff) <= 3.5) {
    return rng.pick(closePool).replace(/\{A\}/g, aName).replace(/\{B\}/g, bName).replace(/\{AREA\}/g, area);
  }
  const leader = diff > 0 ? aName : bName;
  const trailer = diff > 0 ? bName : aName;
  return rng.pick(clearPool).replace(/\{L\}/g, leader).replace(/\{T\}/g, trailer).replace(/\{AREA\}/g, area);
}

/**
 * Generates a complete two-analyst breakdown for any matchup without mutating save or world RNG.
 */
export function buildInsideOctagonPreview(
  save: SaveGame,
  bout: Bout,
  fighterA: Fighter,
  fighterB: Fighter
): InsideOctagonPreview {
  const rng = new Rng(hashString(`inside-octagon|${bout.id}|${fighterA.id}|${fighterB.id}`));
  const event = save.events[bout.eventId];
  const isRegional = Boolean(event?.promotionId);
  const promo = event?.promotionId ? promotionConfig(event.promotionId) : null;
  const promotionName = promo?.name ?? 'UFC';
  const eventName = event?.name ?? `${promotionName} Event`;
  const [a1, a2] = ANALYSTS;

  const profA = deriveFighterProfile(fighterA);
  const profB = deriveFighterProfile(fighterB);
  const swA = deriveStrengthsWeaknesses(fighterA);
  const swB = deriveStrengthsWeaknesses(fighterB);

  const strDiff = fighterA.ratings.striking - fighterB.ratings.striking;
  const wrsDiff = fighterA.ratings.wrestling - fighterB.ratings.wrestling;
  const grpDiff =
    (fighterA.ratings.grappling + fighterA.ratings.submissions) / 2 -
    (fighterB.ratings.grappling + fighterB.ratings.submissions) / 2;
  const carDiff = fighterA.ratings.cardio - fighterB.ratings.cardio;
  const durDiff = fighterA.ratings.durability - fighterB.ratings.durability;

  const dialogue: DialogueLine[] = [];

  // 1. Striking, boxing, kicks, combinations
  dialogue.push({
    speaker: a1.name,
    speakerRole: a1.role,
    topic: 'striking',
    text: edgeText(
      rng,
      fighterA.name,
      fighterB.name,
      strDiff,
      'on the feet',
      [
        `In the stand-up exchanges, ${fighterA.name} and ${fighterB.name} are nearly dead even. Watch who establishes the jab and controls the center first.`,
        `This looks like a razor-close striking puzzle. ${fighterA.name} brings ${profA.primary.label.toLowerCase()} reads while ${fighterB.name} answers with ${profB.primary.label.toLowerCase()} rhythm.`,
        `I do not see a runaway gap on the feet. Clean combination entries and low-kick timing will decide who steals the optics.`,
      ],
      [
        `On the feet, {L} holds the cleaner technical edge. Boxing combinations and counter timing should punish {T} whenever they rush straight in.`,
        `Striking favors {L} clearly here. Better footwork, sharper entries, and more layered kicks give {L} a real path to bank early rounds.`,
        `If this stays standing, {L} should dictate range and force {T} to fight reactively from the outside.`,
      ]
    ),
  });

  // 2. Wrestling & takedowns (counter-perspective from grappling analyst)
  dialogue.push({
    speaker: a2.name,
    speakerRole: a2.role,
    topic: 'wrestling',
    text: edgeText(
      rng,
      fighterA.name,
      fighterB.name,
      wrsDiff,
      'wrestling',
      [
        `That is fair, Mikael, but the wrestling is basically a coin flip. Whichever fighter lands the first clean tie-up against the fence gets to dictate the tempo.`,
        `I hear you on the hands, yet neither fighter can take the takedown battle lightly. Chain wrestling in the third round could decide this.`,
        `Takedown defense looks balanced on paper, so scrambles and reactive shoots off missed combinations become huge.`,
      ],
      [
        `Hold on, the wrestling flips the whole script. If {L} levels-changes and puts {T} on the fence or the mat, those striking stats stop mattering.`,
        `{L}'s wrestling is the equalizer nobody can ignore. Repeated entries will drain {T}'s legs and make every boxing exchange more hesitant.`,
        `I disagree with writing off the grappling. {L} has a strong wrestling advantage and can turn this into a grinding, positional night for {T}.`,
      ]
    ),
  });

  // 3. Grappling & submissions (full UFC / major cards always include deep mat breakdown)
  if (!isRegional || Math.abs(grpDiff) >= 5) {
    dialogue.push({
      speaker: a2.name,
      speakerRole: a2.role,
      topic: 'grappling',
      text: edgeText(
        rng,
        fighterA.name,
        fighterB.name,
        grpDiff,
        'on the mat',
        [
          `Once it hits the canvas, both athletes know how to frame and scramble. Expect positional chess rather than careless submission dives.`,
          `Neither side wants to sleep on the ground exchanges. One sloppy arm position could give up back exposure.`,
        ],
        [
          `On the floor, {L} is far more dangerous. Positional control, wrist rides, and live submission threats create a narrow margin for error for {T}.`,
          `{L} owns the mat game. If {T} concedes top position for more than a minute, surviving to the bell gets very difficult.`,
          `Look for {L} to chain passes into chokes or arm locks once {T} starts carrying weight in half-guard.`,
        ]
      ),
    });
  }

  // 4. Defense, durability, cardio
  dialogue.push({
    speaker: a1.name,
    speakerRole: a1.role,
    topic: 'defense-cardio',
    text:
      Math.abs(carDiff) >= Math.abs(durDiff)
        ? edgeText(
            rng,
            fighterA.name,
            fighterB.name,
            carDiff,
            'conditioning',
            [
              `Pace-wise, both should hold up through ${bout.scheduledRounds} rounds as long as nobody panics in an early scramble.`,
              `I expect solid conditioning from both corners. Smart pacing early will matter down the stretch.`,
            ],
            [
              `If this stretches past the opening frames, {L}'s engine takes over. {T} has to avoid chasing reckless early finishes.`,
              `Cardio is a quiet separator here: {L} can push a higher second-half output while {T} starts dropping their hands.`,
            ]
          )
        : edgeText(
            rng,
            fighterA.name,
            fighterB.name,
            durDiff,
            'durability',
            [
              `Both fighters have shown solid composure under fire, so clean placement beats loading up blindly.`,
              `Defense and chin look comparable. Avoid trading blind hooks in the pocket and respect the counters.`,
            ],
            [
              `Durability leans toward {L}. {T} cannot afford clean pocket exchanges late once the shots start adding up.`,
              `{L} handles attrition better. When the fight turns gritty, that toughness keeps them standing tall.`,
            ]
          ),
  });

  // 5. Style matchup & weaknesses / X-factors
  const weakA = swA.weaknesses[0]?.label ?? 'early rhythm';
  const weakB = swB.weaknesses[0]?.label ?? 'late composure';
  const strA = swA.strengths[0]?.label ?? 'well-rounded output';
  const strB = swB.strengths[0]?.label ?? 'cage adaptability';

  const keyFactors = [
    `${fighterA.name}: lean on ${strA.toLowerCase()} and protect against ${weakA.toLowerCase()}.`,
    `${fighterB.name}: weaponize ${strB.toLowerCase()} and test ${weakB.toLowerCase()}.`,
    Math.abs(strDiff) > Math.abs(wrsDiff)
      ? `Range control and clean combination counters are the decisive tactical battleground.`
      : `Takedown defense, fence positioning, and scrambling off the first contact will swing the scorecards.`,
  ];

  dialogue.push({
    speaker: a1.name,
    speakerRole: a1.role,
    topic: 'styles',
    text: rng.pick([
      `Style-wise it is ${profA.primary.label} against ${profB.primary.label}. ${fighterA.name}'s best look is ${strA.toLowerCase()}, while ${fighterB.name} wants to exploit ${weakA.toLowerCase()}.`,
      `Classic clash: ${fighterA.name} brings ${profA.primary.label.toLowerCase()} craft into ${fighterB.name}'s ${profB.primary.label.toLowerCase()} game. Whoever keeps the fight inside their preferred zone wins the mental battle.`,
    ]),
  });

  // 6. Analyst predictions (intentionally opinionated by analyst lean so disagreements occur authentically!)
  const ovrA = ovrDisplayed(fighterA.ratings);
  const ovrB = ovrDisplayed(fighterB.ratings);
  const streakEdge = (fighterA.winStreak - fighterB.winStreak) * 0.45;
  const score1 = ovrA - ovrB + strDiff * 0.32 + carDiff * 0.1 + streakEdge + rng.normal(0, 2.2);
  const score2 = ovrA - ovrB + wrsDiff * 0.3 + grpDiff * 0.25 + durDiff * 0.1 + streakEdge + rng.normal(0, 2.2);

  const pick1IsA = score1 >= 0;
  const pick2IsA = score2 >= 0;
  const pick1 = pick1IsA ? fighterA : fighterB;
  const pick2 = pick2IsA ? fighterA : fighterB;

  const methodFor = (f: Fighter, opp: Fighter, lean: 'striking' | 'grappling'): string => {
    if (lean === 'striking' && f.ratings.striking >= opp.ratings.durability + 4) return rng.pick(['KO/TKO', 'Decision via volume']);
    if (lean === 'grappling' && f.ratings.submissions >= opp.ratings.submissions + 6) return rng.pick(['Submission', 'Decision via control']);
    if (f.ratings.cardio >= opp.ratings.cardio + 6) return 'Unanimous decision';
    return rng.pick(['Decision', 'Late finish', 'Close decision']);
  };

  const conf = (score: number): 'Slight lean' | 'Solid pick' | 'Strong conviction' =>
    Math.abs(score) >= 8 ? 'Strong conviction' : Math.abs(score) >= 3.5 ? 'Solid pick' : 'Slight lean';

  const m1 = methodFor(pick1, pick1IsA ? fighterB : fighterA, 'striking');
  const m2 = methodFor(pick2, pick2IsA ? fighterB : fighterA, 'grappling');
  const disagreed = pick1.id !== pick2.id;

  dialogue.push({
    speaker: a1.name,
    speakerRole: a1.role,
    topic: 'prediction',
    text: `My call: ${pick1.name} by ${m1}. ${pick1IsA ? strA : strB} should edge the cleaner moments when it settles at range.`,
  });

  dialogue.push({
    speaker: a2.name,
    speakerRole: a2.role,
    topic: 'prediction',
    text: disagreed
      ? `I am going the other way. Give me ${pick2.name} by ${m2}. This sport always punishes fighters who ignore pressure and positional grit.`
      : `I agree on the winner, though for different reasons. ${pick2.name} by ${m2} if they keep the pressure measured and respect the counters.`,
  });

  const headline = bout.isTitleFight
    ? `Inside the Octagon: ${fighterA.name} vs ${fighterB.name} title breakdown`
    : isRegional
      ? `Regional Film Room: ${fighterA.name} vs ${fighterB.name}`
      : `Inside the Octagon: ${fighterA.name} vs ${fighterB.name}`;

  const summary = disagreed
    ? `Split panel for ${eventName}: ${a1.name} backs ${pick1.name} (${m1}), while ${a2.name} picks ${pick2.name} (${m2}).`
    : `Both analysts lean toward ${pick1.name} at ${eventName}, highlighting ${Math.abs(strDiff) > Math.abs(wrsDiff) ? 'striking precision' : 'wrestling and control'}.`;

  return {
    boutId: bout.id,
    eventName,
    promotionName,
    isRegional,
    isTitleFight: bout.isTitleFight,
    date: bout.date,
    fighterAId: fighterA.id,
    fighterBId: fighterB.id,
    fighterAName: fighterA.name,
    fighterBName: fighterB.name,
    headline,
    summary,
    keyFactors,
    dialogue,
    analystPicks: [
      { speaker: a1.name, pickId: pick1.id, pickName: pick1.name, methodLean: m1, confidence: conf(score1) },
      { speaker: a2.name, pickId: pick2.id, pickName: pick2.name, methodLean: m2, confidence: conf(score2) },
    ],
    disagreed,
  };
}

/**
 * Selects notable upcoming bouts worth an Inside the Octagon preview show.
 * Includes player bouts, title fights, main events, ranked UFC clashes, and select regional bouts.
 */
export function upcomingInsideOctagonPreviews(save: SaveGame, limit = 8): InsideOctagonPreview[] {
  const playerIds = new Set(
    save.player.fighterIds?.length
      ? save.player.fighterIds
      : save.player.fighterId
        ? [save.player.fighterId]
        : []
  );

  const candidates = Object.values(save.bouts)
    .filter((b) => b.status === 'scheduled' && !b.isAmateur && b.date >= save.date)
    .map((b) => {
      const a = save.fighters[b.fighterAId];
      const fB = save.fighters[b.fighterBId];
      if (!a || !fB) return null;
      const isPlayer = playerIds.has(a.id) || playerIds.has(fB.id);
      const ev = save.events[b.eventId];
      const isRegional = Boolean(ev?.promotionId);
      const bothRanked = a.ranking !== null && fB.ranking !== null;
      const priority =
        (isPlayer ? 100 : 0) +
        (b.isTitleFight ? 80 : 0) +
        (b.isMainEvent ? 45 : 0) +
        (bothRanked ? 35 : 0) +
        (isRegional ? -25 : 15);
      if (priority < 20) return null;
      return { bout: b, a, bFighter: fB, priority };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((x, y) => y.priority - x.priority || (x.bout.date < y.bout.date ? -1 : 1))
    .slice(0, limit);

  return candidates.map((c) => buildInsideOctagonPreview(save, c.bout, c.a, c.bFighter));
}
