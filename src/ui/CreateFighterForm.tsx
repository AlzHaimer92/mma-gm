import type { ReactNode } from 'react';
import { BUILDS, BUILD_LIST } from '@core/config/builds';
import { PROMOTION_NAME } from '@core/config/branding';
import { DIVISIONS, DIVISION_BY_ID, type DivisionId } from '@core/config/divisions';
import {
  MIN_REGIONAL_START_AGE,
  PRO_AGE,
  promotionsForCountry,
  REGIONAL_LEVELS,
  REGIONAL_PROMOTION_BY_ID,
} from '@core/config/regional';
import { bankForCountry, NAME_BANKS } from '@core/data/names';
import { cleanNickname } from '@core/data/real-fighter';
import { formatHeight } from '@core/types/common';
import { ovrDisplayed, RATING_KEYS, RATING_LONG_LABEL, type Ratings } from '@core/types/fighter';
import { MAIN_START_NEWCOMER_FLOOR } from '@core/world/debut';
import { CREATION_PRESETS } from '@core/world/generator';
import { presetAgeBounds, validateAllocation, type CreateFighterInput } from '@core/world/newgame';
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
}

function evenAllocation(points: number): Ratings {
  const even = Math.floor(points / 6);
  return {
    striking: even,
    grappling: even,
    wrestling: even,
    submissions: even,
    cardio: even,
    durability: even,
  };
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

/** Builds a fresh fighter creation draft with consistent division physicals and preset budget. */
export function createDefaultFighterDraft(overrides: Partial<CreatedFighterDraft> = {}): CreatedFighterDraft {
  const presetKey = overrides.presetKey ?? 'balanced-prospect';
  const preset = CREATION_PRESETS.find((p) => p.key === presetKey) ?? CREATION_PRESETS[0];
  const divisionId = overrides.divisionId ?? 'lightweight';
  const build = overrides.build ?? 'balanced';
  const physicals = physicalsFor(divisionId, build);

  return {
    presetKey: preset.key,
    firstName: overrides.firstName ?? 'Alex',
    lastName: overrides.lastName ?? 'Vance',
    nickname: overrides.nickname ?? '',
    country: overrides.country ?? 'United States',
    hometown: overrides.hometown ?? '',
    age: overrides.age ?? Math.round((preset.ageRange[0] + preset.ageRange[1]) / 2),
    divisionId,
    build,
    heightIn: overrides.heightIn ?? physicals.heightIn,
    reachIn: overrides.reachIn ?? physicals.reachIn,
    walkingWeightLb: overrides.walkingWeightLb ?? physicals.walkingWeightLb,
    stance: overrides.stance ?? 'orthodox',
    careerStart: overrides.careerStart ?? 'main',
    regionalId: overrides.regionalId ?? '',
    allocation: overrides.allocation ? { ...overrides.allocation } : evenAllocation(preset.points),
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
    allocation: evenAllocation(preset.points),
    age: Math.round((preset.ageRange[0] + preset.ageRange[1]) / 2),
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
  const createdOvr = ovrDisplayed(draft.allocation);
  const hasName = draft.firstName.trim() !== '' && draft.lastName.trim() !== '';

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
    ok: allocationValidation.ok && ageValid && physicalsValid && walkingWeightValid && hasName,
  };
}

/** Converts a UI draft into the core CreateFighterInput structure. */
export function toCreateFighterInput(draft: CreatedFighterDraft, gymId: string | null = null): CreateFighterInput {
  const preset = CREATION_PRESETS.find((p) => p.key === draft.presetKey) ?? CREATION_PRESETS[0];
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    // Players tend to type the quotes themselves, and the interface adds its own.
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
    gymId,
    presetKey: preset.key,
    allocation: { ...draft.allocation },
    startingRecord: { ...preset.startingRecord },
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
  } = state;

  const set = <K extends keyof CreatedFighterDraft>(key: K, value: CreatedFighterDraft[K]) => {
    onChange({ ...draft, [key]: value });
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
            Country never grants a skill or physical bonus. It affects naming, home market popularity, travel distance
            and which regional gyms are nearby.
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
        </div>
      </div>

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
            Proving Ground tryout first. Start as young as {MIN_REGIONAL_START_AGE}: bouts before {PRO_AGE} are amateur,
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
        Budget {preset.points} points across the six ratings. Ovr is the plain mean of the six and is never weighted.{' '}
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
            onChange={(e) => set('allocation', { ...draft.allocation, [k]: Number(e.target.value) })}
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
    </div>
  );
}
