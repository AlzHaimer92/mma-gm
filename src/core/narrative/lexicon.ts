import type { FightPosition, StrikeAction, SubmissionName, WrestlingAction } from '../types/fight';

/**
 * Phrase banks for the compositional narrative engine.
 *
 * The renderer never stores whole sentences. It assembles a sentence from a structural
 * pattern plus interchangeable fragments, then filters the result against what it has
 * already said in this fight. That is what produces variety without a hand written
 * paragraph for every possible outcome.
 */

export const STRIKE_NOUN: Record<StrikeAction, string[]> = {
  jab: ['jab', 'lead hand', 'stiff jab', 'pawing jab'],
  cross: ['straight hand', 'cross', 'rear straight', 'one two'],
  hook: ['hook', 'looping hook', 'short hook', 'left hook'],
  uppercut: ['uppercut', 'short uppercut', 'rising uppercut'],
  overhand: ['overhand', 'looping overhand', 'big right hand'],
  combination: ['combination', 'three piece', 'burst of punches', 'flurry'],
  'body-punch': ['body shot', 'hook to the body', 'digging body punch', 'rip to the liver', 'short shot downstairs'],
  'low-kick': ['low kick', 'leg kick', 'thigh kick', 'outside leg kick', 'chopping leg kick'],
  'calf-kick': ['calf kick', 'kick to the lead calf', 'low inside kick', 'whipping calf kick'],
  'body-kick': ['body kick', 'kick to the ribs', 'round kick to the body', 'heavy kick to the midsection'],
  'head-kick': ['head kick', 'high kick', 'kick upstairs', 'whipping head kick'],
  'front-kick': ['front kick', 'teep', 'push kick', 'snap kick up the middle'],
  'side-kick': ['side kick', 'oblique kick', 'stabbing side kick', 'long side kick'],
  'spinning-kick': ['spinning kick', 'spinning back kick', 'wheel kick', 'turning kick'],
  knee: ['knee', 'knee up the middle', 'driving knee', 'sharp knee'],
  'flying-knee': ['flying knee', 'jumping knee', 'leaping knee'],
  elbow: ['elbow', 'short elbow', 'slicing elbow', 'sharp inside elbow'],
  'spinning-elbow': ['spinning elbow', 'spinning back elbow', 'turning elbow'],
  'clinch-strike': ['short strike', 'inside punch', 'close range shot', 'tight uppercut inside'],
  'ground-strike': ['ground strike', 'punch from the top', 'hammer fist'],
  'ground-elbow': ['elbow on the ground', 'short elbow from the top'],
  'jab-cross': ['jab-cross', 'one-two combination', 'crisp jab and straight right', 'sharp one-two down the pipe'],
  'double-jab-cross': ['double jab, cross', 'one-one-two', 'doubled-up jab into the right hand', 'pumping double jab behind a cross'],
  'jab-cross-hook': ['jab, cross, hook', 'three-punch jab cross hook', 'clean jab-cross-hook', 'crisp three-punch sequence'],
  'jab-low-kick': ['jab to low kick', 'jab finished with a leg kick', 'step-in jab and low kick', 'snap jab into the outside thigh kick'],
  'jab-cross-low-kick': ['jab, cross, low kick', 'one-two into a leg kick', 'boxing-to-leg-kick combination', 'Dutch-style one-two low kick'],
  'jab-cross-high-kick': ['jab, cross, high kick', 'one-two finished upstairs with the kick', 'punch-to-head-kick combination', 'hands high into the head kick'],
  'cross-lead-hook-rear-kick': ['cross, lead hook, rear kick', 'three-part kickboxing combo', 'straight hand, hook, and booming kick', 'fluid kickboxing sequence'],
  'jab-body-shot-head-hook': ['jab, body shot, head hook', 'high-low-high combination', 'jab downstairs to the ribs and back upstairs', 'level-changing three-piece'],
  'hook-cross': ['hook-cross', 'short hook followed by the cross', 'two-piece hook and straight', 'compact hook into the rear hand'],
  'body-hook-head-hook': ['body hook to head hook', 'liver hook upstairs to the chin', 'low-to-high hook combination', 'ripping double hook from body to head'],
  'jab-cross-uppercut': ['jab, cross, uppercut', 'one-two into a rising uppercut', 'three-piece finished with the uppercut', 'straight punches split by the uppercut'],
  'lead-hook-rear-straight': ['lead hook, rear straight', 'check hook into the straight hand', 'angled lead hook and cross', 'turning lead hook into the rear hand'],
  'feint-overhand': ['feint into an overhand', 'level-change feint and overhand', 'fake shot into a heavy overhand'],
  'uppercut-hook': ['uppercut-hook', 'rising uppercut into a hook', 'tight pocket uppercut and hook'],
  'body-jab-head-cross': ['body jab to head cross', 'jab downstairs, cross upstairs', 'low jab drawing the hands into the cross'],
  'leg-kick-cross': ['leg kick into a cross', 'low kick followed by a straight right', 'calf chop right into the cross'],
  // Bruce Lee / JKD signature kicks
  'leading-side-kick': ['Leading Side Kick', 'explosive Leading Side Kick', 'lead-leg side kick', 'driving Leading Side Kick'],
  'jeet-tek': ['Jeet Tek stop kick', 'Jeet Tek', 'intercepting stop kick', 'low Jeet Tek'],
  // Boxing combos
  'jab-cross-body-hook': ['jab, cross, body hook', 'one-two into a liver hook', 'jab, body cross, and head hook', 'boxing three-piece downstairs'],
  'double-jab-rear-uppercut': ['double jab, rear uppercut', 'doubled jab into the rear uppercut', 'one-one into a rising uppercut'],
  'lead-hook-cross-lead-hook': ['lead hook, rear cross, lead hook', 'hook-cross-hook combination', 'three-punch hook sequence'],
  'jab-slip-counter-cross': ['jab, slip, counter cross', 'probing jab into a slip and counter cross', 'jab and slick counter right'],
  'lead-uppercut-rear-hook-cross': ['lead uppercut, rear hook, cross', 'rising uppercut into hook and cross', 'pocket three-piece barrage'],
  'double-jab-lead-hook-cross': ['double jab, lead hook, rear cross', 'four-piece double jab, hook, and cross', 'march-forward four-punch combo'],
  // Kickboxing & Muay Thai combos
  'jab-body-kick': ['jab, body kick', 'jab into a whipping body kick', 'one-kick combination to the ribs'],
  'teep-cross-low-kick': ['teep, cross, low kick', 'push kick into cross and leg kick', 'three-beat Muay Thai sequence'],
  'body-hook-head-kick': ['body hook, head kick', 'body hook upstairs into a head kick', 'low-to-high kickboxing trap'],
  'jab-rear-knee': ['jab, rear knee', 'jab into a driving rear knee', 'straight jab followed by the knee'],
  'cross-lead-hook-body-kick': ['cross, lead hook, body kick', 'cross-hook into a ribs kick', 'three-part kickboxing combination to the body'],
  'teep-rear-roundhouse': ['teep, rear roundhouse', 'push kick into a rear roundhouse', 'double-kick Muay Thai rhythm'],
  'lead-hook-uppercut-low-kick': ['lead hook, rear uppercut, low kick', 'hook-uppercut finished with a low kick', 'three-piece capped by a thigh kick'],
  // Jeet Kune Do combos
  'straight-lead-cross-side-kick': ['straight lead, rear cross, side kick', 'centerline straight lead, cross, and side kick', 'JKD three-piece to side kick'],
  'stop-kick-intercepting-cross': ['Jeet Tek stop kick into an intercepting cross', 'stop kick and intercepting cross', 'Jeet Tek, cross counter'],
  'hand-trap-lead-hook': ['hand trap, straight lead, lead hook', 'trapping entry into straight lead and hook', 'JKD hand-trap sequence'],
  'backfist-lead-low-kick': ['backfist, straight lead, low kick', 'snapping backfist into straight lead and low kick', 'JKD high-low combination'],
  'side-step-counter-hook-cross': ['side step, counter hook, rear cross', 'angled side step into hook and cross', 'evasive JKD counter two-piece'],
  'straight-lead-leading-side-kick': ['straight lead into a Leading Side Kick', 'straight lead, Leading Side Kick', 'lead hand straight into the Leading Side Kick'],
  'jeet-tek-lead-cross': ['Jeet Tek, straight lead, rear cross', 'Jeet Tek into the straight lead and cross', 'stop-kick entry to straight punches'],
  'leading-side-kick-cross': ['Leading Side Kick, rear cross', 'Leading Side Kick into a stepping cross', 'blast Leading Side Kick followed by the cross'],
  'stop-kick-side-step-hook': ['Jeet Tek, side step, counter hook', 'stop kick into a side step and counter hook', 'intercepting JKD angle counter'],
  'straight-lead-hook-leading-side-kick': ['straight lead, lead hook, Leading Side Kick', 'lead hand burst finished with a Leading Side Kick', 'JKD three-beat Leading Side Kick exit'],
  // Stockton Pressure Fighting
  'stockton-slap': ['Stockton Slap', 'open-palm Stockton Slap', 'slapping lead hand across the jaw'],
  'jab-cross-jab-cross': ['jab, cross, jab, cross', 'four-punch straight flurry', 'non-stop one-two-one-two'],
  'double-jab-cross-hook': ['double jab, cross, lead hook', 'doubled jab into cross and hook', 'four-beat Stockton boxing combo'],
  'jab-body-cross-head-hook': ['jab, body cross, head hook', 'jab into a body cross and head hook', 'high-low Stockton combination'],
  'body-hook-head-hook-cross': ['body hook, head hook, cross', 'digging body hook upstairs to hook and cross', 'low-high three-piece finish'],
  'jab-cross-body-hook-head-hook': ['jab, cross, body hook, head hook', 'four-punch high-low barrage', 'one-two into body hook and head hook'],
  'jab-cross-body-hook-cross-hook': ['jab, cross, body hook, cross, lead hook', 'five-punch Stockton volume chain', 'five-piece combo upstairs and downstairs'],
  'double-jab-cross-lead-hook-body-head': ['double jab, cross, lead hook, body hook, head hook', 'six-punch high-low pressure wave', 'relentless six-shot Stockton swarm'],
  'stockton-seven-punch-flurry': ['seven-punch boxing flurry', 'non-stop seven-shot Stockton barrage', 'long chain of straights and body hooks'],
  'stockton-eight-punch-mix': ['eight-punch high-low boxing exchange', 'relentless eight-shot head-and-body flurry', 'extended eight-punch Stockton chain'],
};

