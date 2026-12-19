import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DIVISIONS, DIVISION_BY_ID, type DivisionId } from '@core/config/divisions';
import { NAME_BANKS } from '@core/data/names';
import { loadSnapshot, loadSnapshotIndex, type SnapshotFile, type SnapshotIndexEntry } from '@core/data/snapshot';
import { ovrDisplayed } from '@core/types/fighter';
import { GAME_NAME } from '@core/config/branding';
import type { Difficulty, GameMode } from '@core/types/common';
import { buildCreatedFighter, createNewGame } from '@core/world/newgame';
import { addSecondPlayerFighter } from '@core/world/player-roster';
import { saveGame } from '@core/save/store';
import { useGame } from '../store';
import { nameMatches } from '../search';
import { DataTable, Notice, Panel, Rating, RealTag, OctagonMark } from '../components';
import {
  CreateFighterForm,
  createDefaultFighterDraft,
  toCreateFighterInput,
  validateCreatedFighterDraft,
} from '../CreateFighterForm';

/** Gyms with fewer roster fighters than this are listed only on request. */
const MIN_LISTED_GYM_FIGHTERS = 2;

const MODES: { key: GameMode; label: string; blurb: string }[] = [
  {
    key: 'fighter',
    label: 'Play as a fighter',
    blurb: 'Take an existing ranked fighter or create your own. You choose fights, camps, game plans and contracts.',
  },
  {
    key: 'coach',
    label: 'Coach mode',
    blurb: 'Run a gym. You advise rather than command: fighters can refuse your plan, take fights you dislike, and leave.',
  },
  {
    key: 'spectator',
    label: 'Spectator',
    blurb: 'Control nobody. Create a world and watch decades of it unfold.',
  },
];

