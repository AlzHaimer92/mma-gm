import type { SubmissionName } from '../types/fight';

export type SubmissionCategory = 'choke' | 'arm-shoulder' | 'leg';

export interface SubmissionCatalogEntry {
  id: SubmissionName;
  label: string;
  category: SubmissionCategory;
  note: string;
}

export const SUBMISSION_CATEGORIES: { id: SubmissionCategory; label: string }[] = [
  { id: 'choke', label: 'Chokes & neck' },
  { id: 'arm-shoulder', label: 'Arm & shoulder locks' },
  { id: 'leg', label: 'Leg locks' },
];

export const MAX_FAVORITE_SUBMISSIONS = 4;

/**
 * Single source of truth for all playable no-gi MMA submissions.
 * Techniques requiring a gi collar (bow-and-arrow, baseball bat, gi clock choke)
 * are intentionally excluded.
 */
export const SUBMISSION_CATALOG: SubmissionCatalogEntry[] = [
  // Chokes & neck
  { id: 'rear-naked-choke', label: 'Rear naked choke', category: 'choke', note: 'Back control and turtle finish.' },
  { id: 'guillotine', label: 'Guillotine', category: 'choke', note: 'Front headlock, clinch, guard, or scramble.' },
  { id: 'arm-triangle', label: 'Arm triangle', category: 'choke', note: 'Mount, side control, or half guard pressure choke.' },
  { id: 'triangle-choke', label: 'Triangle choke', category: 'choke', note: 'Guard, open guard, butterfly, or mount.' },
  { id: 'darce-choke', label: "D'Arce choke", category: 'choke', note: 'Front headlock, side control, half guard, or turtle.' },
  { id: 'anaconda-choke', label: 'Anaconda choke', category: 'choke', note: 'Front headlock, turtle, or side control roll-through.' },
  { id: 'north-south-choke', label: 'North-south choke', category: 'choke', note: 'Tight head-and-arm squeeze from north-south.' },
  { id: 'ezekiel-choke', label: 'No-gi Ezekiel choke', category: 'choke', note: 'Forearm punch choke from mount or closed guard.' },
  { id: 'japanese-necktie', label: 'Japanese necktie', category: 'choke', note: 'Front headlock or turtle clamping choke.' },
  { id: 'peruvian-necktie', label: 'Peruvian necktie', category: 'choke', note: 'Leg-assisted front headlock finish on turtle.' },
  { id: 'von-flue-choke', label: 'Von Flue choke', category: 'choke', note: 'Cross-face counter choke from side control.' },
  { id: 'shoulder-choke', label: 'Shoulder choke', category: 'choke', note: 'Heavy top pressure choke from side control or mount.' },
  { id: 'bulldog-choke', label: 'Bulldog choke', category: 'choke', note: 'Headlock squeeze against turtle or scrambling neck.' },
  { id: 'buggy-choke', label: 'Buggy choke', category: 'choke', note: 'Rare bottom-side-control entrapment choke.' },
  { id: 'gogoplata', label: 'Gogoplata', category: 'choke', note: 'Rare high-flexibility shin choke from open or closed guard.' },
  { id: 'neck-crank', label: 'Neck crank', category: 'choke', note: 'Pressure crank from back control or side control.' },
  { id: 'twister', label: 'Twister', category: 'choke', note: 'Rare spine lock from back control.' },

  // Arm & shoulder locks
  { id: 'armbar', label: 'Armbar', category: 'arm-shoulder', note: 'Guard, open guard, mount, side control, or back.' },
  { id: 's-mount-armbar', label: 'S-mount armbar', category: 'arm-shoulder', note: 'High-leverage armbar set up from mount.' },
  { id: 'reverse-armbar', label: 'Reverse armbar', category: 'arm-shoulder', note: 'Inverted elbow extension from guard or side control.' },
  { id: 'straight-armlock', label: 'Straight armlock', category: 'arm-shoulder', note: 'Inline elbow bar from side control, mount, or guard.' },
  { id: 'kimura', label: 'Kimura', category: 'arm-shoulder', note: 'Shoulder lock and control trap across guards and top pins.' },
  { id: 'americana', label: 'Americana', category: 'arm-shoulder', note: 'Keylock from side control, north-south, or mount.' },
  { id: 'omoplata', label: 'Omoplata', category: 'arm-shoulder', note: 'Leg-driven shoulder lock from closed or open guard.' },
  { id: 'baratoplata', label: 'Baratoplata', category: 'arm-shoulder', note: 'Figure-four shoulder lock from closed or open guard.' },
  { id: 'wrist-lock', label: 'Wrist lock', category: 'arm-shoulder', note: 'Opportunistic joint snap from pins or guard control.' },

  // Leg locks
  { id: 'ankle-lock', label: 'Straight ankle lock', category: 'leg', note: 'Fundamental leg entanglement finish.' },
  { id: 'heel-hook', label: 'Heel hook', category: 'leg', note: 'General rotational knee lock in leg entanglements.' },
  { id: 'inside-heel-hook', label: 'Inside heel hook', category: 'leg', note: 'High-danger inside saddle heel hook.' },
  { id: 'outside-heel-hook', label: 'Outside heel hook', category: 'leg', note: 'Outside ashi rotational heel hook.' },
  { id: 'kneebar', label: 'Kneebar', category: 'leg', note: 'Straight knee hyperextension from leg entanglements.' },
  { id: 'toe-hold', label: 'Toe hold', category: 'leg', note: 'Figure-four ankle torque in leg entanglements.' },
  { id: 'calf-slicer', label: 'Calf slicer', category: 'leg', note: 'Rare compression lock from leg entanglements.' },
];

export const SUBMISSION_BY_ID: Record<SubmissionName, SubmissionCatalogEntry> = Object.fromEntries(
  SUBMISSION_CATALOG.map((entry) => [entry.id, entry])
) as Record<SubmissionName, SubmissionCatalogEntry>;

export function isValidSubmissionName(value: string): value is SubmissionName {
  return Object.prototype.hasOwnProperty.call(SUBMISSION_BY_ID, value);
}

/** Filters duplicates and unknown ids, capping at MAX_FAVORITE_SUBMISSIONS. */
export function sanitizeFavoriteSubmissions(input?: readonly string[] | null): SubmissionName[] {
  if (!input || input.length === 0) return [];
  const seen = new Set<SubmissionName>();
  const out: SubmissionName[] = [];
  for (const raw of input) {
    if (isValidSubmissionName(raw) && !seen.has(raw)) {
      seen.add(raw);
      out.push(raw);
      if (out.length >= MAX_FAVORITE_SUBMISSIONS) break;
    }
  }
  return out;
}

/** True when a submission is classified as a leg lock (for leg-entry scouting and AI hunting). */
export function isLegLockSubmission(name: SubmissionName): boolean {
  return SUBMISSION_BY_ID[name].category === 'leg';
}