export const LAND_VERB = [
  'lands',
  'connects with',
  'gets through with',
  'finds a home for',
  'snaps out',
  'digs in',
  'rips',
  'fires',
  'buries',
  'sticks',
];

export const CLEAN_ADVERB = ['cleanly', 'flush', 'right down the middle', 'on the button', 'square', 'squarely'];

export const PARTIAL_VERB = ['grazes with', 'catches part of', 'half lands', 'clips', 'scrapes'];

export const MISS_VERB = ['misses with', 'comes up short with', 'swings and misses on', 'falls short with', 'is wide with'];

export const BLOCK_VERB = ['is blocked', 'is picked off', 'is caught on the guard', 'is smothered', 'meets a high guard', 'is checked cleanly'];

export const SLIP_VERB = ['is slipped', 'sails past', 'finds only air', 'is rolled under', 'misses over the shoulder', 'is leaned away from'];

export const HURT_PHRASE = [
  'is visibly shaken',
  'goes stiff for a moment',
  'is hurt',
  'stumbles backward',
  'has the legs go',
  'is on unsteady footing',
];

export const KNOCKDOWN_PHRASE = [
  'goes down',
  'crashes to the canvas',
  'drops',
  'falls hard',
  'is put on the mat',
  'hits the floor',
];

export const TAKEDOWN_VERB: Record<WrestlingAction, string[]> = {
  'single-leg': ['a single leg', 'a low single', 'the single-leg entry', 'a snatch single', 'the head-inside single'],
  'double-leg': ['a double leg', 'a driving double', 'an explosive blast double', 'the power double'],
  'body-lock': ['a body lock', 'an over-under body lock', 'a tight waist lock', 'a clasped body-lock drag'],
  'outside-trip': ['an outside trip', 'an outside foot trip', 'a reaping outside trip', 'a heavy outside leg trip'],
  'inside-trip': ['an inside trip', 'an inside leg trip', 'a slick inside reap', 'an inside hook trip'],
  'foot-sweep': ['a foot sweep', 'a sweeping trip', 'a timed ankle sweep', 'a crisp reaping foot sweep'],
  'hip-throw': ['a hip throw', 'a headlock hip throw', 'a high-amplitude hip throw', 'a big judo toss'],
  'reactive-takedown': ['a reactive shot', 'a timed takedown underneath the strike', 'a duck-under reactive shot'],
  'catch-kick-takedown': ['a catch-kick takedown', 'a takedown off the caught kick', 'a sweeping dump off the kick'],
  'fence-takedown': ['a takedown against the cage', 'a cage-pinned takedown', 'a driving fence takedown', 'a wall-assisted drag down'],
  'mat-return': ['a mat return', 'a lift and mat return', 'the forceful return to the canvas'],
  'guard-pull': ['a guard pull', 'a deliberate pull to guard', 'a tight collar-and-wrist guard pull'],
  sprawl: ['a sprawl'],
  whizzer: ['a whizzer'],
  'underhook-defense': ['underhook defense'],
  'stand-up': ['a stand up'],
  'wall-walk': ['a wall walk'],
};

