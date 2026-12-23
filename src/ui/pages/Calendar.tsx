import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PROMOTION_ABBREVIATION, PROMOTION_NAME } from '@core/config/branding';
import { DIVISION_BY_ID } from '@core/config/divisions';
import { FEATURED_PROMOTION_IDS, PFL_PROMOTION_ID } from '@core/config/regional';
import { daysBetween, formatDate } from '@core/types/common';
import { METHOD_LABEL } from '@core/types/fight';
import { promotionConfig } from '@core/world/regional';
import { useGame } from '../store';
import { Panel } from '../components';
import { headliner } from '../headliner';
import { scheduledBoutCount, scheduledBoutLabel } from '../bouts';

const MAIN_ORG_KEY = 'ufc';

export function CalendarPage() {
  const save = useGame((s) => s.save)!;
  const [orgFilter, setOrgFilter] = useState<string>('all');
  const playerId = save.player.fighterId;
  const playerFighter = playerId ? save.fighters[playerId] : null;
  const playerOrgKey = playerFighter?.circuit ? playerFighter.circuit.replace(':am', '') : MAIN_ORG_KEY;
  const playerOrgLabel = playerOrgKey === MAIN_ORG_KEY ? PROMOTION_ABBREVIATION : (promotionConfig(playerOrgKey)?.abbreviation ?? playerOrgKey);

  const eventOrgKey = (promotionId?: string | null) => (promotionId ? promotionId : MAIN_ORG_KEY);
  const eventOrgLabel = (promotionId?: string | null) => {
    if (!promotionId) return PROMOTION_ABBREVIATION;
    return promotionConfig(promotionId)?.abbreviation ?? promotionId;
  };
  const eventOrgName = (promotionId?: string | null) => {
    if (!promotionId) return PROMOTION_NAME;
    return promotionConfig(promotionId)?.name ?? promotionId;
  };

  const activeOrgKeys = Array.from(
    new Set([
      MAIN_ORG_KEY,
      PFL_PROMOTION_ID,
      ...FEATURED_PROMOTION_IDS,
      ...Object.keys(save.regional?.circuits ?? {}),
      ...Object.values(save.events).map((e) => eventOrgKey(e.promotionId)),
    ])
  );

  const matchesFilter = (promotionId?: string | null) => {
    const key = eventOrgKey(promotionId);
    if (orgFilter === 'all') return true;
    if (orgFilter === 'mine') return key === playerOrgKey;
    return key === orgFilter;
  };

  const upcoming = Object.values(save.events)
    .filter((e) => e.status === 'announced' && matchesFilter(e.promotionId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const past = Object.values(save.events)
    .filter((e) => e.status === 'completed' && matchesFilter(e.promotionId))
    .sort((a, b) => (a.date > b.date ? -1 : 1))
    .slice(0, 60);

  const mainOf = (eventId: string) => headliner(save, save.events[eventId]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Calendar</h1>
        <span className="sub">{formatDate(save.date)} · All organizations</span>
      </div>

      <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 12, alignItems: 'center' }}>
        <button type="button" className={orgFilter === 'all' ? 'small primary' : 'small'} onClick={() => setOrgFilter('all')}>
          All orgs
        </button>
        <button type="button" className={orgFilter === 'mine' ? 'small primary' : 'small'} onClick={() => setOrgFilter('mine')}>
          My org ({playerOrgLabel})
        </button>
        {activeOrgKeys.map((key) => {
          const label = key === MAIN_ORG_KEY ? PROMOTION_ABBREVIATION : (promotionConfig(key)?.abbreviation ?? key);
          return (
            <button
              key={key}
              type="button"
              className={orgFilter === key ? 'small primary' : 'small'}
              onClick={() => setOrgFilter(key)}
              title={key === MAIN_ORG_KEY ? PROMOTION_NAME : (promotionConfig(key)?.name ?? key)}
            >
              {label}
            </button>
          );
        })}
      </div>

      <Panel title={`Upcoming (${upcoming.length})`} flush>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th className="num">In</th>
              <th>Org</th>
              <th>Event</th>
              <th className="col-wide">Location</th>
              <th className="d-only">Main event</th>
              <th className="num col-wide">Bouts</th>
              <th className="col-wide">Tier</th>
            </tr>
          </thead>
          <tbody>
            {upcoming.length === 0 && (
              <tr>
                <td className="faint small" colSpan={8}>
                  No events scheduled for this filter.
                </td>
              </tr>
            )}
            {upcoming.map((e) => {
              const main = mainOf(e.id);
              const a = main ? save.fighters[main.fighterAId] : null;
              const b = main ? save.fighters[main.fighterBId] : null;
              const playerOnCard = playerId
                ? e.boutIds.some((id) => {
                    const bt = save.bouts[id];
                    return bt && (bt.fighterAId === playerId || bt.fighterBId === playerId);
                  })
                : false;
              const orgKey = eventOrgKey(e.promotionId);
              const isMyOrg = orgKey === playerOrgKey;
              const n = scheduledBoutCount(save, e);
              const mainLine =
                a && b ? (
                  <>
                    {a.name} against {b.name}
                    {main?.isTitleFight && <span className="tag champ" style={{ marginLeft: 4 }}>title</span>}
                    {main?.isInterimTitleFight && <span className="tag interim" style={{ marginLeft: 4 }}>interim</span>}
                    {main?.regionalTitle && <span className="tag champ" style={{ marginLeft: 4 }}>title</span>}
                    {main && <span className="dim"> · {DIVISION_BY_ID[main.divisionId].abbr}</span>}
                  </>
                ) : (
                  <span className="faint">card not yet announced</span>
                );
              return (
                <tr key={e.id} className={playerOnCard ? 'highlight' : undefined}>
                  <td className="nowrap">{formatDate(e.date)}</td>
                  <td className="num dim">{daysBetween(save.date, e.date)}d</td>
                  <td className="nowrap">
                    <span className={`tag ${isMyOrg ? 'good' : ''}`} title={eventOrgName(e.promotionId)}>
                      {eventOrgLabel(e.promotionId)}
                    </span>
                  </td>
                  <td>
                    <Link to={`/event/${e.id}`}>{e.name}</Link>
                    <div className="small m-only cal-main">
                      {mainLine}
                      {n > 0 && <span className="dim"> · {scheduledBoutLabel(save, e)}</span>}
                    </div>
                  </td>
                  <td className="dim small col-wide">
                    {e.city}, {e.country}
                  </td>
                  <td className="small d-only">{mainLine}</td>
                  <td className="num col-wide">{n > 0 ? n : <span className="faint">TBA</span>}</td>
                  <td className="small dim col-wide">{e.tier.replace('-', ' ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel title={`Completed events (${past.length})`} flush>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Org</th>
              <th>Event</th>
              <th className="col-wide">Location</th>
              <th>Main event result</th>
              <th className="num col-wide">Bouts</th>
              <th className="num col-wide">Attendance</th>
            </tr>
          </thead>
          <tbody>
            {past.length === 0 && (
              <tr>
                <td className="faint small" colSpan={7}>
                  No events have been contested yet for this filter.
                </td>
              </tr>
            )}
            {past.map((e) => {
              const main = mainOf(e.id);
              const result = main ? (save.history.results[main.resultId ?? main.id] ?? null) : null;
              const isMyOrg = eventOrgKey(e.promotionId) === playerOrgKey;
              return (
                <tr key={e.id}>
                  <td className="nowrap">{formatDate(e.date)}</td>
                  <td className="nowrap">
                    <span className={`tag ${isMyOrg ? 'good' : ''}`} title={eventOrgName(e.promotionId)}>
                      {eventOrgLabel(e.promotionId)}
                    </span>
                  </td>
                  <td>
                    <Link to={`/event/${e.id}`}>{e.name}</Link>
                  </td>
                  <td className="dim small col-wide">{e.city}</td>
                  <td className="small wrap">
                    {result ? (
                      <>
                        {result.winnerId ? (
                          <Link to={`/fighter/${result.winnerId}`}>{save.fighters[result.winnerId]?.name}</Link>
                        ) : (
                          'Draw'
                        )}{' '}
                        <span className="dim">
                          {METHOD_LABEL[result.method]} R{result.endRound}
                        </span>
                      </>
                    ) : (
                      <span className="faint">no result recorded</span>
                    )}
                  </td>
                  <td className="num col-wide">{e.boutIds.length}</td>
                  <td className="num dim col-wide">{e.attendance ? e.attendance.toLocaleString('en-US') : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
