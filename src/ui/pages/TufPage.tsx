import { Link, useNavigate } from 'react-router-dom';
import { DIVISION_BY_ID } from '@core/config/divisions';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from '@core/config/branding';
import { formatDate } from '@core/types/common';
import { ovrDisplayed } from '@core/types/fighter';
import { activeInjuries } from '@core/world/health';
import { simulatePlayerBout } from '@core/world/tick';
import {
  acceptTufInvite,
  declineTufInvite,
  DEFAULT_TUF_DURATION_WEEKS,
  evaluateTufEligibility,
  tufDaysRemaining,
  type TufSeasonState,
} from '@core/world/pathways';
import { useGame } from '../store';
import { Bar, FighterLink, KeyValues, Notice, Panel } from '../components';

export function TufPage() {
  const save = useGame((s) => s.save)!;
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const navigate = useNavigate();

  const me = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  if (!me) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>The Ultimate Fighter</h1>
        </div>
        <Notice>Select a fighter career to view The Ultimate Fighter.</Notice>
      </div>
    );
  }

  const pw = save.pathways;
  const invite = pw?.pendingTufInvite?.status === 'pending' ? pw.pendingTufInvite : null;
  const active = pw?.activeTuf?.status === 'active' ? pw.activeTuf : null;
  const history = pw?.tufHistory ?? [];
  const elig = evaluateTufEligibility(save, me);
  const injuries = activeInjuries(me, save.date);

  const renderCoachLink = (name: string, id?: string | null) =>
    id && save.fighters[id] ? <FighterLink fighter={save.fighters[id]} /> : <strong>{name}</strong>;

  const renderSeason = (season: TufSeasonState) => {
    const durationWeeks = season.durationWeeks ?? DEFAULT_TUF_DURATION_WEEKS;
    const daysLeft = tufDaysRemaining(save, season);
    const myTeam = season.playerTeam ?? 'A';
    const teamA = season.participants.filter((p) => p.team === 'A');
    const teamB = season.participants.filter((p) => p.team === 'B');
    const myPart = season.participants.find((p) => p.fighterId === me.id);
    const myPartner = myPart?.sparringPartnerId ? save.fighters[myPart.sparringPartnerId] : null;
    const upcomingPlayerMatch = season.matches.find(
      (m) => !m.winnerId && !m.canceled && (m.fighterAId === me.id || m.fighterBId === me.id)
    );
    const playerBoutReady = Boolean(upcomingPlayerMatch?.boutId && upcomingPlayerMatch.date && save.date >= upcomingPlayerMatch.date);
    const origCoachName = season.originalCoachBackup?.personalCoach?.name ?? 'None';

    return (
      <>
        <Notice kind="good">
          <strong>{season.name ?? `TUF Season ${season.season}`}</strong> · Week {season.currentWeek ?? 1} of {durationWeeks} ({daysLeft} days remaining). You are under an exclusive TUF contract and cannot compete in other organizations until the season concludes.
        </Notice>

        <div className="grid c2 mt">
          <Panel title="Your house status">
            <KeyValues
              rows={[
                ['Your team', myTeam === 'A' ? season.coaches.teamAName : season.coaches.teamBName],
                ['Temporary coach', renderCoachLink(myTeam === 'A' ? season.coaches.teamACoach : season.coaches.teamBCoach, myTeam === 'A' ? season.coaches.teamACoachId : season.coaches.teamBCoachId)],
                ['Permanent coach (preserved)', origCoachName],
                ['Sparring partner', myPartner ? <FighterLink key="sp" fighter={myPartner} /> : 'Assigned weekly'],
                ['Fatigue', <Bar key="fat" value={season.playerFatigue ?? 18} tone={(season.playerFatigue ?? 18) > 65 ? 'bad' : (season.playerFatigue ?? 18) > 45 ? 'warn' : 'good'} />],
                ['Motivation', <Bar key="mot" value={season.playerMotivation ?? 80} tone="good" />],
                ['Injuries', injuries.length > 0 ? injuries.map((i) => i.type).join(', ') : 'Healthy'],
              ]}
            />
            <div className="row tight mt" style={{ alignItems: 'center', gap: 6 }}>
              <span className="small dim">Effort pace:</span>
              {(['light', 'balanced', 'hard'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`small${(season.effortLevel ?? 'balanced') === lvl ? ' primary' : ''}`}
                  onClick={() => {
                    void mutate((s) => {
                      if (s.pathways?.activeTuf) s.pathways.activeTuf.effortLevel = lvl;
                    });
                  }}
                >
                  {lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                </button>
              ))}
            </div>
            <p className="small faint mt">
              Your TUF coach plans each week's training automatically. Your original coach returns automatically when the season ends.
            </p>
          </Panel>

          <Panel title="Next matchup & progress">
            {upcomingPlayerMatch ? (
              <>
                <p>
                  <strong>{upcomingPlayerMatch.round.toUpperCase()}</strong>
                  {upcomingPlayerMatch.date ? ` · ${formatDate(upcomingPlayerMatch.date)}` : ''}
                </p>
                <p className="small">
                  {save.fighters[upcomingPlayerMatch.fighterAId]?.name ?? upcomingPlayerMatch.fighterAId} vs{' '}
                  {save.fighters[upcomingPlayerMatch.fighterBId]?.name ?? upcomingPlayerMatch.fighterBId}
                </p>
                {upcomingPlayerMatch.boutId && playerBoutReady ? (
                  <div className="row mt" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() => navigate(`/fight/${upcomingPlayerMatch.boutId}`)}
                    >
                      Watch live bout
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => {
                        const res = mutate((s) => simulatePlayerBout(s, upcomingPlayerMatch.boutId!, []));
                        if (res) {
                          const winName = res.winnerId ? sName(save, res.winnerId) : 'Draw';
                          showToast(`TUF result: ${winName}`, res.winnerId === me.id ? 'good' : 'info');
                        }
                      }}
                    >
                      Quick simulate
                    </button>
                  </div>
                ) : (
                  <p className="small dim mt">Advance the calendar to prepare with your team until fight night.</p>
                )}
              </>
            ) : (
              <p className="small dim">
                Your run in the bracket has concluded. You remain inside the TUF House supporting your team until the finale wraps up on {season.endDate ? formatDate(season.endDate) : 'season end'}.
              </p>
            )}
            {(season.coachFeedback?.length ?? 0) > 0 && (
              <div className="mt">
                <h3>Coach feedback</h3>
                <ul className="plain small dim">
                  {season.coachFeedback!.slice(0, 3).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>

        <div className="grid c2 mt">
          <Panel title={`${season.coaches.teamAName}${myTeam === 'A' ? ' (Your team)' : ''}`}>
            <p className="small">
              Coach: {renderCoachLink(season.coaches.teamACoach, season.coaches.teamACoachId)}{' '}
              {season.coaches.teamAStyleLabel && <span className="dim">({season.coaches.teamAStyleLabel})</span>}
            </p>
            <div className="mb mt">
              <span className="small dim">Team morale: {season.teamMoraleA}</span>
              <Bar value={season.teamMoraleA} tone={season.teamMoraleA >= 65 ? 'good' : 'warn'} />
            </div>
            <ul className="plain small">
              {teamA.map((p) => {
                const f = save.fighters[p.fighterId];
                return (
                  <li key={p.fighterId} style={{ padding: '4px 0' }}>
                    {f ? <FighterLink fighter={f} /> : p.name}{' '}
                    {p.isPlayer && <span className="tag">You</span>}
                    {f && <span className="dim"> · Ovr {ovrDisplayed(f.ratings)}</span>}
                    {p.eliminatedRound !== null ? (
                      <span className="bad"> · Eliminated (R{p.eliminatedRound})</span>
                    ) : (
                      <span className="good"> · Active</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title={`${season.coaches.teamBName}${myTeam === 'B' ? ' (Your team)' : ''}`}>
            <p className="small">
              Coach: {renderCoachLink(season.coaches.teamBCoach, season.coaches.teamBCoachId)}{' '}
              {season.coaches.teamBStyleLabel && <span className="dim">({season.coaches.teamBStyleLabel})</span>}
            </p>
            <div className="mb mt">
              <span className="small dim">Team morale: {season.teamMoraleB}</span>
              <Bar value={season.teamMoraleB} tone={season.teamMoraleB >= 65 ? 'good' : 'warn'} />
            </div>
            <ul className="plain small">
              {teamB.map((p) => {
                const f = save.fighters[p.fighterId];
                return (
                  <li key={p.fighterId} style={{ padding: '4px 0' }}>
                    {f ? <FighterLink fighter={f} /> : p.name}{' '}
                    {p.isPlayer && <span className="tag">You</span>}
                    {f && <span className="dim"> · Ovr {ovrDisplayed(f.ratings)}</span>}
                    {p.eliminatedRound !== null ? (
                      <span className="bad"> · Eliminated (R{p.eliminatedRound})</span>
                    ) : (
                      <span className="good"> · Active</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        {(season.weeklyPlan?.length ?? 0) > 0 && (
          <div className="mt">
            <Panel title={`Coach-planned training schedule (Week ${season.currentWeek ?? 1})`} flush>
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Session</th>
                    <th>Focus</th>
                    <th className="num">Intensity</th>
                  </tr>
                </thead>
                <tbody>
                  {season.weeklyPlan!.map((s) => (
                    <tr key={s.date} className={s.date === save.date ? 'highlight' : undefined}>
                      <td className="small">{formatDate(s.date)}</td>
                      <td>
                        <strong>{s.title}</strong>
                        <div className="small dim">{s.note}</div>
                      </td>
                      <td className="small">{s.category}</td>
                      <td className="num small">{Math.round(s.intensity * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
        )}

        <div className="grid c2 mt">
          <Panel title="Tournament bracket">
            <ul className="plain small">
              {season.matches.map((m) => {
                const ready = Boolean(m.boutId && !m.winnerId && !m.canceled && m.date && save.date >= m.date);
                const isMine = m.fighterAId === me.id || m.fighterBId === me.id;
                const isBye = m.method === 'bye' || m.fighterAId === m.fighterBId;
                return (
                  <li key={m.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border, #26262e)' }}>
                    <div>
                      <span className="dim">{m.round.toUpperCase()}</span>
                      {m.date && <span className="dim"> · {formatDate(m.date)}</span>}
                    </div>
                    <div>
                      {isBye ? (
                        <><strong>{save.fighters[m.fighterAId]?.name ?? m.fighterAId}</strong> (bye)</>
                      ) : (
                        <>
                          <strong>{save.fighters[m.fighterAId]?.name ?? m.fighterAId}</strong> vs{' '}
                          <strong>{save.fighters[m.fighterBId]?.name ?? m.fighterBId}</strong>
                        </>
                      )}
                    </div>
                    {m.winnerId || m.canceled ? (
                      <div className="dim">{m.summary}</div>
                    ) : ready && isMine && m.boutId ? (
                      <div className="row tight mt" style={{ gap: 6 }}>
                        <Link className="btn small primary" to={`/fight/${m.boutId}`}>
                          Watch live
                        </Link>
                      </div>
                    ) : (
                      <div className="faint">Scheduled</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title="TUF House life">
            {(season.houseLog?.length ?? 0) === 0 ? (
              <p className="small dim">House events will appear as the season progresses.</p>
            ) : (
              <ul className="plain small">
                {season.houseLog!.slice(0, 12).map((ev, idx) => (
                  <li key={`${ev.date}-${idx}`} style={{ padding: '5px 0', borderBottom: '1px solid var(--border, #26262e)' }}>
                    <div>
                      <strong>{ev.title}</strong> <span className="dim">· W{ev.week} ({formatDate(ev.date)})</span>
                    </div>
                    <div className="dim">{ev.detail}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </>
    );
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>The Ultimate Fighter</h1>
        <span className="sub">{DIVISION_BY_ID[me.divisionId].name} · Invite-only reality competition</span>
      </div>

      {invite && !active && (
        <Panel title={`Official Invitation: TUF Season ${invite.season}`}>
          <p>{invite.rationale}</p>
          <KeyValues
            rows={[
              ['Division', DIVISION_BY_ID[invite.divisionId].name],
              ['Season length', `${invite.durationWeeks} weeks`],
              ['Team A coach', renderCoachLink(invite.coaches.teamACoach, invite.coaches.teamACoachId)],
              ['Team B coach', renderCoachLink(invite.coaches.teamBCoach, invite.coaches.teamBCoachId)],
              ['Assigned team', invite.playerTeam === 'A' ? invite.coaches.teamAName : invite.coaches.teamBName],
              ['Reply deadline', formatDate(invite.deadline)],
            ]}
          />
          <div className="row mt" style={{ gap: 8 }}>
            <button
              type="button"
              className="primary"
              onClick={() => {
                const res = mutate((s) => acceptTufInvite(s, me.id));
                if (res) showToast(res.message, res.ok ? 'good' : 'bad');
              }}
            >
              Accept invitation
            </button>
            <button
              type="button"
              onClick={() => {
                const res = mutate((s) => declineTufInvite(s, me.id));
                if (res) showToast(res.message, 'info');
              }}
            >
              Decline
            </button>
          </div>
        </Panel>
      )}

      {active ? (
        renderSeason(active)
      ) : !invite ? (
        <Panel title="Casting status">
          <p>
            The Ultimate Fighter is strictly invite-only. Producers scout active regional pros based on record, wins,
            finishes, skill level, and momentum.
          </p>
          <p className="small mt">
            <strong>Status:</strong> {elig.reason}
          </p>
          <p className="small dim mt">
            Advance your career and keep winning on the regional circuit. When casting opens, an official invitation will arrive in your inbox.
          </p>
        </Panel>
      ) : null}

      {history.length > 0 && (
        <div className="mt">
          <Panel title="Previous TUF seasons">
            <ul className="plain small">
              {history.map((h) => {
                const champName = h.championId ? save.fighters[h.championId]?.name ?? h.championId : 'Unknown';
                return (
                  <li key={`tuf-hist-${h.season}`} style={{ padding: '6px 0', borderBottom: '1px solid var(--border, #26262e)' }}>
                    <strong>Season {h.season}</strong> ({DIVISION_BY_ID[h.divisionId].name}) · Winner: <strong>{champName}</strong> · Signed:{' '}
                    {h.signedFighterIds.length} fighter(s)
                    {h.contractDecisions && h.contractDecisions.some((d) => d.fighterId === me.id) && (
                      <div className="dim">
                        {h.contractDecisions.find((d) => d.fighterId === me.id)?.reason}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="small faint mt">
              Winning TUF is the clearest path to a {PROMOTION_NAME} ({PROMOTION_ABBREVIATION}) deal, while runners-up earn one only with a standout run.
            </p>
          </Panel>
        </div>
      )}
    </div>
  );
}

function sName(save: { fighters: Record<string, { name: string }> }, id: string): string {
  return save.fighters[id]?.name ?? id;
}