export const POSITION_NAME: Record<FightPosition, string> = {
  'long-range': 'long range',
  'kick-range': 'kicking range',
  'boxing-range': 'boxing range',
  pocket: 'the pocket',
  'open-clinch': 'the open clinch',
  'fence-clinch': 'the fence',
  'takedown-attempt': 'a takedown scramble',
  scramble: 'a scramble',
  knockdown: 'the canvas',
  'top-guard': 'closed guard',
  'bottom-guard': 'closed guard',
  'top-open-guard': 'open guard',
  'bottom-open-guard': 'open guard',
  'top-butterfly-guard': 'butterfly guard',
  'bottom-butterfly-guard': 'butterfly guard',
  'top-half-guard': 'half guard',
  'bottom-half-guard': 'half guard',
  'top-side-control': 'side control',
  'bottom-side-control': 'side control',
  'top-north-south': 'north-south',
  'bottom-north-south': 'north-south',
  'top-mount': 'mount',
  'bottom-mount': 'mount',
  'back-control': 'back control',
  'back-taken': 'back control',
  'turtle-top': 'the turtle',
  'turtle-bottom': 'the turtle',
  'front-headlock-top': 'a front headlock',
  'front-headlock-bottom': 'a front headlock',
  'leg-entanglement': 'a leg entanglement',
  'standing-reset': 'a standing reset',
};

