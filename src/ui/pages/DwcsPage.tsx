import { Link, useNavigate } from 'react-router-dom';
import { DIVISION_BY_ID } from '@core/config/divisions';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from '@core/config/branding';
import { daysBetween, formatDate } from '@core/types/common';
import { ovrDisplayed } from '@core/types/fighter';
import { simulatePlayerBout } from '@core/world/tick';
import {
  acceptDwcsInvite,
  declineDwcsInvite,
  evaluateDwcsEligibility,
} from '@core/world/pathways';
import { useGame } from '../store';
import { Bar, FighterLink, KeyValues, Notice, Panel } from '../components';

export function DwcsPage() {
  const save = useGame((s) => s.save)!;
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const navigate = useNavigate();

  const me = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  if (!me) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Dana White's Contender Series</h1>
        </div>
        <Notice>Select a fighter career to view Dana White's Contender Series.</Notice>
      </div>
    );
  }

  const pw = save.pathways;
  const invite = pw?.pendingDwcsInvite?.status === 'pending' ? pw.pendingDwcsInvite : null;
  const active = pw?.activeDwcs ?? null;
  const history = pw?.dwcsHistory ?? [];
  const elig = evaluateDwcsEligibility(save, me);
  const latest = history[0] ?? null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Dana White's Contender Series</h1>
        <span className="sub">{DIVISION_BY_ID[me.divisionId].name} · Invite-only showcase opportunity</span>
      </div>

      {invite && !active && (
        <Panel title={`Official Invitation: DWCS Season ${invite.season}`}>
          <p>{invite.rationale}</p>
          <KeyValues
            rows={[
              ['Event date', formatDate(invite.eventDate)],
              ['Venue', 'UFC Apex, Las Vegas'],
              [
                'Opponent',
                save.fighters[invite.opponentId] ? (
                  <FighterLink key="opp" fighter={save.fighters[invite.opponentId]} />
                ) : (
                  invite.opponentName
                ),
              ],
              ['Contract type', 'Single-bout exclusive DWCS agreement'],
              ['Reply deadline', formatDate(invite.deadline)],
            ]}
          />
          <p className="small dim mt">
            Winning does not guarantee a {PROMOTION_NAME} contract. Dana White evaluates finishes, excitement, activity,
            opponent quality, and long-term upside.
          </p>
          <div className="row mt" style={{ gap: 8 }}>
            <button
              type="button"
              className="primary"
              onClick={() => {
                const res = mutate((s) => acceptDwcsInvite(s, me.id));
                if (res) showToast(res.message, res.ok ? 'good' : 'bad');
              }}
            >
              Accept DWCS bout
            </button>
            <button
              type="button"
              onClick={() => {
                const res = mutate((s) => declineDwcsInvite(s, me.id));
                if (res) showToast(res.message, 'info');
              }}
            >
              Decline
            </button>
          </div>
        </Panel>
      )}

      {active && (
        <Panel title={`Booked: DWCS Season ${active.season}`}>
          <KeyValues
            rows={[
              ['Date', `${formatDate(active.date)} (${Math.max(0, daysBetween(save.date, active.date))} days out)`],
              ['Venue', 'UFC Apex, Las Vegas'],
              [
                'Opponent',
                save.fighters[active.opponentId] ? (
                  <FighterLink key="aopp" fighter={save.fighters[active.opponentId]} />
                ) : (
                  active.opponentName
                ),
              ],
              [
                'Opponent Ovr',
                save.fighters[active.opponentId] ? String(ovrDisplayed(save.fighters[active.opponentId].ratings)) : 'Scouted',
              ],
            ]}
          />
          {save.date >= active.date ? (
            <div className="row mt" style={{ gap: 8 }}>
              <button type="button" className="primary" onClick={() => navigate(`/fight/${active.boutId}`)}>
                Watch live bout
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = mutate((s) => simulatePlayerBout(s, active.boutId, []));
                  if (res) {
                    const last = save.pathways?.dwcsHistory[0];
                    showToast(
                      last?.note ?? 'DWCS bout completed.',
                      last?.contractEarned ? 'good' : 'info'
                    );
                  }
                }}
              >
                Quick simulate
              </button>
            </div>
          ) : (
            <div className="row mt" style={{ gap: 8 }}>
              <Link className="btn small" to={`/fighter/${active.opponentId}`}>
                Scout opponent
              </Link>
              <Link className="btn small" to="/camp">
                Prepare in camp
              </Link>
            </div>
          )}
        </Panel>
      )}

      {!invite && !active && (
        <Panel title="Scouting status">
          <p>
            Dana White's Contender Series is strictly invite-only. Standout regional professionals earn a one-night
            showcase shot to impress the {PROMOTION_ABBREVIATION} matchmakers.
          </p>
          <p className="small mt">
            <strong>Status:</strong> {elig.reason}
          </p>
          <p className="small dim mt">
            Build your record, win streak, and finishing rate on the regional circuit. When matchmakers want a closer look, an invitation will arrive in your inbox.
          </p>
        </Panel>
      )}

      {latest && (
        <div className="mt">
          <Panel title={`Latest decision: DWCS Season ${latest.season}`}>
          <Notice kind={latest.contractEarned ? 'good' : 'warn'}>
            <strong>{latest.contractEarned ? `${PROMOTION_ABBREVIATION} Contract Awarded!` : 'No contract offered'}</strong>{' '}
            · {latest.won ? 'Win' : 'Loss'} vs {latest.opponentName}
            {latest.method ? ` (${latest.method})` : ''} · Excitement {latest.excitementScore}/100
          </Notice>
          <p className="mt">{latest.note}</p>
          {latest.danaQuote && (
            <p className="small dim mt">
              <em>Dana White: {latest.danaQuote}</em>
            </p>
          )}
          {latest.decisionBreakdown && latest.decisionBreakdown.length > 0 && (
            <table className="factor-table mt">
              <tbody>
                {latest.decisionBreakdown.map((f) => (
                  <tr key={f.label}>
                    <td>
                      <strong>{f.label}</strong>
                      <div className="small dim">{f.detail}</div>
                      <Bar value={Math.round((f.score / Math.max(1, f.max)) * 100)} tone={f.score / f.max >= 0.65 ? 'good' : f.score / f.max >= 0.4 ? 'warn' : 'bad'} />
                    </td>
                    <td className="num">
                      {f.score}/{f.max}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        </div>
      )}

      {history.length > 1 && (
        <div className="mt">
          <Panel title="DWCS history">
            <ul className="plain small">
              {history.slice(1).map((h) => (
                <li key={h.id} style={{ padding: '5px 0', borderBottom: '1px solid var(--border, #26262e)' }}>
                  <strong>S{h.season}</strong> ({formatDate(h.date)}): {h.won ? 'Win' : 'Loss'} vs {h.opponentName} ·{' '}
                  {h.contractEarned ? 'Signed' : 'Passed over'}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