export function NewGamePage() {
  const navigate = useNavigate();
  const setSave = useGame((s) => s.setSave);
  // This screen has no career chrome, so a player who opened it from a loaded career needs a
  // visible way back that does not start a new world.
  const hasCareer = useGame((s) => s.save !== null);
  const [index, setIndex] = useState<SnapshotIndexEntry[]>([]);
  const [snapshot, setSnapshot] = useState<SnapshotFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The busy panel and the error both sit far from the Start button on a phone, so each is
  // scrolled into view when it appears.
  const busyRef = useRef<HTMLDivElement | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<GameMode>('fighter');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [saveName, setSaveName] = useState('New career');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [fillRoster, setFillRoster] = useState(true);

  const [fighterSource, setFighterSource] = useState<'real' | 'created'>('real');
  const [selectedFighterId, setSelectedFighterId] = useState<string | null>(null);
  const [divisionFilter, setDivisionFilter] = useState<DivisionId | 'all'>('all');
  const [nameFilter, setNameFilter] = useState('');

  // Created fighter fields (Player Fighter 1).
  const [fighter1Draft, setFighter1Draft] = useState(() =>
    createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Alex',
      lastName: 'Vance',
      country: 'United States',
      age: 24,
      divisionId: 'lightweight',
      build: 'balanced',
      stance: 'orthodox',
      careerStart: 'main',
    })
  );

  // Optional second player fighter (max 2 per save), using the exact same full draft schema.
  const [addSecond, setAddSecond] = useState(false);
  const [secondShareGym, setSecondShareGym] = useState(false);
  const [fighter2Draft, setFighter2Draft] = useState(() =>
    createDefaultFighterDraft({
      presetKey: 'balanced-prospect',
      firstName: 'Jordan',
      lastName: 'Reyes',
      country: 'United States',
      age: 23,
      divisionId: 'welterweight',
      build: 'balanced',
      stance: 'orthodox',
      careerStart: 'main',
    })
  );

  const [coachName, setCoachName] = useState('Coach Reyes');
  const [gymName, setGymName] = useState('Vanguard Fight Team');
  const [gymCountry, setGymCountry] = useState('United States');
  const [gymCity, setGymCity] = useState('Denver');
  const [coachStart, setCoachStart] = useState<'new' | 'existing'>('new');
  const [existingGymId, setExistingGymId] = useState<string>('');
  const [showAllGyms, setShowAllGyms] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const idx = await loadSnapshotIndex();
        setIndex(idx.snapshots);
        const latest = idx.snapshots.find((s) => s.isLatest) ?? idx.snapshots[0];
        if (latest) setSnapshot(await loadSnapshot(latest.file));
      } catch (e) {
        setError(
          `Could not load the roster snapshot. Build it first with "npx vite-node tools/build-snapshot.ts". ${(e as Error).message}`
        );
      }
    })();
  }, []);

  const fighter1State = useMemo(() => validateCreatedFighterDraft(fighter1Draft), [fighter1Draft]);
  const fighter2State = useMemo(() => validateCreatedFighterDraft(fighter2Draft), [fighter2Draft]);

  const realFighters = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.fighters
      .filter((f) => divisionFilter === 'all' || f.divisionId === divisionFilter)
      .filter((f) => nameMatches(f.name, nameFilter))
      .sort((a, b) => ovrDisplayed(b.ratings) - ovrDisplayed(a.ratings));
  }, [snapshot, divisionFilter, nameFilter]);

  const firstOk = fighterSource === 'real' ? Boolean(selectedFighterId) : fighter1State.ok;
  const secondOk = !addSecond || fighter2State.ok;

  const canStart =
    Boolean(snapshot) &&
    !busy &&
    (mode === 'spectator' ||
      (mode === 'coach' && (coachStart === 'new' ? gymName.trim().length > 1 : existingGymId !== '')) ||
      (mode === 'fighter' && firstOk && secondOk));

  const start = async () => {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    // Yield a frame so the busy state paints before the work begins. Building the world is one
    // synchronous pass, so nothing paints again until it is done: the panel used to list nine
    // phases and only ever showed the first of them.
    await new Promise((r) => setTimeout(r, 16));
    busyRef.current?.scrollIntoView({ block: 'nearest' });
    await new Promise((r) => setTimeout(r, 16));
    try {
      const created =
        mode === 'fighter' && fighterSource === 'created'
          ? buildCreatedFighter(toCreateFighterInput(fighter1Draft, null), seed, snapshot.meta.snapshotDate)
          : undefined;

      // A blank coach name keeps the head coach's generated name; spaces alone count as blank.
      const coachNameTrimmed = coachName.trim();
      const { save } = createNewGame(snapshot, {
        saveName: saveName.trim() || 'New career',
        seed,
        mode,
        settings: { difficulty, fillRosterWithGenerated: fillRoster },
        playerFighterId: mode === 'fighter' && fighterSource === 'real' ? selectedFighterId ?? undefined : undefined,
        createdFighter: created,
        regionalPromotionId: created && fighter1Draft.careerStart === 'regional' ? fighter1State.regionalPromotion?.id : undefined,
        coach:
          mode === 'coach'
            ? coachStart === 'new'
              ? { name: coachNameTrimmed, newGym: { name: gymName.trim(), country: gymCountry, city: gymCity.trim() || 'Unknown' } }
              : { name: coachNameTrimmed, gymId: existingGymId }
            : undefined,
      });
      if (mode === 'fighter' && addSecond) {
        const firstId = save.player.fighterId;
        const sharedGymId = secondShareGym && firstId ? save.fighters[firstId]?.gymId ?? null : null;
        const secondFighter = buildCreatedFighter(
          toCreateFighterInput(fighter2Draft, sharedGymId),
          (seed ^ 0x9e3779b9) >>> 0,
          snapshot.meta.snapshotDate
        );
        const added = addSecondPlayerFighter(save, secondFighter, {
          gymId: sharedGymId,
          regionalPromotionId: fighter2Draft.careerStart === 'regional' ? fighter2State.regionalPromotion?.id ?? null : null,
          makeActive: false,
        });
        if (!added.ok) throw new Error(added.reason ?? 'Could not add second fighter.');
      }
      await saveGame(save);
      setSave(save);
      navigate('/dashboard');
    } catch (e) {
      setError((e as Error).message);
      // The error renders at the top of a long page, out of sight of the button that caused it.
      setTimeout(() => errorRef.current?.scrollIntoView({ block: 'center' }), 0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="splash">
      {hasCareer && (
        <p className="small">
          <Link to="/home">Back to your careers</Link>
        </p>
      )}
      <h1>
        <OctagonMark size={26} /> {GAME_NAME}
      </h1>
      <p className="lede">
        A text based MMA career and coaching simulation. Real ranked roster, deterministic fight engine, decades of world
        history.
      </p>

      {error && (
        <div ref={errorRef}>
          <Notice kind="bad">{error}</Notice>
        </div>
      )}

      <Panel title="Snapshot">
        {snapshot ? (
          <>
            <div className="row">
              <select
                value={snapshot.meta.snapshotId}
                onChange={async (e) => {
                  const entry = index.find((s) => s.snapshotId === e.target.value);
                  if (entry) setSnapshot(await loadSnapshot(entry.file));
                }}
              >
                {index.map((s) => (
                  <option key={s.snapshotId} value={s.snapshotId}>
                    {s.label} ({s.fighterCount} fighters)
                  </option>
                ))}
              </select>
              <span className="dim small">Captured {snapshot.meta.snapshotDate}</span>
            </div>
            <p className="small dim mt">{snapshot.meta.note}</p>
          </>
        ) : (
          <p className="dim">Loading snapshot.</p>
        )}
      </Panel>

      <Panel title="Mode">
        <div className="grid c3">
          {MODES.map((m) => (
            <button
              key={m.key}
              className={mode === m.key ? 'primary' : ''}
              style={{ textAlign: 'left', padding: '8px 10px', whiteSpace: 'normal', height: '100%' }}
              onClick={() => setMode(m.key)}
            >
              <strong style={{ display: 'block', marginBottom: 3 }}>{m.label}</strong>
              <span className="small" style={{ opacity: 0.85 }}>
                {m.blurb}
              </span>
            </button>
          ))}
        </div>
      </Panel>

      {mode === 'fighter' && (
        <Panel
          title="Fighter"
          actions={
            <span className="row tight">
              <button className={fighterSource === 'real' ? 'primary small' : 'small'} onClick={() => setFighterSource('real')}>
                Real fighter
              </button>
              <button className={fighterSource === 'created' ? 'primary small' : 'small'} onClick={() => setFighterSource('created')}>
                Create a fighter
              </button>
            </span>
          }
          flush
        >
          {fighterSource === 'real' ? (
            <>
              <div className="row" style={{ padding: 8 }}>
                <label>Division</label>
                <select value={divisionFilter} onChange={(e) => setDivisionFilter(e.target.value as DivisionId | 'all')}>
                  <option value="all">All divisions</option>
                  {DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  placeholder="Search by name"
                  value={nameFilter}
                  onChange={(e) => setNameFilter(e.target.value)}
                  style={{ flex: '1 1 160px', minWidth: 0 }}
                />
                <span className="dim small">
                  {realFighters.length} real fighters: every champion, the official rankings and the roster from recent official
                  fight cards.
                </span>
              </div>
              <DataTable
                rows={realFighters}
                maxHeight={340}
                rowKey={(f) => f.id}
                rowClass={(f) => (f.id === selectedFighterId ? 'highlight' : undefined)}
                initialSort="ovr"
                columns={[
                  {
                    key: 'pick',
                    label: '',
                    render: (f) => (
                      <button className="small" onClick={() => setSelectedFighterId(f.id)}>
                        {f.id === selectedFighterId ? 'Selected' : 'Select'}
                      </button>
                    ),
                  },
                  { key: 'name', label: 'Fighter', sort: (f) => f.name, render: (f) => <strong>{f.name}</strong> },
                  // Ovr and Pot decide the pick, so they sit right after the name. Behind division, rank and
                  // record they started past the right edge of a phone.
                  { key: 'ovr', label: 'Ovr', numeric: true, sort: (f) => ovrDisplayed(f.ratings), render: (f) => <Rating value={ovrDisplayed(f.ratings)} /> },
                  { key: 'pot', label: 'Pot', numeric: true, sort: (f) => f.pot, render: (f) => <Rating value={f.pot} /> },
                  {
                    key: 'div',
                    label: 'Division',
                    sort: (f) => DIVISION_BY_ID[f.divisionId].order,
                    render: (f) => DIVISION_BY_ID[f.divisionId].shortName,
                  },
                  {
                    key: 'rank',
                    label: 'Rank',
                    numeric: true,
                    sort: (f) => (f.isChampion ? 0 : (f.ranking ?? 99)),
                    render: (f) => (f.isChampion ? <span className="tag champ">C</span> : (f.ranking ?? '-')),
                  },
                  {
                    key: 'record',
                    label: 'Record',
                    render: (f) => `${f.record.wins}-${f.record.losses}${f.record.draws ? `-${f.record.draws}` : ''}`,
                  },
                  { key: 'age', label: 'Age', numeric: true, sort: (f) => f.ageAtSnapshot ?? 0, render: (f) => f.ageAtSnapshot ?? '?' },
                  { key: 'lng', label: 'Lng', numeric: true, sort: (f) => f.longevity, render: (f) => <Rating value={f.longevity} /> },
                  { key: 'src', label: 'Source', render: (f) => <RealTag fighter={f} /> },
                ]}
              />
            </>
          ) : (
            <CreateFighterForm
              draft={fighter1Draft}
              onChange={setFighter1Draft}
              headingLabel="Player fighter 1 creation form"
            />
          )}
          <div className="mt" style={{ borderTop: '1px solid var(--border)', padding: '12px 9px 9px' }}>
            <label className="row tight">
              <input type="checkbox" checked={addSecond} onChange={(e) => setAddSecond(e.target.checked)} />
              <span className="small">
                <strong>Add a second fighter</strong> to this same career world (max 2)
              </span>
            </label>
            {addSecond && (
              <div className="mt" style={{ border: '1px solid var(--border)', borderRadius: 4 }}>
                <div style={{ padding: '8px 9px 0' }}>
                  <h3 style={{ margin: 0 }}>Second fighter</h3>
                  <p className="small dim" style={{ marginTop: 2 }}>
                    Uses the exact same full Create a Fighter editor. Both fighters have independent records, contracts,
                    and career paths.
                  </p>
                </div>
                <CreateFighterForm
                  draft={fighter2Draft}
                  onChange={setFighter2Draft}
                  headingLabel="Player fighter 2 creation form"
                  extraOptions={
                    <label className="row tight mt">
                      <input
                        type="checkbox"
                        checked={secondShareGym}
                        onChange={(e) => setSecondShareGym(e.target.checked)}
                      />
                      <span className="small">Start at the same gym as Fighter 1</span>
                    </label>
                  }
                />
              </div>
            )}
          </div>
        </Panel>
      )}

      {mode === 'coach' && (
        <Panel title="Gym">
          <div className="row mb">
            <button className={coachStart === 'new' ? 'primary small' : 'small'} onClick={() => setCoachStart('new')}>
              Found a new gym
            </button>
            <button className={coachStart === 'existing' ? 'primary small' : 'small'} onClick={() => setCoachStart('existing')}>
              Take over an existing gym
            </button>
          </div>
          <div className="field">
            <label>Your name</label>
            <input
              type="text"
              value={coachName}
              placeholder="Leave blank for a generated name"
              onChange={(e) => setCoachName(e.target.value)}
            />
          </div>
          {coachStart === 'new' ? (
            <div className="row">
              <div className="field" style={{ flex: 2 }}>
                <label>Gym name</label>
                <input type="text" value={gymName} onChange={(e) => setGymName(e.target.value)} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Country</label>
                <select value={gymCountry} onChange={(e) => setGymCountry(e.target.value)}>
                  {NAME_BANKS.map((b) => (
                    <option key={b.code} value={b.country}>
                      {b.country}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>City</label>
                <input type="text" value={gymCity} onChange={(e) => setGymCity(e.target.value)} />
              </div>
            </div>
          ) : (
            <div className="field">
              <label>Gym</label>
              <select value={existingGymId} onChange={(e) => setExistingGymId(e.target.value)}>
                <option value="">Choose a gym</option>
                {/* Most sourced gyms are named by a single fighter, so the list starts with the real teams.
                    The count is every roster fighter at the gym, ranked or not, and the city is shown only
                    when the gym's own name gives one. */}
                {(snapshot?.gyms ?? [])
                  .filter((g) => showAllGyms || g.fighterIds.length >= MIN_LISTED_GYM_FIGHTERS || g.id === existingGymId)
                  .sort((a, b) => b.fighterIds.length - a.fighterIds.length)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.fighterIds.length} fighter{g.fighterIds.length === 1 ? '' : 's'}
                      {g.city && g.city !== 'Unknown' ? `, ${g.city}` : ''})
                    </option>
                  ))}
              </select>
              <label className="row tight">
                <input type="checkbox" checked={showAllGyms} onChange={(e) => setShowAllGyms(e.target.checked)} />
                <span className="small">Show every gym</span>
              </label>
              <span className="small dim">
                Gym names come from the sourced training affiliation on official athlete profiles. Every other gym
                attribute is a simulated game value.
              </span>
            </div>
          )}
        </Panel>
      )}

      <Panel title="World settings">
        <div className="grid c4">
          <div className="field">
            <label>Save name</label>
            <input type="text" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
          </div>
          <div className="field">
            <label>Difficulty</label>
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard</option>
              <option value="brutal">Brutal</option>
            </select>
          </div>
          <div className="field">
            <label>Random seed</label>
            <div className="row tight">
              <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} style={{ width: 120 }} />
              <button className="small" onClick={() => setSeed(Math.floor(Math.random() * 2 ** 31))}>
                New
              </button>
            </div>
          </div>
          <div className="field">
            <label>Roster depth</label>
            <label className="row tight">
              <input type="checkbox" checked={fillRoster} onChange={(e) => setFillRoster(e.target.checked)} />
              <span className="small">Fill unranked depth with fictional fighters</span>
            </label>
          </div>
        </div>
        <p className="small faint">
          The same seed with the same decisions produces the same world every time.
        </p>
      </Panel>

      {busy && (
        <div ref={busyRef}>
          <Panel title="Building the world">
            <p className="mb" role="status">
              <strong>Building the world. This takes a few seconds.</strong>
            </p>
            <div className="bar indeterminate" style={{ height: 6, maxWidth: 'none' }}>
              <span />
            </div>
            <p className="small faint mt">Nothing is written until it finishes.</p>
          </Panel>
        </div>
      )}

      <div className="row">
        <button className="primary" disabled={!canStart} onClick={() => void start()}>
          {busy ? 'Building the world' : 'Start career'}
        </button>
        <button onClick={() => navigate('/load')}>Load a save</button>
      </div>
    </div>
  );
}