export const SUBMISSION_ENTRY_VERB = [
  'goes after',
  'threads through',
  'locks up',
  'reaches for',
  'attacks with',
  'sets up',
  'chains into',
  'wraps up',
  'hunts for',
];

export const SUBMISSION_ESCAPE_PHRASE = [
  'works the grip loose',
  'peels the hands apart',
  'spins free',
  'gets the posture back',
  'slips the head out',
  'survives it',
  'clears the knee line and escapes',
  'wins the hand fight and breaks free',
  'postures up and sheds the lock',
];

export const CONTROL_PHRASE = [
  'settles into position and works',
  'stays heavy and controls',
  'grinds from the top',
  'holds position and lands short shots',
  'keeps the weight on',
];

export const RANGE_CHANGE_PHRASE = {
  closing: ['steps in behind the guard', 'closes the distance', 'walks forward', 'cuts the cage down', 'presses in'],
  opening: ['circles out', 'resets to the outside', 'gives ground', 'steps back to range', 'creates space'],
  circling: ['circles to the outside', 'moves laterally', 'works around the outside', 'switches angles'],
  feint: ['feints the level change', 'shows the hand and pulls it back', 'fakes the entry', 'baits the counter'],
};

export const FIGHT_START = [
  'The referee waves them in.',
  'Touch of gloves and the round is on.',
  'They meet in the middle to start.',
  'The horn sounds and the fight is underway.',
  'They step out and the fight begins.',
];

export const FEELING_OUT = [
  'Early feeling out here.',
  'Neither one wants to commit first.',
  'Range finding to start.',
  'A quiet opening minute.',
];

