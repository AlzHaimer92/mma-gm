import { useState, type ReactNode } from 'react';
import {
  allocateForBackground,
  BACKGROUND_BY_ID,
  FIGHTING_BACKGROUNDS,
  signaturesForBackground,
  type FightingBackgroundId,
} from '@core/config/backgrounds';
import { BUILDS, BUILD_LIST } from '@core/config/builds';
import { PROMOTION_NAME } from '@core/config/branding';
import {
  availableCombosForBackground,
  COMBO_DISCIPLINE_LABEL,
  MAX_FAVORITE_COMBOS,
  sanitizeFavoriteCombos,
  type ComboDiscipline,
} from '@core/config/combos';
import {
  MAX_FAVORITE_SUBMISSIONS,
  sanitizeFavoriteSubmissions,
  SUBMISSION_CATALOG,
  SUBMISSION_CATEGORIES,
} from '@core/config/submissions';
import { DIVISIONS, DIVISION_BY_ID, type DivisionId } from '@core/config/divisions';
import type { SubmissionName } from '@core/types/fight';
import {
  MIN_REGIONAL_START_AGE,
  PRO_AGE,
  promotionsForCountry,
  REGIONAL_LEVELS,
  REGIONAL_PROMOTION_BY_ID,
} from '@core/config/regional';
import { bankForCountry, NAME_BANKS } from '@core/data/names';
import { clamp } from '@core/rng';
import { cleanNickname } from '@core/data/real-fighter';
import { STARTING_GYM_OPTIONS } from '@core/data/starting-gyms';
import { formatHeight } from '@core/types/common';
import { ovrDisplayed, RATING_KEYS, RATING_LONG_LABEL, type Ratings } from '@core/types/fighter';
import {
  PERSONALITY_TRAIT_DESC,
  PERSONALITY_TRAIT_LABEL,
  SELECTABLE_PERSONALITY_TRAITS,
  TRAIT_CONFLICTS,
  type PersonalityTrait,
} from '@core/types/identity';
import { MAIN_START_NEWCOMER_FLOOR } from '@core/world/debut';
import { CREATION_PRESETS } from '@core/world/generator';
import { presetAgeBounds, validateAllocation, type CreateFighterInput } from '@core/world/newgame';
import {
  deriveMovementStyle,
  deriveSubAttributes,
  fighterOvrDisplayed,
  MOVEMENT_STYLE_META,
  MOVEMENT_STYLES,
  SUB_ATTRIBUTE_DESC,
  SUB_ATTRIBUTE_GROUPS,
  SUB_ATTRIBUTE_KEYS,
  SUB_ATTRIBUTE_LABEL,
  type MovementStyle,
  type SubAttributeKey,
  type SubAttributes,
} from '@core/config/attributes';
import { Rating } from './components';

/** Complete editable state for one created fighter, shared by Fighter 1 and Fighter 2. */
export interface CreatedFighterDraft {
  presetKey: string;
  firstName: string;
  lastName: string;
  nickname: string;
  country: string;
  hometown: string;
  age: number;
  divisionId: DivisionId;
  build: keyof typeof BUILDS;
  heightIn: number;
  reachIn: number;
  walkingWeightLb: number;
  stance: 'orthodox' | 'southpaw' | 'switch';
  careerStart: 'main' | 'regional';
  regionalId: string;
  allocation: Ratings;
  fightingBackground: FightingBackgroundId;
  /** Tracks whether the user manually customized stat sliders since the last preset/background fill. */
  statsManuallyEdited?: boolean;
  personalityTraits: PersonalityTrait[];
  signatureTechniques: string[];
  /** Up to 4 favorite no-gi MMA submissions the fighter actively hunts when legally available. */
  favoriteSubmissions?: SubmissionName[];
  /** Up to 5 favorite discipline combos prioritized naturally in the fight engine. */
  favoriteCombos?: string[];
  startingGymKey: string;
  /** 14 detailed attributes (0 to 90), editable identically for Fighter 1 and Fighter 2. */
  subAttributes?: SubAttributes;
  /** Tracks whether the user manually customized the 14 detailed attributes. */
  subManuallyEdited?: boolean;
  /** Individualized movement style selector. */
  movementStyle?: MovementStyle;
  /** Permanent Pot cap chosen at creation (55 to 99). Never prevents aging decline. */
  fixedPot?: number | null;
}

