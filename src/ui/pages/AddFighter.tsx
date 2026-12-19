import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BUILDS, BUILD_LIST } from '@core/config/builds';
import { DIVISIONS, DIVISION_BY_ID, type DivisionId } from '@core/config/divisions';
import { NAME_BANKS, bankForCountry } from '@core/data/names';
import { cleanNickname } from '@core/data/real-fighter';
import { MIN_REGIONAL_START_AGE, PRO_AGE, promotionsForCountry, REGIONAL_PROMOTION_BY_ID } from '@core/config/regional';
import { PROMOTION_NAME } from '@core/config/branding';
import { ovrDisplayed, RATING_KEYS, RATING_LONG_LABEL, type Ratings } from '@core/types/fighter';
import { CREATION_PRESETS } from '@core/world/generator';
import { buildCreatedFighter, presetAgeBounds, validateAllocation } from '@core/world/newgame';
import { addSecondPlayerFighter, canAddSecondPlayerFighter, getPlayerFighterIds, MAX_PLAYER_FIGHTERS } from '@core/world/player-roster';
import { useGame } from '../store';
import { Notice, Panel } from '../components';

/**
 * Allows adding a second independent player-controlled fighter to an existing Create a Fighter save.
 * Strictly enforces MAX_PLAYER_FIGHTERS = 2.
 */