export const CORNER_ADVICE = {
  behind: [
    'You need this round. Push the pace and take a risk.',
    'You are giving away rounds. Start first, throw first.',
    'Nothing is happening standing there. Go get it.',
  ],
  ahead: [
    'Stay disciplined. Do not get careless with a lead.',
    'Keep doing what you are doing. Do not chase it.',
    'You are up. Fight smart for five more minutes.',
  ],
  hurt: [
    'Clear your head and tie up if you have to.',
    'Move your feet, do not stand in front of them.',
    'Buy yourself a minute and get your legs back.',
  ],
  tired: [
    'Breathe. Pick your shots, stop wasting energy.',
    'Slow it down and make them come to you.',
    'You are burning gas. Fight in bursts.',
  ],
  neutral: [
    'Keep the jab going and stay off the fence.',
    'Same as before, just add volume.',
    'Good round. More of the same.',
  ],
};

export const REFEREE_PHRASE = {
  standUp: ['The referee stands them up.', 'Not enough work, and they are restarted standing.', 'The referee calls for action and resets them.'],
  warning: ['The referee issues a warning.', 'A warning from the referee.', 'The referee steps in with a warning.'],
  deduction: ['A point is taken.', 'The referee takes a point.', 'That is a point deduction.'],
  doctorCheck: ['The doctor takes a look at the cut.', 'The action pauses for a doctor check.'],
};

export const FOUL_NAME: Record<string, string> = {
  'eye-poke': 'an accidental eye poke',
  'groin-strike': 'a strike below the belt',
  'illegal-knee': 'an illegal knee',
  'fence-grab': 'a fence grab',
  'back-of-head': 'a shot to the back of the head',
};

export const MOMENTUM_PHRASE = [
  'The momentum has turned.',
  'That changes the shape of the round.',
  'The fight has a different feel now.',
  'That was the swing moment.',
];

export const SUBMISSION_TAP_PHRASE = ['taps', 'is forced to tap', 'taps out', 'has to submit'];

export const SUBMISSION_TECHNICAL_PHRASE = [
  'goes out and the referee steps in',
  'is unconscious and the referee dives in',
  'stops responding and it is waved off',
];

export function submissionLabel(name: SubmissionName): string {
  return name
    .split('-')
    .join(' ')
    .replace('darce', "d'arce");
}

/** Ground strikes named by where they come from, so a run of ground and pound reads as a place. */
export const GROUND_STRIKE_FROM: Partial<Record<FightPosition, string>> = {
  'top-guard': 'inside closed guard',
  'top-open-guard': 'over the open guard',
  'top-butterfly-guard': 'against butterfly guard',
  'top-half-guard': 'from half guard',
  'top-side-control': 'from side control',
  'top-north-south': 'from north-south',
  'top-mount': 'from mount',
  'back-control': 'from the back',
  'turtle-top': 'on the turtle',
  'front-headlock-top': 'from the front headlock',
  knockdown: 'on the canvas',
};

/** Ground strike nouns without a place in them, for when the place is named separately. */
export const GROUND_NOUN: Record<'ground-strike' | 'ground-elbow', string[]> = {
  'ground-strike': ['punch', 'hammer fist', 'short right hand', 'heavy left', 'clubbing punch'],
  'ground-elbow': ['elbow', 'short elbow', 'sharp elbow', 'slicing elbow'],
};

/** A fighter hurt on the floor does not stumble; these are what a hurt fighter underneath does. */
export const GROUND_HURT_PHRASE = ['goes limp for a moment', 'is hurt underneath', 'stops defending for a second', 'is in real trouble underneath'];

export const STUN_STATE = ['is hurt', 'is wobbled', 'is shaken', 'is rocked'];

export const GROUND_STRIKE_VERB = ['rains down', 'drops', 'smashes home', 'lands', 'sneaks in', 'drives down'];

export const KNOCKDOWN_FOLLOW = [
  'The referee is watching closely.',
  'The crowd is on its feet.',
  'Big moment in this fight.',
  'That one landed flush.',
];

export const STUN_FOLLOW = ['and is looking to hold on.', 'and is covering up.', 'and the crowd can sense it.'];