function physicalsFor(divisionId: DivisionId, build: keyof typeof BUILDS) {
  const d = DIVISION_BY_ID[divisionId];
  const b = BUILDS[build];
  return {
    heightIn: Math.round(d.priors.heightIn.mean + b.heightOffset),
    reachIn: Math.round(d.priors.heightIn.mean + b.heightOffset + b.reachOverHeight),
    walkingWeightLb: Math.round(d.limitLb + d.typicalWalkAroundOverLb + b.walkAroundOffset),
  };
}

function traitsConflict(a: PersonalityTrait, b: PersonalityTrait): boolean {
  return TRAIT_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

/** Builds a fresh fighter creation draft with consistent division physicals and preset budget. */
export function createDefaultFighterDraft(overrides: Partial<CreatedFighterDraft> = {}): CreatedFighterDraft {
  const presetKey = overrides.presetKey ?? 'balanced-prospect';
  const preset = CREATION_PRESETS.find((p) => p.key === presetKey) ?? CREATION_PRESETS[0];
  const divisionId = overrides.divisionId ?? 'lightweight';
  const build = overrides.build ?? 'balanced';
  const physicals = physicalsFor(divisionId, build);
  const fightingBackground: FightingBackgroundId = overrides.fightingBackground ?? 'mma';

  const allocation = overrides.allocation ? { ...overrides.allocation } : allocateForBackground(fightingBackground, preset.points);
  const age = overrides.age ?? Math.round((preset.ageRange[0] + preset.ageRange[1]) / 2);
  const stance = overrides.stance ?? 'orthodox';
  const defaultSubs = deriveSubAttributes({
    id: `${overrides.firstName ?? 'Alex'}-${overrides.lastName ?? 'Vance'}`,
    ratings: allocation,
    fightingBackground,
    build,
    stance,
    ageAtSnapshot: age,
    reachIn: overrides.reachIn ?? physicals.reachIn,
    heightIn: overrides.heightIn ?? physicals.heightIn,
  });
  const defaultMove = deriveMovementStyle({
    id: `${overrides.firstName ?? 'Alex'}-${overrides.lastName ?? 'Vance'}`,
    ratings: allocation,
    fightingBackground,
    stance,
  });

  return {
    presetKey: preset.key,
    firstName: overrides.firstName ?? 'Alex',
    lastName: overrides.lastName ?? 'Vance',
    nickname: overrides.nickname ?? '',
    country: overrides.country ?? 'United States',
    hometown: overrides.hometown ?? '',
    age,
    divisionId,
    build,
    heightIn: overrides.heightIn ?? physicals.heightIn,
    reachIn: overrides.reachIn ?? physicals.reachIn,
    walkingWeightLb: overrides.walkingWeightLb ?? physicals.walkingWeightLb,
    stance,
    careerStart: overrides.careerStart ?? 'main',
    regionalId: overrides.regionalId ?? '',
    allocation,
    fightingBackground,
    statsManuallyEdited: overrides.statsManuallyEdited ?? false,
    personalityTraits: overrides.personalityTraits ? [...overrides.personalityTraits] : ['confident', 'disciplined'],
    signatureTechniques: overrides.signatureTechniques ? [...overrides.signatureTechniques] : [],
    favoriteSubmissions: sanitizeFavoriteSubmissions(overrides.favoriteSubmissions),
    favoriteCombos: sanitizeFavoriteCombos(overrides.favoriteCombos, fightingBackground),
    startingGymKey: overrides.startingGymKey ?? 'auto',
    subAttributes: overrides.subAttributes ? { ...overrides.subAttributes } : defaultSubs,
    subManuallyEdited: overrides.subManuallyEdited ?? false,
    movementStyle: overrides.movementStyle ?? defaultMove,
  };
}

/** Applies a division or build change and keeps physical defaults synchronized. */
export function updateDraftDivisionOrBuild(
  draft: CreatedFighterDraft,
  patch: { divisionId?: DivisionId; build?: keyof typeof BUILDS }
): CreatedFighterDraft {
  const divisionId = patch.divisionId ?? draft.divisionId;
  const build = patch.build ?? draft.build;
  return {
    ...draft,
    divisionId,
    build,
    ...physicalsFor(divisionId, build),
  };
}

/** Applies a preset change, resetting the point allocation and default age to the preset. */
export function updateDraftPreset(draft: CreatedFighterDraft, presetKey: string): CreatedFighterDraft {
  const preset = CREATION_PRESETS.find((p) => p.key === presetKey) ?? CREATION_PRESETS[0];
  return {
    ...draft,
    presetKey: preset.key,
    allocation: allocateForBackground(draft.fightingBackground ?? 'mma', preset.points),
    statsManuallyEdited: false,
    age: Math.round((preset.ageRange[0] + preset.ageRange[1]) / 2),
  };
}

/** Applies a fighting background change and optionally overwrites the six stat sliders. */
export function updateDraftBackground(
  draft: CreatedFighterDraft,
  bgId: FightingBackgroundId,
  overwriteStats: boolean
): CreatedFighterDraft {
  const preset = CREATION_PRESETS.find((p) => p.key === draft.presetKey) ?? CREATION_PRESETS[0];
  const validSigs = new Set(signaturesForBackground(bgId).map((s) => s.id));
  const nextAllocation = overwriteStats ? allocateForBackground(bgId, preset.points) : { ...draft.allocation };
  const nextMove = deriveMovementStyle({
    id: `${draft.firstName}-${draft.lastName}`,
    ratings: nextAllocation,
    fightingBackground: bgId,
    stance: draft.stance,
  });
  return {
    ...draft,
    fightingBackground: bgId,
    allocation: nextAllocation,
    movementStyle: nextMove,
    statsManuallyEdited: overwriteStats ? false : draft.statsManuallyEdited,
    signatureTechniques: (draft.signatureTechniques ?? []).filter((id) => validSigs.has(id)),
    favoriteCombos: sanitizeFavoriteCombos(draft.favoriteCombos, bgId),
  };
}

/** Shared validation and derived values for a created fighter draft. */
export function validateCreatedFighterDraft(draft: CreatedFighterDraft) {
  const preset = CREATION_PRESETS.find((p) => p.key === draft.presetKey) ?? CREATION_PRESETS[0];
  const regionalChoices = promotionsForCountry(draft.country, bankForCountry(draft.country)?.region ?? null);
  const regionalPromotion = REGIONAL_PROMOTION_BY_ID[draft.regionalId] ?? regionalChoices[0];
  const [presetMinAge, presetMaxAge] = presetAgeBounds(preset);
  const startMinAge = draft.careerStart === 'regional' ? MIN_REGIONAL_START_AGE : PRO_AGE;
  const minAge = Math.max(startMinAge, presetMinAge);
  const maxAge = presetMaxAge;
  const ageValid = Number.isFinite(draft.age) && draft.age >= minAge && draft.age <= maxAge;
  const physicalsValid = [draft.heightIn, draft.reachIn, draft.walkingWeightLb].every((v) => Number.isFinite(v) && v > 0);
  const weightDivision = DIVISION_BY_ID[draft.divisionId];
  const minWalkLb = weightDivision.floorLb;
  const maxWalkLb = weightDivision.limitLb + 45;
  const walkingWeightValid = !Number.isFinite(draft.walkingWeightLb) || (draft.walkingWeightLb >= minWalkLb && draft.walkingWeightLb <= maxWalkLb);
  const allocationValidation = validateAllocation(draft.allocation, preset.points);
  const effectiveSubs =
    draft.subAttributes ??
    deriveSubAttributes({
      id: `${draft.firstName}-${draft.lastName}`,
      ratings: draft.allocation,
      fightingBackground: draft.fightingBackground,
      build: draft.build,
      stance: draft.stance,
      ageAtSnapshot: draft.age,
      reachIn: draft.reachIn,
      heightIn: draft.heightIn,
    });
  const createdOvr = fighterOvrDisplayed({
    id: `${draft.firstName}-${draft.lastName}`,
    ratings: draft.allocation,
    subAttributes: effectiveSubs,
    fightingBackground: draft.fightingBackground,
    build: draft.build,
    stance: draft.stance,
  });
  void ovrDisplayed;
  const hasName = draft.firstName.trim() !== '' && draft.lastName.trim() !== '';
  const traitsCount = (draft.personalityTraits ?? []).length;
  const traitsValid = traitsCount >= 1 && traitsCount <= 3;

  return {
    preset,
    regionalChoices,
    regionalPromotion,
    presetMinAge,
    presetMaxAge,
    minAge,
    maxAge,
    ageValid,
    physicalsValid,
    weightDivision,
    minWalkLb,
    maxWalkLb,
    walkingWeightValid,
    validation: allocationValidation,
    createdOvr,
    hasName,
    traitsValid,
    ok: allocationValidation.ok && ageValid && physicalsValid && walkingWeightValid && hasName && traitsValid,
  };
}

/** Converts a UI draft into the core CreateFighterInput structure. */
export function toCreateFighterInput(draft: CreatedFighterDraft, gymId: string | null = null): CreateFighterInput {
  const preset = CREATION_PRESETS.find((p) => p.key === draft.presetKey) ?? CREATION_PRESETS[0];
  const chosenGym = gymId ?? (draft.startingGymKey && draft.startingGymKey !== 'auto' ? draft.startingGymKey : null);
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    nickname: cleanNickname(draft.nickname.trim()),
    country: draft.country,
    hometown: draft.hometown.trim() || null,
    age: draft.age,
    heightIn: draft.heightIn,
    walkingWeightLb: draft.walkingWeightLb,
    divisionId: draft.divisionId,
    build: draft.build,
    reachIn: draft.reachIn,
    stance: draft.stance,
    gymId: chosenGym,
    presetKey: preset.key,
    allocation: { ...draft.allocation },
    startingRecord: { ...preset.startingRecord },
    fightingBackground: draft.fightingBackground,
    personalityTraits: (draft.personalityTraits ?? []).slice(0, 3),
    signatureTechniques: (draft.signatureTechniques ?? []).slice(0, 3),
    favoriteSubmissions: sanitizeFavoriteSubmissions(draft.favoriteSubmissions),
    favoriteCombos: sanitizeFavoriteCombos(draft.favoriteCombos, draft.fightingBackground),
    subAttributes: draft.subAttributes ? { ...draft.subAttributes } : undefined,
    movementStyle: draft.movementStyle,
    fixedPot: typeof draft.fixedPot === 'number' && Number.isFinite(draft.fixedPot) ? draft.fixedPot : null,
  };
}

