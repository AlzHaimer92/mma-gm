import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RATING_LONG_LABEL } from '@core/types/fighter';
import { daysBetween, formatMoney } from '@core/types/common';
import { gymDisciplineRatings, gymLocation, gymSpecializationBonus, STAFF_ROLE_LABEL, switchGym, GYM_MOVE_REPUTATION_MARGIN, GYM_MOVE_UNHAPPY_BELOW, GYM_MOVE_COLD_COACH_BELOW } from '@core/world/gyms';
import { availablePersonalCoaches, COACH_SPECIALTY_LABEL, firePersonalCoach, hirePersonalCoach } from '@core/world/personal-coach';
import { estimateRatings } from '@core/world/scouting';
import { useGame } from '../store';
import { Bar, DataTable, EstimatedRating, KeyValues, Notice, Panel, Rating } from '../components';
import { DIVISION_BY_ID } from '@core/config/divisions';

export function GymsPage() {
  const save = useGame((s) => s.save)!;
  const gyms = Object.values(save.gyms);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Gyms</h1>
        <span className="sub">{gyms.length} gyms</span>
      </div>
      <Panel flush>
        <DataTable
          rows={gyms}
          rowKey={(g) => g.id}
          initialSort="reputation"
          maxHeight={640}
          rowClass={(g) => (g.isPlayerControlled ? 'highlight' : undefined)}
          columns={[
            { key: 'name', label: 'Gym', sort: (g) => g.name, render: (g) => <Link to={`/gym/${g.id}`}>{g.name}</Link> },
            { key: 'loc', label: 'Location', sort: (g) => gymLocation(g), render: (g) => gymLocation(g) || <span className="faint">Not published</span> },
            { key: 'reputation', label: 'Rep', numeric: true, sort: (g) => g.reputation, render: (g) => <Rating value={g.reputation} /> },
            { key: 'facilities', label: 'Facilities', numeric: true, sort: (g) => g.facilities, render: (g) => <Rating value={g.facilities} /> },
            { key: 'culture', label: 'Culture', numeric: true, sort: (g) => g.culture, render: (g) => <Rating value={g.culture} /> },
            { key: 'safety', label: 'Safety', numeric: true, sort: (g) => g.safety, render: (g) => <Rating value={g.safety} /> },
            { key: 'spar', label: 'Hard sparring', numeric: true, sort: (g) => g.hardSparringTendency, render: (g) => Math.round(g.hardSparringTendency) },
            { key: 'fighters', label: 'Fighters', numeric: true, sort: (g) => g.fighterIds.length, render: (g) => `${g.fighterIds.length}/${g.capacity}` },
            { key: 'champs', label: 'Champions', numeric: true, sort: (g) => g.championsProduced, render: (g) => g.championsProduced },
            {
              key: 'record',
              label: 'Recent',
              sort: (g) => g.recentResults.wins - g.recentResults.losses,
              render: (g) => `${g.recentResults.wins}-${g.recentResults.losses}`,
            },
            { key: 'real', label: 'Source', render: (g) => (g.isReal ? <span className="tag real">named from source</span> : <span className="tag fictional">fictional</span>) },
          ]}
        />
      </Panel>
      <p className="small faint">
        Gym names on records flagged as sourced come from the training affiliation published on official athlete
        profiles. Every attribute on a gym record, including reputation, facilities, culture and finances, is a
        simulated game value.
      </p>
    </div>
  );
}