export const SUBMISSION_SECURED_PHRASE = [
  'has the {sub} locked up and {d} is in trouble',
  'sinks the {sub} in deep',
  'has the {sub} tight and {d} is fighting for survival',
  'cranks on the {sub} and {d} is in real danger',
  'closes the space on the {sub} and turns up the pressure',
  'adjusts the angle on the {sub} to cut off the escape',
];

export const TAKEDOWN_COMPLETED = [
  '{a} hits {td} and puts {d} on the mat.',
  '{tdCap} from {a}, and the fight hits the canvas.',
  '{a} finishes {td} cleanly into {pos}.',
  '{a} looks to take the fight down, lands {td}, and settles into {pos}.',
  '{a} changes levels, drives through {td}, and drags {d} into {pos}.',
];

export const TAKEDOWN_CAGE_COMPLETED = [
  '{a} pins {d} on the fence, finishes {td}, and drags them down into {pos}.',
  'With {d} backed against the cage, {a} hits {td} and dumps them into {pos}.',
  '{a} uses the fence to complete {td} and puts {d} on the canvas in {pos}.',
];

export const TAKEDOWN_TRIP_COMPLETED = [
  '{a} off-balances {d}, snaps {td}, and puts them flat on the mat in {pos}.',
  'Slick timing from {a} with {td}, cutting the legs out from under {d} into {pos}.',
  '{a} clears the hips and lands {td} to drag {d} down into {pos}.',
];

export const TAKEDOWN_THROW_COMPLETED = [
  '{a} loads the hips and launches {d} with {td}, landing in {pos}.',
  'Big amplitude! {a} sends {d} airborne with {td} and follows into {pos}.',
  '{a} plants the feet, turns through {td}, and slams {d} down into {pos}.',
];

export const CHAIN_WRESTLING_PHRASE: Record<string, string[]> = {
  'chain-double-to-single': [
    '{d} shuts down {td}, so {a} keeps chain wrestling and switches immediately to a single leg.',
    'The first entry on {td} stalls out, and {a} transitions smoothly into a single leg.',
    '{a} refuses to reset after {td} is stuffed, chasing straight onto a single leg.',
  ],
  'chain-single-to-body-lock': [
    '{d} defends {td}, so {a} steps up the chain into a tight body lock.',
    'Unable to finish {td}, {a} climbs straight to the hips to clasp a body lock.',
  ],
  'chain-single-to-trip': [
    '{d} hops and fights off {td}, so {a} chains straight into a leg trip.',
    '{a} uses the defense on {td} to shift weight and look for the trip.',
  ],
  'chain-body-lock-to-trip': [
    '{d} bases wide against {td}, so {a} immediately attacks the legs with a trip.',
    '{a} keeps the chain moving off {td} and drops down toward an inside or outside trip.',
  ],
  'chain-to-fence-td': [
    '{d} staves off {td} against the fence, so {a} readjusts and drives for a cage takedown.',
    'Keeping heavy wall pressure after {td} fails, {a} chains right back into another cage entry.',
  ],
  'chain-td-to-fence-clinch': [
    '{d} stuffs {td}, but {a} stays stuck to the hips and drives them to the fence clinch.',
    '{a} turns the stuffed {td} into cage control, walking {d} back onto the wall.',
  ],
};

export const GUARD_PULL_PHRASE = {
  completed: [
    '{a} sits under the hips and pulls {d} straight into {pos}.',
    'Trusting the jiu-jitsu off the back, {a} pulls {d} down into {pos}.',
    '{a} invites the ground fight and smoothly pulls {pos}.',
  ],
  awkward: [
    '{a} jumps to pull guard, ends up slightly flattened, and settles into {pos}.',
    '{a} pulls the fight to the canvas, though {d} follows heavily into {pos}.',
  ],
  threat: [
    '{a} snaps {d} down into {pos} and immediately starts hunting the hips and wrists.',
    'Textbook guard pull by {a} into {pos}, already creating dangerous submission angles.',
  ],
  denied: [
    '{a} tries to pull guard, but {d} bases wide and keeps the fight standing.',
    '{d} refuses to follow {a} to the mat, shutting down the guard pull.',
  ],
};