export interface CreateFighterFormProps {
  draft: CreatedFighterDraft;
  onChange: (next: CreatedFighterDraft) => void;
  /** Allow starting on a regional circuit (default true). */
  allowRegional?: boolean;
  /** Optional extra controls rendered under Career start (e.g. shared gym checkbox). */
  extraOptions?: ReactNode;
  /** Optional heading prefix for accessibility when multiple forms appear together. */
  headingLabel?: string;
}

/**
 * Full shared Create a Fighter form used identically by both Player Fighter 1 and Player Fighter 2.
 */
export function CreateFighterForm({
  draft,
  onChange,
  allowRegional = true,
  extraOptions,
  headingLabel,
}: CreateFighterFormProps) {
  const [pendingBg, setPendingBg] = useState<FightingBackgroundId | null>(null);
  const [showDetailedAttrs, setShowDetailedAttrs] = useState(false);
  const state = validateCreatedFighterDraft(draft);
  const {
    preset,
    regionalChoices,
    regionalPromotion,
    presetMinAge,
    minAge,
    maxAge,
    ageValid,
    physicalsValid,
    weightDivision,
    minWalkLb,
    maxWalkLb,
    walkingWeightValid,
    validation,
    createdOvr,
    traitsValid,
  } = state;

  const set = <K extends keyof CreatedFighterDraft>(key: K, value: CreatedFighterDraft[K]) => {
    onChange({ ...draft, [key]: value });
  };

  const bgDef = BACKGROUND_BY_ID[draft.fightingBackground] ?? BACKGROUND_BY_ID.mma;
  const availableSigs = signaturesForBackground(draft.fightingBackground);
  const selectedGym = STARTING_GYM_OPTIONS.find((g) => g.key === draft.startingGymKey) ?? STARTING_GYM_OPTIONS[0];

  const handleBackgroundChange = (nextBg: FightingBackgroundId) => {
    if (nextBg === draft.fightingBackground) return;
    if (draft.statsManuallyEdited) {
      setPendingBg(nextBg);
      return;
    }
    onChange(updateDraftBackground(draft, nextBg, true));
  };

  const toggleTrait = (trait: PersonalityTrait) => {
    const current = draft.personalityTraits ?? [];
    if (current.includes(trait)) {
      if (current.length <= 1) return;
      set('personalityTraits', current.filter((t) => t !== trait));
      return;
    }
    if (current.length >= 3) return;
    if (current.some((t) => traitsConflict(t, trait))) return;
    set('personalityTraits', [...current, trait]);
  };

  const toggleSignature = (sigId: string) => {
    const current = draft.signatureTechniques ?? [];
    if (current.includes(sigId)) {
      set('signatureTechniques', current.filter((id) => id !== sigId));
      return;
    }
    if (current.length >= 3) return;
    set('signatureTechniques', [...current, sigId]);
  };

  const toggleFavoriteSubmission = (subId: SubmissionName) => {
    const current = draft.favoriteSubmissions ?? [];
    if (current.includes(subId)) {
      set('favoriteSubmissions', current.filter((id) => id !== subId));
      return;
    }
    if (current.length >= MAX_FAVORITE_SUBMISSIONS) return;
    set('favoriteSubmissions', [...current, subId]);
  };

  const availableCombos = availableCombosForBackground(draft.fightingBackground);
  const toggleFavoriteCombo = (comboId: string) => {
    const current = draft.favoriteCombos ?? [];
    if (current.includes(comboId)) {
      set('favoriteCombos', current.filter((id) => id !== comboId));
      return;
    }
    if (current.length >= MAX_FAVORITE_COMBOS) return;
    set('favoriteCombos', [...current, comboId]);
  };

  return (
    <div style={{ padding: 9 }} aria-label={headingLabel}>
      <div className="grid c2">
        <div>
          <div className="field">
            <label>Preset</label>
            <select value={draft.presetKey} onChange={(e) => onChange(updateDraftPreset(draft, e.target.value))}>
              {CREATION_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="small dim">{preset.description}</span>
          </div>
          <div className="field">
            <label>Fighting background</label>
            <select
              value={draft.fightingBackground}
              onChange={(e) => handleBackgroundChange(e.target.value as FightingBackgroundId)}
            >
              {FIGHTING_BACKGROUNDS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
            <span className="small dim">{bgDef.description}</span>
          </div>
          {pendingBg && (
            <div className="panel mt" style={{ padding: 8, borderColor: 'var(--warn, #d99b26)' }}>
              <p className="small">
                Overwrite your custom rating allocation with the {BACKGROUND_BY_ID[pendingBg].label} starting template?
                This uses the exact same {preset.points}-point budget.
              </p>
              <div className="row tight mt">
                <button
                  type="button"
                  className="small primary"
                  onClick={() => {
                    onChange(updateDraftBackground(draft, pendingBg, true));
                    setPendingBg(null);
                  }}
                >
                  Apply template
                </button>
                <button
                  type="button"
                  className="small"
                  onClick={() => {
                    onChange(updateDraftBackground(draft, pendingBg, false));
                    setPendingBg(null);
                  }}
                >
                  Keep my stats
                </button>
                <button type="button" className="small" onClick={() => setPendingBg(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>First name</label>
              <input type="text" value={draft.firstName} onChange={(e) => set('firstName', e.target.value)} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Last name</label>
              <input type="text" value={draft.lastName} onChange={(e) => set('lastName', e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Nickname, optional</label>
            <input type="text" value={draft.nickname} onChange={(e) => set('nickname', e.target.value)} />
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Country</label>
              <select value={draft.country} onChange={(e) => set('country', e.target.value)}>
                {NAME_BANKS.map((b) => (
                  <option key={b.code} value={b.country}>
                    {b.country}
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Hometown, optional</label>
              <input type="text" value={draft.hometown} onChange={(e) => set('hometown', e.target.value)} />
            </div>
          </div>
          <p className="small faint">
            Country and background never grant extra skill points. Background shapes the starting distribution, initial
            tactics, compatible coaches and available signature techniques.
          </p>
        </div>

        <div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Division</label>
              <select
                value={draft.divisionId}
                onChange={(e) => onChange(updateDraftDivisionOrBuild(draft, { divisionId: e.target.value as DivisionId }))}
              >
                {DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.limitLb} lb)
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ width: 90 }}>
              <label>Age</label>
              <input
                type="number"
                inputMode="numeric"
                value={Number.isFinite(draft.age) ? draft.age : ''}
                min={minAge}
                max={maxAge}
                onChange={(e) => set('age', e.target.value === '' ? NaN : Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field">
            <label>Build</label>
            <select
              value={draft.build}
              onChange={(e) => onChange(updateDraftDivisionOrBuild(draft, { build: e.target.value as keyof typeof BUILDS }))}
            >
              {BUILD_LIST.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
            <span className="small dim">{BUILDS[draft.build].description}</span>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Height ({formatHeight(draft.heightIn)})</label>
              <input
                type="number"
                value={Number.isFinite(draft.heightIn) ? draft.heightIn : ''}
                min={58}
                max={84}
                onChange={(e) => set('heightIn', e.target.value === '' ? NaN : Number(e.target.value))}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Reach in inches</label>
              <input
                type="number"
                value={Number.isFinite(draft.reachIn) ? draft.reachIn : ''}
                min={58}
                max={90}
                onChange={(e) => set('reachIn', e.target.value === '' ? NaN : Number(e.target.value))}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Walking weight</label>
              <input
                type="number"
                value={Number.isFinite(draft.walkingWeightLb) ? draft.walkingWeightLb : ''}
                min={minWalkLb}
                max={maxWalkLb}
                onChange={(e) => set('walkingWeightLb', e.target.value === '' ? NaN : Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field">
            <label>Stance</label>
            <select value={draft.stance} onChange={(e) => set('stance', e.target.value as CreatedFighterDraft['stance'])}>
              <option value="orthodox">Orthodox</option>
              <option value="southpaw">Southpaw</option>
              <option value="switch">Switch</option>
            </select>
          </div>
          <div className="field">
            <label>
              Permanent Pot cap ({draft.fixedPot ?? Math.max(createdOvr + 12, 78)})
            </label>
            <input
              type="range"
              min={Math.max(45, createdOvr)}
              max={99}
              step={1}
              value={clamp(draft.fixedPot ?? Math.max(createdOvr + 12, 78), Math.max(45, createdOvr), 99)}
              onChange={(e) => set('fixedPot', Number(e.target.value))}
            />
            <span className="small dim">
              Permanent career Pot ceiling. Never changes later, does not guarantee reaching it, and does not stop aging decline.
            </span>
          </div>
          <div className="field">
            <label>Starting gym</label>
            <select value={draft.startingGymKey} onChange={(e) => set('startingGymKey', e.target.value)}>
              {STARTING_GYM_OPTIONS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.key === 'auto' ? g.name : `${g.name} (${g.city}, ${g.country})`}
                </option>
              ))}
            </select>
            <span className="small dim">
              {selectedGym.disciplines} | Coaches: {selectedGym.coaches}
            </span>
            <span className="small faint">{selectedGym.strengths}</span>
          </div>
        </div>
      </div>

      <h3 className="mt">Personality traits ({(draft.personalityTraits ?? []).length} / 3)</h3>
      <p className="small dim">
        Choose 1 to 3 traits. Traits never add rating points; they shape interviews, press conferences, messages,
        faceoffs, relationships, tactical risk and public fame. Traits evolve slowly from career events.
      </p>
      <div className="row tight" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        {SELECTABLE_PERSONALITY_TRAITS.map((trait) => {
          const active = (draft.personalityTraits ?? []).includes(trait);
          const blocked = !active && ((draft.personalityTraits ?? []).length >= 3 || (draft.personalityTraits ?? []).some((t) => traitsConflict(t, trait)));
          return (
            <button
              key={trait}
              type="button"
              className={active ? 'small primary' : 'small'}
              disabled={blocked}
              title={PERSONALITY_TRAIT_DESC[trait]}
              onClick={() => toggleTrait(trait)}
            >
              {PERSONALITY_TRAIT_LABEL[trait]}
            </button>
          );
        })}
      </div>
      {!traitsValid && <p className="small bad">Select between 1 and 3 personality traits.</p>}

      <h3 className="mt">Signature techniques ({(draft.signatureTechniques ?? []).length} / 3)</h3>
      <p className="small dim">
        Select up to 3 techniques from your {bgDef.label} background. Signatures provide a realistic +7% to +10%
        relative efficiency edge only in valid positions and setups. All other techniques remain learnable during your career.
      </p>
      <div className="grid c2" style={{ gap: 6, marginTop: 6 }}>
        {availableSigs.map((sig) => {
          const active = (draft.signatureTechniques ?? []).includes(sig.id);
          const disabled = !active && (draft.signatureTechniques ?? []).length >= 3;
          return (
            <button
              key={sig.id}
              type="button"
              className={active ? 'small primary' : 'small'}
              style={{ textAlign: 'left', padding: '6px 8px' }}
              disabled={disabled}
              onClick={() => toggleSignature(sig.id)}
            >
              <strong>{sig.label}</strong> <span className="dim">({sig.category})</span>
              <div className="small faint">{sig.description}</div>
            </button>
          );
        })}
      </div>

      <h3 className="mt">
        Favorite submissions ({(draft.favoriteSubmissions ?? []).length} / {MAX_FAVORITE_SUBMISSIONS})
      </h3>
      <p className="small dim">
        Choose up to {MAX_FAVORITE_SUBMISSIONS} no-gi MMA submissions this fighter prefers to hunt when a valid
        position and setup arise. Favorites raise attempt priority, not automatic success.
      </p>
      {SUBMISSION_CATEGORIES.map((cat) => {
        const items = SUBMISSION_CATALOG.filter((s) => s.category === cat.id);
        return (
          <div key={cat.id} className="mt">
            <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
              {cat.label}
            </div>
            <div className="row tight" style={{ flexWrap: 'wrap', gap: 5 }}>
              {items.map((sub) => {
                const active = (draft.favoriteSubmissions ?? []).includes(sub.id);
                const disabled = !active && (draft.favoriteSubmissions ?? []).length >= MAX_FAVORITE_SUBMISSIONS;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    className={active ? 'small primary' : 'small'}
                    disabled={disabled}
                    title={sub.note}
                    onClick={() => toggleFavoriteSubmission(sub.id)}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <h3 className="mt">
        Favorite combos ({(draft.favoriteCombos ?? []).length} / {MAX_FAVORITE_COMBOS})
      </h3>
      <p className="small dim">
        Choose up to {MAX_FAVORITE_COMBOS} combinations suited to your {bgDef.label} background. Favorite combos
        increase natural tendency during valid ranges and positions without forcing spam or automatic success.
      </p>
      {(['boxing', 'kickboxing-muay-thai', 'jkd', 'mma', 'grappling-bjj'] as ComboDiscipline[]).map((disc) => {
        const items = availableCombos.filter((c) => c.discipline === disc);
        if (items.length === 0) return null;
        return (
          <div key={disc} className="mt">
            <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
              {COMBO_DISCIPLINE_LABEL[disc]}
            </div>
            <div className="row tight" style={{ flexWrap: 'wrap', gap: 5 }}>
              {items.map((combo) => {
                const active = (draft.favoriteCombos ?? []).includes(combo.id);
                const disabled = !active && (draft.favoriteCombos ?? []).length >= MAX_FAVORITE_COMBOS;
                return (
                  <button
                    key={combo.id}
                    type="button"
                    className={active ? 'small primary' : 'small'}
                    disabled={disabled}
                    title={combo.description}
                    onClick={() => toggleFavoriteCombo(combo.id)}
                  >
                    {combo.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <h3 className="mt">Career start</h3>
      <div className="row tight mb">
        <button
          type="button"
          className={draft.careerStart === 'main' ? 'primary small' : 'small'}
          onClick={() => set('careerStart', 'main')}
        >
          Signed to {PROMOTION_NAME}
        </button>
        {allowRegional && (
          <button
            type="button"
            className={draft.careerStart === 'regional' ? 'primary small' : 'small'}
            onClick={() => set('careerStart', 'regional')}
          >
            Regional circuit
          </button>
        )}
      </div>
      {allowRegional && draft.careerStart === 'regional' ? (
        <div className="field">
          <label>Regional promotion</label>
          <select value={regionalPromotion?.id ?? ''} onChange={(e) => set('regionalId', e.target.value)}>
            {regionalChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.featured ? '★ ' : ''}
                {p.name} ({p.abbreviation}), {p.country}, {REGIONAL_LEVELS[p.level].label.toLowerCase()}
              </option>
            ))}
          </select>
          {regionalPromotion && <span className="small dim">{regionalPromotion.blurb}</span>}
          <p className="small faint">
            Fight on regional cards, climb the {regionalPromotion?.abbreviation} rankings and win the belt. {PROMOTION_NAME}{' '}
            calls up fighters on their record, their regional standing and their ability, and sometimes invites them to a
            DWCS / Proving Ground tryout or TUF season. Start as young as {MIN_REGIONAL_START_AGE}: bouts before {PRO_AGE} are amateur,
            and the starting record becomes the amateur record.
          </p>
        </div>
      ) : (
        <p className="small faint">
          The career starts on the {PROMOTION_NAME} roster with a four fight deal, from {PRO_AGE}.
        </p>
      )}
      {draft.careerStart === 'main' && createdOvr < MAIN_START_NEWCOMER_FLOOR && (
        <p className="small warn">
          At Ovr {createdOvr} this fighter is below even the newest names on the {PROMOTION_NAME} roster, who start at
          about Ovr {MAIN_START_NEWCOMER_FLOOR}. The regional circuit is the better start: it builds the fighter up
          against their own level before the call up.
        </p>
      )}
      {!ageValid && (
        <p className="small bad">
          Age must be {minAge} to {maxAge} for a {preset.label.toLowerCase()}
          {draft.careerStart === 'main' && presetMinAge < PRO_AGE ? '. Start on the regional circuit to begin younger' : ''}.
        </p>
      )}
      {!physicalsValid && <p className="small bad">Height, reach and walking weight all need a value.</p>}
      {!walkingWeightValid && (
        <p className="small bad">
          Walking weight must be {minWalkLb} to {maxWalkLb} lb for {weightDivision.name}.
        </p>
      )}

      {extraOptions}

      <h3 className="mt">Rating allocation</h3>
      <p className="small dim">
        Budget {preset.points} points across the six core ratings. Style-weighted Ovr combines all 20 attributes (6 core + 14 detailed).{' '}
        {validation.message}
      </p>
      {RATING_KEYS.map((k) => (
        <div className="allocation-row" key={k}>
          <label>{RATING_LONG_LABEL[k]}</label>
          <input
            type="range"
            min={15}
            max={90}
            value={draft.allocation[k]}
            onChange={(e) => {
              const nextAlloc = { ...draft.allocation, [k]: Number(e.target.value) };
              onChange({
                ...draft,
                statsManuallyEdited: true,
                allocation: nextAlloc,
                subAttributes: draft.subManuallyEdited
                  ? draft.subAttributes
                  : deriveSubAttributes({
                      id: `${draft.firstName}-${draft.lastName}`,
                      ratings: nextAlloc,
                      fightingBackground: draft.fightingBackground,
                      build: draft.build,
                      stance: draft.stance,
                      ageAtSnapshot: draft.age,
                      reachIn: draft.reachIn,
                      heightIn: draft.heightIn,
                    }),
              });
            }}
          />
          <span className="num mono">{draft.allocation[k]}</span>
          <Rating value={draft.allocation[k]} />
        </div>
      ))}
      <div className="row mt">
        <strong>Ovr {createdOvr}</strong>
        <span className={validation.ok ? 'dim' : 'bad'}>
          {validation.used} of {preset.points} points used
        </span>
      </div>

      <h3 className="mt">Movement style</h3>
      <div className="field">
        <label>Primary footwork & ringcraft style</label>
        <select
          value={draft.movementStyle ?? 'lateral-mover'}
          onChange={(e) => set('movementStyle', e.target.value as MovementStyle)}
        >
          {MOVEMENT_STYLES.map((ms) => (
            <option key={ms} value={ms}>
              {MOVEMENT_STYLE_META[ms].label}
            </option>
          ))}
        </select>
        <span className="small dim">
          {MOVEMENT_STYLE_META[draft.movementStyle ?? 'lateral-mover'].description}
        </span>
      </div>

      <div className="row mt" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>Detailed Attributes ({SUB_ATTRIBUTE_KEYS.length})</h3>
        <div className="row tight">
          <button
            type="button"
            className="small"
            onClick={() => {
              const autoSubs = deriveSubAttributes({
                id: `${draft.firstName}-${draft.lastName}`,
                ratings: draft.allocation,
                fightingBackground: draft.fightingBackground,
                build: draft.build,
                stance: draft.stance,
                ageAtSnapshot: draft.age,
                reachIn: draft.reachIn,
                heightIn: draft.heightIn,
              });
              onChange({ ...draft, subAttributes: autoSubs, subManuallyEdited: false });
            }}
          >
            Auto-fill from background
          </button>
          <button
            type="button"
            className="small"
            onClick={() => setShowDetailedAttrs((v) => !v)}
          >
            {showDetailedAttrs ? 'Hide attributes' : 'Edit attributes'}
          </button>
        </div>
      </div>
      <p className="small dim">
        These 14 attributes shape speed, accuracy, fight IQ, timing, grappling depth, and defense separately from the 6 core ratings (0 to 90 scale).
      </p>
      {showDetailedAttrs && (() => {
        const currentSubs =
          draft.subAttributes ??
          deriveSubAttributes({
            id: `${draft.firstName}-${draft.lastName}`,
            ratings: draft.allocation,
            fightingBackground: draft.fightingBackground,
            build: draft.build,
            stance: draft.stance,
            ageAtSnapshot: draft.age,
            reachIn: draft.reachIn,
            heightIn: draft.heightIn,
          });
        const updateSub = (k: SubAttributeKey, val: number) => {
          onChange({
            ...draft,
            subManuallyEdited: true,
            subAttributes: { ...currentSubs, [k]: Math.max(0, Math.min(90, Math.round(val))) },
          });
        };
        return (
          <div className="grid c2 mt" style={{ gap: 10 }}>
            {SUB_ATTRIBUTE_GROUPS.map((group) => (
              <div className="panel" key={group.key} style={{ padding: 8 }}>
                <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                  {group.label}
                </div>
                {group.keys.map((k) => (
                  <div className="allocation-row" key={k} title={SUB_ATTRIBUTE_DESC[k]}>
                    <label>{SUB_ATTRIBUTE_LABEL[k]}</label>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      value={currentSubs[k]}
                      onChange={(e) => updateSub(k, Number(e.target.value))}
                    />
                    <span className="num mono">{currentSubs[k]}</span>
                    <Rating value={currentSubs[k]} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}