export function GymPage() {
  const save = useGame((s) => s.save)!;
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const { gymId } = useParams();
  const [confirmMove, setConfirmMove] = useState(false);
  const gym = gymId ? save.gyms[gymId] : null;
  if (!gym) return <div className="page"><Notice kind="bad">Unknown gym.</Notice></div>;

  const roster = gym.fighterIds.map((id) => save.fighters[id]).filter(Boolean);
  // One scouting estimate per fighter, shared by the sort and the cells, rather than one per cell.
  const estimates = new Map(roster.map((f) => [f.id, estimateRatings(save, f)]));
  const est = (id: string) => estimates.get(id)!;
  const staff = gym.staffIds.map((id) => save.staff[id]).filter(Boolean);
  const me = save.player.fighterId ? save.fighters[save.player.fighterId] : null;
  const isFighterMode = save.player.mode === 'fighter' && Boolean(me) && !me!.retired;
  const isMyGym = Boolean(me && me.gymId === gym.id);
  const weeksAtGym = me?.gymJoinedOn ? Math.max(0, daysBetween(me.gymJoinedOn, save.date) / 7) : null;
  const adaptingWeeksLeft = isMyGym && weeksAtGym !== null && weeksAtGym < 12 ? Math.ceil(12 - weeksAtGym) : 0;
  const coachPool = isFighterMode && isMyGym ? availablePersonalCoaches(save) : [];
  // Whether leaving the current room for this one would be understood, stated before the click
  // rather than discovered after it.
  const wouldBeJustified =
    me && me.gymId
      ? gym.reputation > (save.gyms[me.gymId]?.reputation ?? 0) + GYM_MOVE_REPUTATION_MARGIN ||
        me.happiness < GYM_MOVE_UNHAPPY_BELOW ||
        me.relationships.coach < GYM_MOVE_COLD_COACH_BELOW
      : true;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{gym.name}</h1>
        <span className="sub">
          {gymLocation(gym) ? `${gymLocation(gym)} · ` : ''}founded {gym.founded}
        </span>
        {gym.isPlayerControlled && <span className="tag player">your gym</span>}
      </div>

      {adaptingWeeksLeft > 0 && (
        <Notice>
          Still adapting to {gym.name}: about {adaptingWeeksLeft} week{adaptingWeeksLeft === 1 ? '' : 's'} remaining before full home-gym chemistry and coaching benefit kick in.
        </Notice>
      )}

      {me && me.gymId !== gym.id && !me.retired && (
        <Panel title="Train here">
          <p className="small dim">
            {wouldBeJustified
              ? 'Your current room would understand this move.'
              : 'Leaving your current room for this one would burn the bridge: the team takes it personally, and the sport remembers who walks out.'}
          </p>
          {!confirmMove ? (
            <button className="small" onClick={() => setConfirmMove(true)}>
              Consider moving camps
            </button>
          ) : (
            <div className="row">
              <button
                className="small primary"
                onClick={() => {
                  mutate((s) => {
                    const fighter = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                    if (!fighter) return;
                    const result = switchGym(s, fighter, gym.id);
                    showToast(result.message, result.ok ? (result.justified ? 'good' : 'info') : 'bad');
                  });
                  setConfirmMove(false);
                }}
              >
                Move to {gym.name}
              </button>
              <button className="small" onClick={() => setConfirmMove(false)}>
                Stay put
              </button>
            </div>
          )}
        </Panel>
      )}

      {isFighterMode && isMyGym && me && (
        <Panel title="Personal head coach">
          {me.personalCoach ? (
            <div className="mb">
              <KeyValues
                rows={[
                  ['Coach', me.personalCoach.name],
                  ['Specialty', COACH_SPECIALTY_LABEL[me.personalCoach.specialty]],
                  ['Level', <Rating key="lvl" value={me.personalCoach.level} />],
                  ['Experience', `${me.personalCoach.experienceYears} years`],
                  ['Monthly fee', formatMoney(me.personalCoach.monthlyFee)],
                  ['Months together', me.personalCoach.monthsTogether],
                  ['Chemistry', <Bar key="syn" value={me.personalCoach.synergy} />],
                  [
                    'Affiliated gym',
                    me.personalCoach.affiliatedGymId
                      ? (save.gyms[me.personalCoach.affiliatedGymId]?.name ?? 'Former gym')
                      : 'Independent',
                  ],
                ]}
              />
              <div className="row mt">
                <button
                  className="small danger"
                  onClick={() => {
                    mutate((s) => {
                      const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                      if (!f) return;
                      const res = firePersonalCoach(f);
                      showToast(res.message, res.ok ? 'info' : 'bad');
                    });
                  }}
                >
                  Part ways with coach
                </button>
              </div>
            </div>
          ) : (
            <p className="small dim mb">
              No personal head coach hired. Hiring one boosts camp coaching quality, skill development, and game plan familiarity as chemistry builds over time.
            </p>
          )}
          <h3>Available personal coaches</h3>
          <table>
            <thead>
              <tr>
                <th>Coach</th>
                <th>Specialty</th>
                <th className="num">Level</th>
                <th className="num">Exp</th>
                <th className="num">Monthly</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {coachPool.map((c) => {
                const current = me.personalCoach?.id === c.id;
                return (
                  <tr key={c.id} className={current ? 'highlight' : undefined}>
                    <td>
                      {c.name}
                      {c.affiliatedGymId && (
                        <div className="small faint">
                          {save.gyms[c.affiliatedGymId]?.name ?? 'Gym-affiliated'}
                        </div>
                      )}
                    </td>
                    <td className="small dim">{COACH_SPECIALTY_LABEL[c.specialty]}</td>
                    <td className="num"><Rating value={c.level} /></td>
                    <td className="num small dim">{c.experienceYears}y</td>
                    <td className="num small">{formatMoney(c.monthlyFee)}</td>
                    <td className="num">
                      <button
                        className="small"
                        disabled={current}
                        onClick={() => {
                          mutate((s) => {
                            const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                            if (!f) return;
                            const res = hirePersonalCoach(s, f, c);
                            showToast(res.message, res.ok ? 'good' : 'bad');
                          });
                        }}
                      >
                        {current ? 'Hired' : 'Hire'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      <div className="grid c3">
        <Panel title="Profile">
          <KeyValues
            rows={[
              ['Reputation', <Bar key="r" value={gym.reputation} />],
              ['Facilities', <Bar key="f" value={gym.facilities} />],
              ['Culture', <Bar key="c" value={gym.culture} />],
              ['Safety', <Bar key="s" value={gym.safety} />],
              ['Hard sparring', <Bar key="h" value={gym.hardSparringTendency} tone={gym.hardSparringTendency > 65 ? 'bad' : 'good'} />],
              ['Capacity', `${roster.length} of ${gym.capacity}`],
              ['Revenue share', `${gym.revenueSharePct}%`],
              ['Balance', formatMoney(gym.balance)],
              ['Champions produced', gym.championsProduced],
              ['Ranked fighters produced', gym.rankedProduced],
              ['Specializations', gym.specializations.map((s) => RATING_LONG_LABEL[s]).join(', ')],
            ]}
          />
          <p className="provenance">{gym.note}</p>
        </Panel>

        <Panel title="Training partners">
          <table>
            <tbody>
              {(Object.keys(gym.trainingPartners) as (keyof typeof gym.trainingPartners)[]).map((k) => (
                <tr key={k}>
                  <td>{RATING_LONG_LABEL[k]}</td>
                  <td style={{ width: 100 }}>
                    <Bar value={gym.trainingPartners[k]} />
                  </td>
                  <td className="num">{Math.round(gym.trainingPartners[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Staff" flush>
          <table>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="small dim">{STAFF_ROLE_LABEL[s.role]}</td>
                  <td className="num">
                    <Rating value={s.quality} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      {(() => {
        const disc = gymDisciplineRatings(save, gym);
        const rows: [string, number][] = [
          ['Wrestling', disc.wrestling],
          ['BJJ / Grappling', disc.bjj],
          ['Boxing', disc.boxing],
          ['Kickboxing', disc.kickboxing],
          ['Muay Thai', disc.muayThai],
          ['MMA', disc.mma],
          ['Strength & Conditioning', disc.sc],
          ['Jeet Kune Do (JKD)', disc.jkd],
          ['Stockton Pressure Fighting', disc.stocktonPressure],
        ];
        const boosted = (Object.keys(gym.trainingPartners) as (keyof typeof gym.trainingPartners)[])
          .map((k) => ({ key: k, bonus: gymSpecializationBonus(save, gym, k) }))
          .sort((a, b) => b.bonus - a.bonus);
        const estimatedWeeklyFee = Math.round(600 + gym.reputation * 18 + gym.facilities * 10);
        return (
          <div className="grid c2">
            <Panel title="Discipline ratings">
              <table>
                <tbody>
                  {rows.map(([label, val]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td style={{ width: 120 }}><Bar value={val} /></td>
                      <td className="num"><Rating value={val} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel title="Expected training benefits">
              <KeyValues
                rows={[
                  ['Best development areas', boosted.slice(0, 3).map((x) => `${RATING_LONG_LABEL[x.key]} (${x.bonus >= 1 ? '+' : ''}${Math.round((x.bonus - 1) * 100)}%)`).join(', ')],
                  ['Estimated camp cost / wk', formatMoney(estimatedWeeklyFee)],
                  ['Revenue share', `${gym.revenueSharePct}%`],
                  ['Coach roster size', `${staff.length} coach${staff.length === 1 ? '' : 'es'}`],
                  ['Top coach rating', staff.length > 0 ? Math.max(...staff.map((c) => c.quality)) : 'N/A'],
                ]}
              />
              <p className="small dim mt">
                Training here weights weekly skill gains toward the gym&apos;s strongest disciplines and specialist coaches, while still allowing balanced growth across every layer.
              </p>
            </Panel>
          </div>
        );
      })()}

      <Panel title="Fighters" flush>
        <DataTable
          rows={roster}
          rowKey={(f) => f.id}
          initialSort="ovr"
          columns={[
            { key: 'name', label: 'Fighter', sort: (f) => f.name, render: (f) => <Link to={`/fighter/${f.id}`}>{f.name}</Link> },
            { key: 'div', label: 'Div', sort: (f) => f.divisionId, render: (f) => <Link to={`/division/${f.divisionId}`}>{DIVISION_BY_ID[f.divisionId]?.abbr ?? f.divisionId}</Link> },
            { key: 'rank', label: 'Rk', numeric: true, sort: (f) => (f.isChampion ? 0 : (f.ranking ?? 99)), render: (f) => (f.isChampion ? 'C' : (f.ranking ?? '-')) },
            {
              key: 'ovr',
              label: 'Ovr',
              numeric: true,
              sort: (f) => est(f.id).ovr,
              render: (f) => {
                const e = est(f.id);
                return <EstimatedRating estimate={e.ovr} low={e.exact ? undefined : e.ovrLow} high={e.exact ? undefined : e.ovrHigh} />;
              },
            },
            { key: 'pot', label: 'Pot', numeric: true, sort: (f) => est(f.id).pot, render: (f) => <Rating value={est(f.id).pot} /> },
            { key: 'happy', label: 'Happiness', numeric: true, sort: (f) => f.happiness, render: (f) => <Bar value={f.happiness} /> },
          ]}
          empty="No fighters currently train here."
        />
      </Panel>
    </div>
  );
}