export type SubmissionFamily = 'choke' | 'crank' | 'arm-lock' | 'shoulder-lock' | 'wrist-lock' | 'leg-lock';

export const SUBMISSION_FAMILY_MAP: Record<SubmissionName, SubmissionFamily> = {
  'rear-naked-choke': 'choke',
  guillotine: 'choke',
  'arm-triangle': 'choke',
  'triangle-choke': 'choke',
  'darce-choke': 'choke',
  'anaconda-choke': 'choke',
  'north-south-choke': 'choke',
  'ezekiel-choke': 'choke',
  'japanese-necktie': 'choke',
  'peruvian-necktie': 'choke',
  'von-flue-choke': 'choke',
  'shoulder-choke': 'choke',
  'bulldog-choke': 'choke',
  'buggy-choke': 'choke',
  gogoplata: 'choke',
  'neck-crank': 'crank',
  twister: 'crank',
  armbar: 'arm-lock',
  's-mount-armbar': 'arm-lock',
  'reverse-armbar': 'arm-lock',
  'straight-armlock': 'arm-lock',
  kimura: 'shoulder-lock',
  americana: 'shoulder-lock',
  omoplata: 'shoulder-lock',
  baratoplata: 'shoulder-lock',
  'wrist-lock': 'wrist-lock',
  'heel-hook': 'leg-lock',
  'inside-heel-hook': 'leg-lock',
  'outside-heel-hook': 'leg-lock',
  kneebar: 'leg-lock',
  'ankle-lock': 'leg-lock',
  'toe-hold': 'leg-lock',
  'calf-slicer': 'leg-lock',
};

export const SUBMISSION_FAMILY_ENTRY: Record<SubmissionFamily, string[]> = {
  choke: [
    'wraps up {sub} under the chin',
    'threads the arm for {sub}',
    'locks hands around the neck for {sub}',
    'slips into {sub}',
  ],
  crank: [
    'torques the head and spine looking for {sub}',
    'clamps across the jaw and spine for {sub}',
    'wrenches into {sub}',
  ],
  'arm-lock': [
    'isolates the arm and drops into {sub}',
    'clears the elbow line for {sub}',
    'swings the hips out to attack {sub}',
    'attacks the extended arm with {sub}',
  ],
  'shoulder-lock': [
    'catches the wrist and hunts the shoulder with {sub}',
    'figure-fours the arm to threaten {sub}',
    'pries the shoulder out of position with {sub}',
    'pivots wide to set up {sub}',
  ],
  'wrist-lock': [
    'traps the hand and snaps into {sub}',
    'catches the bent wrist for {sub}',
  ],
  'leg-lock': [
    'dives beneath the hips to isolate the leg for {sub}',
    'scoops the ankle and hunts {sub}',
    'threads the legs inside and attacks {sub}',
    'reaps the knee line looking for {sub}',
  ],
};

export const SUBMISSION_FAMILY_SECURED: Record<SubmissionFamily, string[]> = {
  choke: [
    'has {sub} deeply locked across the neck and {d} is running out of air',
    'sinks {sub} tight under the chin, cutting off the blood flow',
    'flattens out on {sub} and puts enormous squeeze on {d}',
    'locks the grip on {sub} and forces {d} to fight the hands desperately',
  ],
  crank: [
    'puts brutal spinal pressure on with {sub} and {d} grimaces',
    'locks {sub} deep and bends {d} awkwardly out of alignment',
  ],
  'arm-lock': [
    'has the wrist pinned and extends the hips on {sub}',
    'breaks the grip and pulls the arm straight on {sub}',
    'drives the knees together on {sub} and puts the elbow in danger',
  ],
  'shoulder-lock': [
    'rotates the shoulder past its comfort zone with {sub}',
    'has {sub} cranked high behind the back and {d} is trapped',
    'secures the figure-four on {sub} and leans into the torque',
  ],
  'wrist-lock': [
    'pins the forearm tight and compresses the joint with {sub}',
  ],
  'leg-lock': [
    'captures the heel line tightly with {sub} and starts rotating',
    'has {sub} deeply wedged with {d} unable to clear the knee',
    'bridges hard into {sub} with serious pressure on the lower leg',
  ],
};