export function AddFighterPage() {
  const save = useGame((s) => s.save)!;
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const navigate = useNavigate();

  const existingIds = getPlayerFighterIds(save);
  const firstFighter = existingIds[0] ? save.fighters[existingIds[0]] : null;
  const allowed = canAddSecondPlayerFighter(save);

  const [presetKey, setPresetKey] = useState('balanced-prospect');
  const preset = CREATION_PRESETS.find((p) => p.key === presetKey)!;
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nickname, setNickname] = useState('');
  const [country, setCountry] = useState(firstFighter?.country ?? 'United States');
  const [hometown, setHometown] = useState('');
  const [age, setAge] = useState(23);
  const [divisionId, setDivisionId] = useState<DivisionId>(firstFighter?.divisionId === 'lightweight' ? 'welterweight' : 'lightweight');
  const [build, setBuild] = useState<keyof typeof BUILDS>('balanced');
  const [heightIn, setHeightIn] = useState(71);
  const [reachIn, setReachIn] = useState(73);
  const [walkingWeightLb, setWalkingWeightLb] = useState(188);
  const [stance, setStance] = useState<'orthodox' | 'southpaw' | 'switch'>('orthodox');
  const [careerStart, setCareerStart] = useState<'main' | 'regional'>('main');
  const regionalChoices = useMemo(() => promotionsForCountry(country, bankForCountry(country)?.region ?? null), [country]);
  const [regionalId, setRegionalId] = useState('');
  const regionalPromotion = REGIONAL_PROMOTION_BY_ID[regionalId] ?? regionalChoices[0];
  const [shareGym, setShareGym] = useState(Boolean(firstFighter?.gymId));
  const [error, setError] = useState<string | null>(null);

  const [allocation, setAllocation] = useState<Ratings>(() => {
    const even = Math.floor(preset.points / 6);
    return { striking: even, grappling: even, wrestling: even, submissions: even, cardio: even, durability: even };
  });

  useEffect(() => {
    const d = DIVISION_BY_ID[divisionId];
    const b = BUILDS[build];
    setHeightIn(Math.round(d.priors.heightIn.mean + b.heightOffset));
    setReachIn(Math.round(d.priors.heightIn.mean + b.heightOffset + b.reachOverHeight));
    setWalkingWeightLb(Math.round(d.limitLb + d.typicalWalkAroundOverLb + b.walkAroundOffset));
  }, [divisionId, build]);

  useEffect(() => {
    const even = Math.floor(preset.points / 6);
    setAllocation({ striking: even, grappling: even, wrestling: even, submissions: even, cardio: even, durability: even });
    setAge(Math.round((preset.ageRange[0] + preset.ageRange[1]) / 2));
  }, [presetKey, preset.points, preset.ageRange]);

  const [presetMinAge, presetMaxAge] = presetAgeBounds(preset);
  const startMinAge = careerStart === 'regional' ? MIN_REGIONAL_START_AGE : PRO_AGE;
  const minAge = Math.max(startMinAge, presetMinAge);
  const ageValid = Number.isFinite(age) && age >= minAge && age <= presetMaxAge;
  const validation = validateAllocation(allocation, preset.points);
  const createdOvr = ovrDisplayed(allocation);

  if (!allowed) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Two-fighter roster full</h1>
          <span className="sub">Maximum of {MAX_PLAYER_FIGHTERS} fighters per career save</span>
        </div>
        <Notice kind="warn">
          This save already has {existingIds.length} controlled fighter{existingIds.length === 1 ? '' : 's'}. You can switch between them from the top bar.
        </Notice>
        <p className="mt">
          <Link to="/dashboard">Back to dashboard</Link>
        </p>
      </div>
    );
  }

  const canSubmit = validation.ok && ageValid && firstName.trim() !== '' && lastName.trim() !== '';

  const submit = () => {
    setError(null);
    const fighter = buildCreatedFighter(
      {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        nickname: cleanNickname(nickname.trim()),
        country,
        hometown: hometown.trim() || null,
        age,
        heightIn,
        walkingWeightLb,
        divisionId,
        build,
        reachIn,
        stance,
        gymId: shareGym && firstFighter?.gymId ? firstFighter.gymId : null,
        presetKey,
        allocation,
        startingRecord: preset.startingRecord,
      },
      (save.seed ^ 0x9e3779b9) >>> 0,
      save.date
    );
    const result = mutate((s) =>
      addSecondPlayerFighter(s, fighter, {
        gymId: shareGym && firstFighter?.gymId ? firstFighter.gymId : null,
        regionalPromotionId: careerStart === 'regional' && s.regional ? regionalPromotion?.id ?? null : null,
        makeActive: true,
      })
    );
    if (!result || !result.ok) {
      setError(result?.reason ?? 'Could not add second fighter.');
      return;
    }
    showToast(`${fighter.name} added to your career roster.`, 'good');
    navigate('/dashboard');
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Add second fighter</h1>
        <span className="sub">
          Both fighters share this world with independent contracts, records, and careers (max {MAX_PLAYER_FIGHTERS}).
        </span>
      </div>

      {error && <Notice kind="bad">{error}</Notice>}

      <Panel title="Identity and starting path">
        <div className="grid c3">
          <div className="field">
            <label>First name</label>
            <input type="text" value={firstName} placeholder="e.g. Marcus" onChange={(e) => setFirstName(e.target.value)} />
          </div>
          <div className="field">
            <label>Last name</label>
            <input type="text" value={lastName} placeholder="e.g. Silva" onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div className="field">
            <label>Nickname (optional)</label>
            <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} />
          </div>
          <div className="field">
            <label>Country</label>
            <select value={country} onChange={(e) => setCountry(e.target.value)}>
              {NAME_BANKS.map((b) => (
                <option key={b.code} value={b.country}>
                  {b.country}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Hometown (optional)</label>
            <input type="text" value={hometown} onChange={(e) => setHometown(e.target.value)} />
          </div>
          <div className="field">
            <label>Division</label>
            <select value={divisionId} onChange={(e) => setDivisionId(e.target.value as DivisionId)}>
              {DIVISIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Age ({minAge} to {presetMaxAge})</label>
            <input type="number" value={age} onChange={(e) => setAge(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Preset</label>
            <select value={presetKey} onChange={(e) => setPresetKey(e.target.value)}>
              {CREATION_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Build</label>
            <select value={build} onChange={(e) => setBuild(e.target.value as keyof typeof BUILDS)}>
              {BUILD_LIST.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Stance</label>
            <select value={stance} onChange={(e) => setStance(e.target.value as 'orthodox' | 'southpaw' | 'switch')}>
              <option value="orthodox">Orthodox</option>
              <option value="southpaw">Southpaw</option>
              <option value="switch">Switch</option>
            </select>
          </div>
          <div className="field">
            <label>Starting promotion</label>
            <select value={careerStart} onChange={(e) => setCareerStart(e.target.value as 'main' | 'regional')}>
              <option value="main">{PROMOTION_NAME} contract</option>
              {save.regional && <option value="regional">Regional circuit</option>}
            </select>
          </div>
          {careerStart === 'regional' && save.regional && (
            <div className="field">
              <label>Regional promotion</label>
              <select value={regionalPromotion?.id ?? ''} onChange={(e) => setRegionalId(e.target.value)}>
                {regionalChoices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {firstFighter?.gymId && save.gyms[firstFighter.gymId] && (
          <label className="row tight mt">
            <input type="checkbox" checked={shareGym} onChange={(e) => setShareGym(e.target.checked)} />
            <span className="small">Start at the same gym as {firstFighter.name} ({save.gyms[firstFighter.gymId].name})</span>
          </label>
        )}
      </Panel>

      <Panel title="Starting ratings">
        <div className="grid c3">
          {RATING_KEYS.map((k) => (
            <div className="field" key={k}>
              <label>
                {RATING_LONG_LABEL[k]} ({allocation[k]})
              </label>
              <input
                type="range"
                min={35}
                max={95}
                value={allocation[k]}
                onChange={(e) => setAllocation((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
              />
            </div>
          ))}
        </div>
        <div className="row mt">
          <strong>Ovr {createdOvr}</strong>
          <span className={validation.ok ? 'dim' : 'bad'}>
            {validation.used} of {preset.points} points used
          </span>
        </div>
      </Panel>

      <div className="row">
        <button className="primary" disabled={!canSubmit} onClick={submit}>
          Add fighter to career
        </button>
        <button onClick={() => navigate('/dashboard')}>Cancel</button>
      </div>
    </div>
  );
}
