import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DIVISION_BY_ID, DIVISIONS, type DivisionId } from '@core/config/divisions';
import { PROMOTION_ABBREVIATION } from '@core/config/branding';
import { REGIONAL_PROMOTIONS } from '@core/config/regional';
import { yearOf } from '@core/types/common';
import { AWARD_LABEL } from '@core/world/history';
import { fanFavorites } from '@core/world/economy';
import { useGame } from '../store';
import { Bar, Panel } from '../components';

function AwardsAndFansView({ initialTab }: { initialTab: 'awards' | 'fans' }) {
  const save = useGame((s) => s.save)!;
  const revision = useGame((s) => s.revision);
  const [tab, setTab] = useState<'awards' | 'fans'>(initialTab);

  // Awards filters
  const awardYears = useMemo(() => {
    const years = Array.from(new Set(save.history.awards.map((a) => a.year))).sort((a, b) => b - a);
    return years;
  }, [save, revision]);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(awardYears[0] ?? 'all');
  const [awardOrg, setAwardOrg] = useState<string>('all');

  const awardOrgs = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of save.history.awards) {
      if (a.organizationId && a.organizationId !== 'all') {
        map.set(a.organizationId, a.organizationName ?? a.organizationId.toUpperCase());
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [save, revision]);

  const filteredAwards = useMemo(() => {
    const activeYear = selectedYear === 'all' ? null : selectedYear;
    return save.history.awards
      .filter((a) => (activeYear === null || a.year === activeYear) && (awardOrg === 'all' || a.organizationId === awardOrg || a.organizationId === 'all'))
      .slice()
      .sort((a, b) => b.year - a.year);
  }, [save, revision, selectedYear, awardOrg]);

  // Fan favorites filters
  const [fanSort, setFanSort] = useState<'popularity' | 'growth'>('popularity');
  const [fanOrg, setFanOrg] = useState<string>('all');
  const [fanDiv, setFanDiv] = useState<DivisionId | 'all'>('all');

  const fanRows = useMemo(
    () =>
      fanFavorites(save, {
        organizationId: fanOrg,
        divisionId: fanDiv,
        sortBy: fanSort,
        limit: 60,
      }),
    [save, revision, fanOrg, fanDiv, fanSort]
  );

  const playerIds = new Set(save.player.fighterIds ?? (save.player.fighterId ? [save.player.fighterId] : []));

  return (
    <div className="page">
      <div className="page-head">
        <h1>{tab === 'awards' ? 'Annual awards' : 'Fan favorites'}</h1>
        <span className="sub">
          {tab === 'awards'
            ? `Year-end honors across all organizations (${yearOf(save.date)})`
            : 'Global, organization, division and fastest-rising fanbases'}
        </span>
      </div>

      <div className="row tight mb">
        <button type="button" className={tab === 'awards' ? 'primary small' : 'small'} onClick={() => setTab('awards')}>
          Year-end awards
        </button>
        <button type="button" className={tab === 'fans' ? 'primary small' : 'small'} onClick={() => setTab('fans')}>
          Fan favorites
        </button>
      </div>

      {tab === 'awards' ? (
        <>
          <Panel>
            <div className="row tight" style={{ flexWrap: 'wrap', gap: 8 }}>
              <label className="small">Year</label>
              <select
                value={selectedYear === 'all' ? 'all' : String(selectedYear)}
                onChange={(e) => setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              >
                <option value="all">All years</option>
                {awardYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <label className="small">Organization</label>
              <select value={awardOrg} onChange={(e) => setAwardOrg(e.target.value)}>
                <option value="all">All organizations</option>
                {awardOrgs.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <span className="small dim">{filteredAwards.length} award{filteredAwards.length === 1 ? '' : 's'}</span>
            </div>
          </Panel>

          {filteredAwards.length === 0 ? (
            <Panel title="Awards ceremony">
              <p className="small dim">
                Year-end awards are announced on December 28 each calendar year across every active organization
                (Fighter, Knockout, Submission, Fight, Prospect, Comeback, Upset, Gym and Coach of the Year).
              </p>
            </Panel>
          ) : (
            <div className="grid c2">
              {filteredAwards.map((a, idx) => {
                const winnerFighter = a.fighterId ? save.fighters[a.fighterId] : null;
                const winnerGym = a.gymId ? save.gyms[a.gymId] : null;
                const winnerStaff = a.staffId ? save.staff[a.staffId] : null;
                const divName = a.divisionId ? (DIVISION_BY_ID[a.divisionId]?.name ?? a.divisionId) : null;
                return (
                  <Panel
                    key={`${a.year}-${a.key}-${idx}`}
                    title={
                      <span>
                        {AWARD_LABEL[a.key] ?? a.key} <span className="dim small">({a.year})</span>
                      </span>
                    }
                  >
                    <div className="row between" style={{ alignItems: 'baseline', gap: 8 }}>
                      <strong>
                        {a.key === 'coach-of-the-year' && winnerStaff ? (
                          winnerStaff.name
                        ) : a.key === 'gym-of-the-year' && winnerGym ? (
                          <Link to={`/gym/${winnerGym.id}`}>{winnerGym.name}</Link>
                        ) : winnerFighter ? (
                          <Link to={`/fighter/${winnerFighter.id}`}>{winnerFighter.name}</Link>
                        ) : winnerGym ? (
                          <Link to={`/gym/${winnerGym.id}`}>{winnerGym.name}</Link>
                        ) : (
                          'See bout'
                        )}
                      </strong>
                      <span className="small dim">
                        {a.organizationName ?? PROMOTION_ABBREVIATION}
                        {divName ? ` · ${divName}` : ''}
                      </span>
                    </div>
                    <p className="small mt" style={{ marginBottom: a.boutId ? 6 : 0 }}>
                      {a.reason ?? a.note}
                    </p>
                    {a.boutId && (
                      <Link className="small" to={`/fight/${a.boutId}`}>
                        View related bout
                      </Link>
                    )}
                  </Panel>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <Panel>
            <div className="row tight" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className={fanSort === 'popularity' ? 'primary small' : 'small'}
                onClick={() => setFanSort('popularity')}
              >
                Most popular
              </button>
              <button
                type="button"
                className={fanSort === 'growth' ? 'primary small' : 'small'}
                onClick={() => setFanSort('growth')}
              >
                Fastest rising
              </button>
              <label className="small">Organization</label>
              <select value={fanOrg} onChange={(e) => setFanOrg(e.target.value)}>
                <option value="all">Global (all orgs)</option>
                <option value="ufc">{PROMOTION_ABBREVIATION}</option>
                {REGIONAL_PROMOTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.abbreviation}
                  </option>
                ))}
              </select>
              <label className="small">Division</label>
              <select value={fanDiv} onChange={(e) => setFanDiv(e.target.value as DivisionId | 'all')}>
                <option value="all">All divisions</option>
                {DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </Panel>

          <Panel title={fanSort === 'growth' ? 'Fastest-rising fanbases' : 'Top fan favorites'} flush>
            <table>
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Fighter</th>
                  <th>Org</th>
                  <th>Div</th>
                  <th className="num">Rank</th>
                  <th className="num">Ovr</th>
                  <th style={{ width: 150 }}>Popularity</th>
                  <th className="num">12m</th>
                  <th className="num">Peak</th>
                  <th className="num">Awards</th>
                </tr>
              </thead>
              <tbody>
                {fanRows.map((r, i) => (
                  <tr key={r.fighterId} className={playerIds.has(r.fighterId) ? 'highlight' : undefined}>
                    <td className="num">{i + 1}</td>
                    <td>
                      <Link to={`/fighter/${r.fighterId}`}>{r.name}</Link>
                    </td>
                    <td className="small dim">{r.organizationName}</td>
                    <td className="small">
                      <Link to={`/division/${r.divisionId}`}>{DIVISION_BY_ID[r.divisionId as DivisionId]?.abbr ?? r.divisionId}</Link>
                    </td>
                    <td className="num small">{r.isChampion ? 'C' : r.ranking !== null ? `#${r.ranking}` : '-'}</td>
                    <td className="num">{r.ovr}</td>
                    <td>
                      <Bar value={r.popularity} />
                    </td>
                    <td className={`num small ${r.delta12m > 0.1 ? 'good' : r.delta12m < -0.1 ? 'bad' : 'dim'}`}>
                      {r.delta12m > 0 ? `+${r.delta12m.toFixed(1)}` : r.delta12m.toFixed(1)}
                    </td>
                    <td className="num small dim">{r.peak.toFixed(0)}</td>
                    <td className="num small">{r.awardsCount || '-'}</td>
                  </tr>
                ))}
                {fanRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="dim small">
                      No matching fighters found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}

export function AwardsPage() {
  return <AwardsAndFansView initialTab="awards" />;
}

export function FanFavoritesPage() {
  return <AwardsAndFansView initialTab="fans" />;
}