export const SUBMISSION_FAMILY_ESCAPE: Record<SubmissionFamily, string[]> = {
  choke: [
    'peels the top hand away and clears the chin from the choke',
    'turns into the pressure, opens space, and slips the head free',
    'wins the hand fight and breaks the squeeze',
    'tucks the chin and shucks the choking arm off',
  ],
  crank: [
    'relieves the twist and fights back to neutral alignment',
    'drives the shoulders down to break free of the crank',
  ],
  'arm-lock': [
    'clasps the hands together, stacks up, and frees the elbow',
    'hitches the arm out and escapes before the joint hyperextends',
    'turns the thumb out and slides the arm free',
  ],
  'shoulder-lock': [
    'hides the hand behind the hip and rolls out of the shoulder lock',
    'breaks the figure-four grip and squares back up',
    'postures tall and drags the shoulder free',
  ],
  'wrist-lock': [
    'rolls the forearm free before the wrist gives way',
  ],
  'leg-lock': [
    'boots the foot down, clears the knee line, and spins free',
    'peels the leg wedge open and gets the ankle out safely',
    'back-steps away and shuts down the leg attack',
  ],
};

export const SUBMISSION_FAMILY_CHAIN: string[] = [
  'smoothly chains off the defended attempt into {sub}',
  'uses the defense to pivot straight into {sub}',
  'never pauses on the escape and transitions directly into {sub}',
  'turns the failed attack into an immediate {sub} threat',
];

export const COUNTER_STRIKE_LEAD = [
  'Right off the counter, ',
  'Catching them coming in, ',
  'Timing the reply cleanly, ',
  'Making them pay on the exchange, ',
];

export const BODY_SHOT_FOLLOW = [
  'That will test the gas tank.',
  'Heavy investment downstairs.',
  'Right into the midsection.',
];

export const KICK_COMBO_VERBS = [
  'chains punches into',
  'finishes the exchange with',
  'sets up and whips',
  'goes upstairs and downstairs with',
];

export const TAKEDOWN_STUFFED = [
  '{a} shoots {td} and {d} stuffs it.',
  '{d} sprawls hard on {td} from {a}.',
  '{a} goes for {td} and {d} is not going anywhere.',
  '{d} reads {td} from {a} and shuts it down cleanly.',
  '{d} digs the underhook, kills the angle, and stops {td} from {a}.',
  'No chance on {td} there as {d} stays tall and defends.',
];

export const TAKEDOWN_PARTIAL = [
  '{a} gets in on {td} and {d} defends it back to the fence.',
  '{a} gets in deep on {td} but {d} stays upright.',
  '{a} has hold of {td} and {d} balances stubbornly on one leg.',
  '{a} forces {td} into a heavy grappling exchange against {d}.',
];

/** The call when the referee or the doctor ends it. {a} is the winner, {d} the other fighter. */
export const FINISH_CALL: Record<string, string[]> = {
  ko: [
    '{d} is out and the referee waves it off. It is all over.',
    'That is it. {d} is out before the referee can get there.',
    'Clean knockout. {d} drops flat and the referee stops it immediately.',
  ],
  'tko-strikes': [
    'The referee steps in. {d} was not defending and {a} gets the stoppage.',
    '{a} keeps throwing and the referee has seen enough. It is over.',
    'The referee jumps in to save {d}. {a} gets it done.',
    '{d} is stuck covering up under unanswered shots and the referee waves it off.',
  ],
  'tko-ground-strikes': [
    'The referee dives in. {d} cannot get out from under it and {a} gets the stoppage.',
    '{a} keeps the shots coming and the referee waves it off.',
    'Nothing coming back from {d}, and the referee stops it on the ground.',
    'Heavy follow-up shots force the referee to step between them on the mat.',
  ],
  'doctor-stoppage': ['Between rounds the doctor looks at {d} and will not let it go on. It is over.'],
  'corner-stoppage': ['{d}\'s corner waves it off on the stool. It is over.'],
  retirement: ['{d} cannot come out for the next round. It is over.'],
  disqualification: ['The referee waves it off and disqualifies {d}.'],
};

export const LATE_ROUND_LEAD = ['With seconds left in the round, ', 'Just before the horn, ', 'Late in the round, '];
