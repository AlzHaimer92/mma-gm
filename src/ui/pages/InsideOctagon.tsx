import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate } from '@core/types/common';
import { ANALYSTS, upcomingInsideOctagonPreviews } from '@core/world/inside-octagon';
import { useGame } from '../store';
import { Notice, Panel } from '../components';

export function InsideOctagonPage() {
  const save = useGame((s) => s.save)!;
  const previews = useMemo(() => upcomingInsideOctagonPreviews(save, 10), [save]);
  const [selectedBoutId, setSelectedBoutId] = useState<string | null>(previews[0]?.boutId ?? null);

  const active = previews.find((p) => p.boutId === selectedBoutId) ?? previews[0] ?? null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Inside the Octagon</h1>
        <span className="sub">
          Two-analyst matchup previews by {ANALYSTS[0].name} and {ANALYSTS[1].name}. Editorial analysis only; fight odds are never altered.
        </span>
      </div>

      {previews.length === 0 ? (
        <Notice>No featured upcoming bouts are currently scheduled for analysis. Advance the calendar to see upcoming matchups.</Notice>
      ) : (
        <div className="grid c2">
          <Panel title="Featured previews">
            <table>
              <tbody>
                {previews.map((p) => {
                  const selected = active?.boutId === p.boutId;
                  return (
                    <tr
                      key={p.boutId}
                      style={{ cursor: 'pointer', fontWeight: selected ? 600 : 400 }}
                      onClick={() => setSelectedBoutId(p.boutId)}
                    >
                      <td>
                        <div>{p.fighterAName} vs {p.fighterBName}</div>
                        <div className="small dim">
                          {p.eventName} · {formatDate(p.date)}
                        </div>
                      </td>
                      <td className="small">
                        {p.isTitleFight ? 'Title' : p.isRegional ? 'Regional' : p.disagreed ? 'Split panel' : 'Consensus'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>

          {active && (
            <Panel title={active.headline}>
              <p className="small dim">
                {active.promotionName} · {active.eventName} · {formatDate(active.date)}
              </p>
              <p className="mt">{active.summary}</p>

              <h3 className="mt">Analyst dialogue</h3>
              <div className="mt">
                {active.dialogue.map((line, i) => (
                  <div key={i} className="mt" style={{ borderLeft: '2px solid var(--line)', paddingLeft: 12 }}>
                    <div className="small">
                      <strong>{line.speaker}</strong> <span className="dim">({line.speakerRole})</span>
                    </div>
                    <p className="small">{line.text}</p>
                  </div>
                ))}
              </div>

              <h3 className="mt">Key tactical factors</h3>
              <ul className="small">
                {active.keyFactors.map((k, i) => (
                  <li key={i}>{k}</li>
                ))}
              </ul>

              <h3 className="mt">Panel picks</h3>
              <table>
                <thead>
                  <tr>
                    <th>Analyst</th>
                    <th>Pick</th>
                    <th>Lean</th>
                  </tr>
                </thead>
                <tbody>
                  {active.analystPicks.map((pick) => (
                    <tr key={pick.speaker}>
                      <td>{pick.speaker}</td>
                      <td>
                        <Link to={`/fighter/${pick.pickId}`}>{pick.pickName}</Link>
                      </td>
                      <td className="small dim">
                        {pick.methodLean} ({pick.confidence})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p className="small dim mt">
                <Link to={`/fighter/${active.fighterAId}`}>View {active.fighterAName}</Link> ·{' '}
                <Link to={`/fighter/${active.fighterBId}`}>View {active.fighterBName}</Link>
              </p>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
