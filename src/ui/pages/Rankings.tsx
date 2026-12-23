import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from '@core/config/branding';
import { DIVISIONS, DIVISION_BY_ID } from '@core/config/divisions';
import { FEATURED_PROMOTION_IDS, PFL_PROMOTION_ID } from '@core/config/regional';
import { formatDate } from '@core/types/common';
import { promotionConfig, regionalStandings } from '@core/world/regional';
import { estimateRatings } from '@core/world/scouting';
import { useGame } from '../store';
import { EstimatedRating, Panel, RealTag } from '../components';

const MAIN_ORG_KEY = 'ufc';

function Movement({ from, to }: { from: number | null; to: number }) {
  if (from === null) return <span className="good small">new</span>;
  if (from === to) return <span className="faint small">-</span>;
  const delta = from - to;
  return <span className={`small ${delta > 0 ? 'good' : 'bad'}`}>{delta > 0 ? `▲${delta}` : `▼${-delta}`}</span>;
}

export function RankingsPage() {
  const save = useGame((s) => s.save)!;
  const playerFighter = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  const defaultOrg = playerFighter?.circuit ? playerFighter.circuit.replace(':am', '') : MAIN_ORG_KEY;
  const [selectedOrg, setSelectedOrg] = useState<string>(defaultOrg);

  const orgIds = Array.from(
    new Set([
      MAIN_ORG_KEY,
      PFL_PROMOTION_ID,
      ...FEATURED_PROMOTION_IDS,
      ...Object.keys(save.regional?.circuits ?? {}),
    ])
  ).filter((id) => id === MAIN_ORG_KEY || Boolean(save.regional?.circuits[id]));

  const activePromo = selectedOrg !== MAIN_ORG_KEY ? promotionConfig(selectedOrg) : null;
  const activeCircuit = selectedOrg !== MAIN_ORG_KEY ? save.regional?.circuits[selectedOrg] : null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Rankings</h1>
        <span className="sub">
          {selectedOrg === MAIN_ORG_KEY
            ? save.rankings.lightweight.fromOfficialSnapshot
              ? `${PROMOTION_NAME} · Imported from official rankings captured ${save.snapshot.snapshotDate}`
              : `${PROMOTION_NAME} · Simulated standings, updated ${formatDate(save.rankings.lightweight.updatedOn)}`
            : `${activePromo?.name ?? selectedOrg} · Independent divisional rankings and titleholders`}
        </span>
      </div>

      <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {orgIds.map((id) => {
          const label = id === MAIN_ORG_KEY ? PROMOTION_ABBREVIATION : (promotionConfig(id)?.abbreviation ?? id);
          const title = id === MAIN_ORG_KEY ? PROMOTION_NAME : (promotionConfig(id)?.name ?? id);
          return (
            <button
              key={id}
              type="button"
              className={selectedOrg === id ? 'small primary' : 'small'}
              onClick={() => setSelectedOrg(id)}
              title={title}
            >
              {label}
            </button>
          );
        })}
      </div>

      {selectedOrg === MAIN_ORG_KEY ? (
        <>
          <Panel title="Pound for pound" flush>
            <table>
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Fighter</th>
                  <th>Division</th>
                  <th className="num">Ovr</th>
                  <th className="num">Move</th>
                  <th>Origin</th>
                </tr>
              </thead>
              <tbody>
                {save.pfp.entries.map((e) => {
                  const f = save.fighters[e.fighterId];
                  if (!f) return null;
                  const est = estimateRatings(save, f);
                  return (
                    <tr key={e.fighterId} className={save.player.fighterId === f.id ? 'highlight' : undefined}>
                      <td className="num">{e.rank}</td>
                      <td>
                        <Link to={`/fighter/${f.id}`}>{f.name}</Link>
                        {f.isChampion && <span className="tag champ" style={{ marginLeft: 4 }}>C</span>}
                      </td>
                      <td>
                        <Link to={`/division/${f.divisionId}`}>{DIVISION_BY_ID[f.divisionId].shortName}</Link>
                      </td>
                      <td className="num">
                        <EstimatedRating estimate={est.ovr} low={est.exact ? undefined : est.ovrLow} high={est.exact ? undefined : est.ovrHigh} />
                      </td>
                      <td className="num">
                        <Movement from={e.previousRank} to={e.rank} />
                      </td>
                      <td>
                        <RealTag fighter={f} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>

          <div className="grid c2">
            {DIVISIONS.map((d) => {
              const t = save.rankings[d.id];
              const champ = t.championId ? save.fighters[t.championId] : null;
              const interim = t.interimChampionId ? save.fighters[t.interimChampionId] : null;
              return (
                <Panel key={d.id} title={<Link to={`/division/${d.id}`}>{d.name}</Link>} actions={<span className="small dim">{d.limitLb} lb</span>} flush>
                  <table>
                    <tbody>
                      <tr>
                        <td className="num gold">C</td>
                        <td colSpan={3}>
                          {champ ? (
                            <>
                              <Link to={`/fighter/${champ.id}`}>{champ.name}</Link>{' '}
                              <span className="dim small">
                                {champ.ufcRecord.wins}-{champ.ufcRecord.losses}
                              </span>
                            </>
                          ) : (
                            <span className="faint">Vacant</span>
                          )}
                        </td>
                      </tr>
                      {interim && (
                        <tr>
                          <td className="num warn">IC</td>
                          <td colSpan={3}>
                            <Link to={`/fighter/${interim.id}`}>{interim.name}</Link>
                          </td>
                        </tr>
                      )}
                      {t.entries.map((e) => {
                        const f = save.fighters[e.fighterId];
                        if (!f) return null;
                        const est = estimateRatings(save, f);
                        return (
                          <tr key={e.fighterId} className={save.player.fighterId === f.id ? 'highlight' : undefined}>
                            <td className="num dim">{e.rank}</td>
                            <td>
                              <Link to={`/fighter/${f.id}`}>{f.name}</Link>
                            </td>
                            <td className="num">
                              <EstimatedRating estimate={est.ovr} low={est.exact ? undefined : est.ovrLow} high={est.exact ? undefined : est.ovrHigh} />
                            </td>
                            <td className="num">
                              <Movement from={e.previousRank} to={e.rank} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Panel>
              );
            })}
          </div>
        </>
      ) : (
        <div className="grid c2">
          {(activeCircuit?.divisions ?? []).map((divId) => {
            const d = DIVISION_BY_ID[divId];
            const standings = regionalStandings(save, selectedOrg, divId);
            const champ = standings.championId ? save.fighters[standings.championId] : null;
            const reign = save.regional?.reigns.find(
              (r) => r.promotionId === selectedOrg && r.divisionId === divId && r.lostOn === null
            );
            return (
              <Panel
                key={`${selectedOrg}-${divId}`}
                title={`${d.name}`}
                actions={<span className="small dim">{activePromo?.abbreviation} · {d.limitLb} lb</span>}
                flush
              >
                <table>
                  <tbody>
                    <tr>
                      <td className="num gold">C</td>
                      <td colSpan={2}>
                        {champ ? (
                          <>
                            <Link to={`/fighter/${champ.id}`}>{champ.name}</Link>{' '}
                            <span className="dim small">
                              {champ.record.wins}-{champ.record.losses}
                              {reign && reign.defenses > 0 ? ` · ${reign.defenses} def` : ''}
                            </span>
                          </>
                        ) : (
                          <span className="faint">Vacant</span>
                        )}
                      </td>
                      <td className="num small gold">Champ</td>
                    </tr>
                    {standings.entries.map((e) => {
                      const f = save.fighters[e.fighterId];
                      if (!f) return null;
                      return (
                        <tr key={e.fighterId} className={save.player.fighterId === f.id ? 'highlight' : undefined}>
                          <td className="num dim">{e.rank}</td>
                          <td>
                            <Link to={`/fighter/${f.id}`}>{f.name}</Link>
                          </td>
                          <td className="num dim small">
                            {f.record.wins}-{f.record.losses}
                          </td>
                          <td className="num small dim">{e.points} pts</td>
                        </tr>
                      );
                    })}
                    {standings.entries.length === 0 && (
                      <tr>
                        <td colSpan={4} className="faint small">No ranked contenders yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Panel>
            );
          })}
        </div>
      )}

      <p className="small faint">
        Rankings follow results, not ratings. Each organization maintains independent divisional standings and titles, and leaving an organization immediately removes a fighter from its active rankings.
      </p>
    </div>
  );
}
