import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { buildCreatedFighter } from '@core/world/newgame';
import { addSecondPlayerFighter, canAddSecondPlayerFighter, getPlayerFighterIds, MAX_PLAYER_FIGHTERS } from '@core/world/player-roster';
import { useGame } from '../store';
import { Notice, Panel } from '../components';
import {
  CreateFighterForm,
  createDefaultFighterDraft,
  toCreateFighterInput,
  validateCreatedFighterDraft,
} from '../CreateFighterForm';

/**
 * Allows adding a second independent player-controlled fighter to an existing Create a Fighter save.
 * Uses the exact same full CreateFighterForm component as Player Fighter 1.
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

  const [draft, setDraft] = useState(() =>
    createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: '',
      lastName: '',
      country: firstFighter?.country ?? 'United States',
      divisionId: firstFighter?.divisionId === 'lightweight' ? 'welterweight' : 'lightweight',
      age: 23,
      build: 'balanced',
      stance: 'orthodox',
      careerStart: 'main',
    })
  );
  const [shareGym, setShareGym] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validationState = useMemo(() => validateCreatedFighterDraft(draft), [draft]);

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

  const canSubmit = validationState.ok;

  const submit = () => {
    setError(null);
    const gymId = shareGym && firstFighter?.gymId ? firstFighter.gymId : null;
    const input = toCreateFighterInput(draft, gymId);
    const fighter = buildCreatedFighter(
      input,
      (save.seed ^ 0x9e3779b9) >>> 0,
      save.date
    );
    const result = mutate((s) =>
      addSecondPlayerFighter(s, fighter, {
        gymId: input.gymId,
        regionalPromotionId: draft.careerStart === 'regional' && s.regional ? validationState.regionalPromotion?.id ?? null : null,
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

      <Panel title="Create second fighter" flush>
        <CreateFighterForm
          draft={draft}
          onChange={setDraft}
          allowRegional={Boolean(save.regional)}
          headingLabel="Player fighter 2 creation form"
          extraOptions={
            firstFighter?.gymId && save.gyms[firstFighter.gymId] ? (
              <label className="row tight mt">
                <input type="checkbox" checked={shareGym} onChange={(e) => setShareGym(e.target.checked)} />
                <span className="small">
                  Start at the same gym as {firstFighter.name} ({save.gyms[firstFighter.gymId].name})
                </span>
              </label>
            ) : undefined
          }
        />
      </Panel>

      <div className="row mt">
        <button className="primary" disabled={!canSubmit} onClick={submit}>
          Add fighter to career
        </button>
        <button onClick={() => navigate('/dashboard')}>Cancel</button>
      </div>
    </div>
  );
}
