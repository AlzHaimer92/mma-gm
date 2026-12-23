import { useState } from 'react';
import type { Fighter } from '@core/types/fighter';
import { isAmateurFighter, promotionConfig } from '@core/world/regional';
import { Link, useParams } from 'react-router-dom';
import { DIVISION_BY_ID } from '@core/config/divisions';
import { BUILDS, BUILD_LIST } from '@core/config/builds';
import {
  MAX_FAVORITE_SUBMISSIONS,
  sanitizeFavoriteSubmissions,
  SUBMISSION_BY_ID,
  SUBMISSION_CATALOG,
  SUBMISSION_CATEGORIES,
} from '@core/config/submissions';
import { ageOn, daysBetween, formatDate, formatHeight, formatMoney, formatNumber, toDayNumber, type BuildType } from '@core/types/common';
import { METHOD_LABEL, type FightResult, type SubmissionName } from '@core/types/fight';
import { ovrDisplayed, RATING_KEYS, RATING_LONG_LABEL } from '@core/types/fighter';
import {
  BACKGROUND_BY_ID,
  FIGHTING_BACKGROUNDS,
  SIGNATURE_TECHNIQUE_BY_ID,
  signaturesForBackground,
  type FightingBackgroundId,
} from '@core/config/backgrounds';
import {
  availableCombosForBackground,
  COMBO_BY_ID,
  COMBO_DISCIPLINE_LABEL,
  MAX_FAVORITE_COMBOS,
  sanitizeFavoriteCombos,
  type ComboDiscipline,
} from '@core/config/combos';
import { COACH_SPECIALTY_LABEL } from '@core/world/personal-coach';
import {
  deriveMovementStyle,
  ensureSubAttributes,
  MOVEMENT_STYLE_META,
  MOVEMENT_STYLES,
  SUB_ATTRIBUTE_DESC,
  SUB_ATTRIBUTE_GROUPS,
  SUB_ATTRIBUTE_LABEL,
  type MovementStyle,
} from '@core/config/attributes';
import { healthReport } from '@core/world/health';
import { deriveFighterStatus, FIGHTER_STATUS_LABEL, statusTone } from '@core/world/status';
import { estimateRatings, scoutingReport } from '@core/world/scouting';
import { happinessFactors } from '@core/world/gyms';
import { Rng } from '@core/rng';
import {
  activityReport,
  availableSocialActions,
  performSocialAction,
  publicLabelText,
  socialActionAllowance,
  SOCIAL_ACTIONS_PER_WEEK,
} from '@core/world/identity';
import { totalFollowers } from '@core/types/identity';
import { computeLeverage } from '@core/world/economy';
import { displayedPot } from '@core/world/pot';
import { deriveFighterProfile, deriveStrengthsWeaknesses } from '@core/world/profiles';
import { useGame } from '../store';
import { Bar, DataTable, EstimatedRating, KeyValues, LineChart, Notice, Panel, Rating, RealTag, Tabs } from '../components';

/**
 * The real fighter's official career numbers, as published on their athlete profile. They describe
 * the career before this save and never change inside it, so they sit beside the simulated career
 * rather than inside it.
 */
function OfficialStatsPanel({ stats, fighterName }: { stats: NonNullable<Fighter['officialStats']>; fighterName: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const v = (n: number | null, suffix = '', digits = 2) => (n === null || n === undefined ? 'Not published' : `${Number(n).toFixed(digits)}${suffix}`);
  const pct = (n: number | null) => (n === null || n === undefined ? 'Not published' : `${Math.round(n)}%`);
  // Saves made from the first build of this snapshot hold placeholder values the profile renders when
  // it has no data: 0% takedown accuracy beside landed takedowns, a 00:00 fight time and a 0/0/0
  // strike diagram. The snapshot no longer writes them, and these guards keep older saves honest.
  const takedownAccuracy = stats.takedownAccuracyPct === 0 && (stats.takedownAvgPer15 ?? 0) > 0 ? null : stats.takedownAccuracyPct;
  const fightTime = stats.avgFightTime && !/^0+:00$/.test(stats.avgFightTime) ? stats.avgFightTime : null;
  const sums = (parts: Record<string, number> | null) => Boolean(parts) && Object.values(parts!).reduce((t, x) => t + x, 0) > 0;
  const rates: [string, string][] = [
    ['Significant strikes landed per minute', v(stats.sigStrLandedPerMin)],
    ['Significant strikes absorbed per minute', v(stats.sigStrAbsorbedPerMin)],
    ['Striking accuracy', pct(stats.sigStrAccuracyPct)],
    ['Striking defence', pct(stats.sigStrDefensePct)],
    ['Takedowns per fifteen minutes', v(stats.takedownAvgPer15)],
    ['Takedown accuracy', pct(takedownAccuracy)],
    ['Takedown defence', pct(stats.takedownDefensePct)],
    ['Submission attempts per fifteen minutes', v(stats.submissionAvgPer15)],
    ['Knockdowns per fifteen minutes', v(stats.knockdownAvgPer15)],
  ];
  // A profile with no rate data at all reads better as one line than as nine identical ones.
  const rows: [string, string][] = rates.every(([, x]) => x === 'Not published') ? [['Rates and percentages', 'Not published']] : rates;
  rows.push(['Average fight time', fightTime ?? 'Not published']);
  if (stats.firstRoundFinishes !== null) rows.push(['First round finishes', String(stats.firstRoundFinishes)]);
  if (stats.winMethod) rows.push(['Wins by method', `${stats.winMethod.ko} KO or TKO, ${stats.winMethod.sub} submission, ${stats.winMethod.dec} decision`]);
  if (stats.strikeTarget && sums(stats.strikeTarget)) rows.push(['Where strikes land', `head ${stats.strikeTarget.head}%, body ${stats.strikeTarget.body}%, legs ${stats.strikeTarget.leg}%`]);
  if (stats.strikePosition && sums(stats.strikePosition)) rows.push(['Where strikes are thrown', `standing ${stats.strikePosition.standing}%, clinch ${stats.strikePosition.clinch}%, ground ${stats.strikePosition.ground}%`]);
  if (stats.fightingStyle) rows.push(['Fighting style', stats.fightingStyle]);
  if (stats.trainsAt) rows.push(['Trains at', stats.trainsAt]);
  if (stats.placeOfBirth) rows.push(['Place of birth', stats.placeOfBirth.replace(/&amp;/g, '&')]);
  // The source records the card a fighter was found on, which can be one booked after the snapshot.
  // The save never runs that card, so it is not presented as the last one they fought on.
  const snapshotDay = stats.fetchedAt.slice(0, 10);
  const lastCard = stats.lastEventDate && stats.lastEventDate <= snapshotDay ? stats.lastEventDate : null;
  const bookedCard = stats.nextEventDate ?? (stats.lastEventDate && stats.lastEventDate > snapshotDay ? stats.lastEventDate : null);
  if (lastCard) rows.push(['Last seen on a card', formatDate(lastCard)]);
  if (bookedCard) rows.push(['Booked on a card at snapshot time', formatDate(bookedCard)]);
  return (
    <Panel title="Official career statistics">
      {stats.imageUrl && !imgFailed && (
        <div className="fighter-photo-wrap">
          <img
            className="fighter-photo"
            src={stats.imageUrl}
            alt={fighterName}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
          <div className="fighter-photo-credit">
            <div>Official athlete profile portrait</div>
            <a href={stats.imageSourceUrl ?? stats.sourceUrl} target="_blank" rel="noreferrer">
              ufc.com profile source
            </a>
          </div>
        </div>
      )}
      <KeyValues rows={rows} />
      <p className="provenance">
        Sourced from the official athlete profile, fetched {stats.fetchedAt.slice(0, 10)}. These are the real career before this
        save began. The six ratings are derived from them, and nothing in the simulation changes them.
      </p>
    </Panel>
  );
}

export function FighterPage() {
  const save = useGame((s) => s.save)!;
  const { fighterId } = useParams();
  const [tab, setTab] = useState('overview');
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const [socialLog, setSocialLog] = useState<string[]>([]);
  const [editingFavSubs, setEditingFavSubs] = useState(false);
  const [editingBuild, setEditingBuild] = useState(false);
  const [editingStyle, setEditingStyle] = useState(false);
  const [editingFavCombos, setEditingFavCombos] = useState(false);
  const [editingSignatures, setEditingSignatures] = useState(false);
  const fighter = fighterId ? save.fighters[fighterId] : null;

  if (!fighter) {
    return (
      <div className="page">
        <Notice kind="bad">No fighter with that identifier exists in this save.</Notice>
      </div>
    );
  }

  const est = estimateRatings(save, fighter);
  const division = DIVISION_BY_ID[fighter.divisionId];
  const age = ageOn(fighter.birthDate, save.date) ?? fighter.ageAtSnapshot;
  const gym = fighter.gymId ? save.gyms[fighter.gymId] : null;
  const contract = fighter.contractId ? save.contracts[fighter.contractId] : null;
  const isMine =
    save.player.fighterId === fighter.id ||
    Boolean(save.player.fighterIds?.includes(fighter.id)) ||
    (save.player.gymId !== null && fighter.gymId === save.player.gymId);
  const results: FightResult[] = fighter.boutIds
    .map((id) => save.history.results[id])
    .filter(Boolean)
    .sort((a, b) => (a.date > b.date ? -1 : 1));

  const historyPoints = fighter.ratingHistory.map((h) => ({ x: toDayNumber(h.date), y: h.ovr }));
  const potPoints = fighter.ratingHistory.map((h) => ({ x: toDayNumber(h.date), y: h.pot }));
  const lngPoints = fighter.ratingHistory.map((h) => ({ x: toDayNumber(h.date), y: h.longevity }));
  const scout = scoutingReport(save, fighter);

  return (
    <div className="page">
      <div className="page-head">
        <h1>
          {fighter.name}
          {fighter.nickname ? <span className="dim" style={{ fontWeight: 400 }}> "{fighter.nickname}"</span> : null}
        </h1>
        <span className="sub">
          {division.name} · {fighter.isChampion ? 'Champion' : fighter.ranking ? `Ranked ${fighter.ranking}` : 'Unranked'}
          {fighter.pfpRanking ? ` · PFP ${fighter.pfpRanking}` : ''}
        </span>
        <RealTag fighter={fighter} />
        {(() => {
          const v = deriveFighterStatus(save, fighter);
          const tone = statusTone(v.status);
          return (
            <span className={`tag ${tone === 'dim' ? '' : tone}`} title={`${v.detail} Source: ${v.evidence}.`}>
              {FIGHTER_STATUS_LABEL[v.status]}
            </span>
          );
        })()}
        {fighter.hallOfFameYear && <span className="tag champ">Hall of Fame {fighter.hallOfFameYear}</span>}
      </div>

      <Tabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'history', label: `Fight history (${results.length})` },
          { key: 'development', label: 'Development' },
          { key: 'identity', label: 'Identity' },
          { key: 'health', label: 'Health' },
          { key: 'data', label: 'Data and sources' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="grid c3">
          <Panel title="Ratings">
            <table>
              <tbody>
                {RATING_KEYS.map((k) => (
                  <tr key={k}>
                    <td>{RATING_LONG_LABEL[k]}</td>
                    <td style={{ width: 70 }}>
                      <Bar value={est.ratings[k]} />
                    </td>
                    <td className="num">
                      <EstimatedRating
                        estimate={est.ratings[k]}
                        low={est.exact ? undefined : est.low[k]}
                        high={est.exact ? undefined : est.high[k]}
                      />
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <strong>Ovr</strong>
                  </td>
                  <td>
                    <Bar value={est.ovr} />
                  </td>
                  <td className="num">
                    <EstimatedRating estimate={est.ovr} low={est.exact ? undefined : est.ovrLow} high={est.exact ? undefined : est.ovrHigh} />
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Pot</strong>
                  </td>
                  <td>
                    <Bar value={est.pot} />
                  </td>
                  <td className="num">
                    <Rating value={est.pot} />
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Longevity</strong>
                  </td>
                  <td>
                    <Bar value={fighter.longevity} />
                  </td>
                  <td className="num">
                    <Rating value={fighter.longevity} />
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="small faint mt">
              Core six ratings stay separate from the 14 detailed attributes. Ovr uses style-weighted calculation across all 20 attributes. Longevity is not part of Ovr.
            </p>
            {!est.exact && <p className="small dim">{scout.headline}</p>}
          </Panel>

          <Panel title="Detailed Attributes (14)">
            {(() => {
              const subs = ensureSubAttributes(fighter);
              return (
                <>
                  {SUB_ATTRIBUTE_GROUPS.map((group) => (
                    <div key={group.key} style={{ marginBottom: 8 }}>
                      <div className="small" style={{ fontWeight: 600, marginBottom: 3 }}>
                        {group.label}
                      </div>
                      <table>
                        <tbody>
                          {group.keys.map((k) => (
                            <tr key={k} title={SUB_ATTRIBUTE_DESC[k]}>
                              <td>{SUB_ATTRIBUTE_LABEL[k]}</td>
                              <td style={{ width: 64 }}>
                                <Bar value={subs[k]} />
                              </td>
                              <td className="num">
                                <Rating value={subs[k]} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                  <p className="small faint">
                    Detailed attributes shape execution, timing, defense, and tactical reads inside the simulation. Scale: 0 to 90.
                  </p>
                </>
              );
            })()}
          </Panel>

          <Panel title="Profile">
            <KeyValues
              rows={[
                ['Age', age ?? 'Unknown'],
                [
                  'Date of birth',
                  // A real fighter's birth date is estimated from the published age so they age in the
                  // save. It is not a fact about the person, so it is never shown as one.
                  fighter.birthDate && !fighter.birthDateEstimated ? (
                    formatDate(fighter.birthDate)
                  ) : (
                    <span className="faint">Not published</span>
                  ),
                ],
                ['Height', formatHeight(fighter.heightIn)],
                ['Reach', fighter.reachIn ? `${fighter.reachIn}"` : <span className="faint">Unknown</span>],
                ['Leg reach', fighter.legReachIn ? `${fighter.legReachIn}"` : <span className="faint">Unknown</span>],
                ['Stance', fighter.stance],
                ['Build', isMine ? (
                  <span key="build-edit" className="row tight" style={{ gap: 6, alignItems: 'center' }}>
                    <span>{BUILDS[fighter.build]?.label ?? fighter.build}</span>
                    <button type="button" className="small" onClick={() => setEditingBuild((v) => !v)}>
                      {editingBuild ? 'Done' : 'Edit'}
                    </button>
                  </span>
                ) : (BUILDS[fighter.build]?.label ?? fighter.build)],
                ['Walking weight', `${Math.round(fighter.walkingWeightLb)} lb`],
                ['Country', fighter.country],
                ['Hometown', fighter.hometown ?? <span className="faint">Unknown</span>],
                ['Gym', gym ? <Link key="g" to={`/gym/${gym.id}`}>{gym.name}</Link> : <span className="faint">None</span>],
                ['Personal coach', fighter.personalCoach
                  ? `${fighter.personalCoach.name} (${COACH_SPECIALTY_LABEL[fighter.personalCoach.specialty]}, lvl ${fighter.personalCoach.level})`
                  : <span className="faint">None</span>],
                ['Octagon debut', fighter.octagonDebut ?? <span className="faint">Unknown</span>],
              ]}
            />
            {isMine && editingBuild && (
              <div className="mt" style={{ borderTop: '1px solid var(--border, #2b2b33)', paddingTop: 8 }}>
                <label className="small" style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Body build
                </label>
                <select
                  value={fighter.build}
                  onChange={(e) => {
                    const nextBuild = e.target.value as BuildType;
                    if (!BUILDS[nextBuild]) return;
                    void mutate((st) => {
                      const target = st.fighters[fighter.id];
                      if (target) target.build = nextBuild;
                    });
                  }}
                >
                  {BUILD_LIST.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <p className="small dim mt">{BUILDS[fighter.build]?.description}</p>
              </div>
            )}
          </Panel>

          {fighter.officialStats && <OfficialStatsPanel stats={fighter.officialStats} fighterName={fighter.name} />}
          <Panel title="Record and standing">
            <KeyValues
              rows={[
                ['Professional record', `${fighter.record.wins}-${fighter.record.losses}${fighter.record.draws ? `-${fighter.record.draws}` : ''}`],
                ['Promotional record', `${fighter.ufcRecord.wins}-${fighter.ufcRecord.losses}${fighter.ufcRecord.draws ? `-${fighter.ufcRecord.draws}` : ''}`],
                ...(fighter.circuit
                  ? ([['Competes for', `${promotionConfig(fighter.circuit)?.name ?? 'A regional promotion'}${isAmateurFighter(fighter) ? ', amateur' : ''}`]] as [string, string][])
                  : []),
                ...(fighter.amateurRecord
                  ? ([['Amateur record', `${fighter.amateurRecord.wins}-${fighter.amateurRecord.losses}${fighter.amateurRecord.draws ? `-${fighter.amateurRecord.draws}` : ''}`]] as [string, string][])
                  : []),
                ['Wins by strikes', fighter.methods.koWins],
                ['Wins by submission', fighter.methods.subWins],
                ['Wins by decision', fighter.methods.decWins],
                ['Current streak', fighter.winStreak > 0 ? `${fighter.winStreak} wins` : fighter.lossStreak > 0 ? `${fighter.lossStreak} losses` : 'None'],
                ['Ranking', fighter.isChampion ? 'Champion' : fighter.ranking ?? 'Unranked'],
                ['Highest ranking', fighter.highestRanking ?? '-'],
                ['Weeks ranked', fighter.weeksRanked],
                ['Title reigns', fighter.titleReigns],
                ['Title defenses', fighter.titleDefenses],
                ['Last fight', fighter.lastFightDate ? `${formatDate(fighter.lastFightDate)} (${daysBetween(fighter.lastFightDate, save.date)} days ago)` : 'None recorded'],
              ]}
            />
          </Panel>

          <Panel title="Style">
            {(() => {
              const profile = deriveFighterProfile(fighter);
              const sw = deriveStrengthsWeaknesses(fighter);
              const moveStyle = fighter.movementStyle ?? deriveMovementStyle(fighter);
              const moveMeta = MOVEMENT_STYLE_META[moveStyle];
              const baseArtId: FightingBackgroundId = fighter.fightingBackground ?? 'mma';
              const baseArtDef = BACKGROUND_BY_ID[baseArtId] ?? BACKGROUND_BY_ID.mma;
              return (
                <>
                  <div className="row mb" style={{ flexWrap: 'wrap', gap: 4 }}>
                    <span className="tag champ">{profile.primary.label}</span>
                    {profile.secondary && <span className="tag">{profile.secondary.label}</span>}
                    <span className="tag" title={baseArtDef.description}>{baseArtDef.shortLabel}</span>
                    <span className="tag" title={moveMeta.description}>{moveMeta.label}</span>
                    {fighter.styleLabels.map((s) => (
                      <span className="tag" key={s.key}>
                        {s.label}
                      </span>
                    ))}
                  </div>
                  <p className="small dim">{profile.summary}</p>
                  <div className="row mt" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="small">
                      Base Martial Art: <strong>{baseArtDef.label}</strong>
                    </div>
                    {isMine && (
                      <button
                        type="button"
                        className="small"
                        onClick={() => setEditingStyle((v) => !v)}
                      >
                        {editingStyle ? 'Done' : 'Edit'}
                      </button>
                    )}
                  </div>
                  <p className="small faint" style={{ marginTop: 4 }}>
                    Movement style: <strong>{moveMeta.label}</strong> - {moveMeta.description}
                  </p>
                  {isMine && editingStyle && (
                    <div className="mt" style={{ borderTop: '1px solid var(--border, #2b2b33)', paddingTop: 8 }}>
                      <div className="field" style={{ marginBottom: 8 }}>
                        <label className="small" style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
                          Base Martial Art
                        </label>
                        <select
                          value={baseArtId}
                          onChange={(e) => {
                            const nextBg = e.target.value as FightingBackgroundId;
                            if (!BACKGROUND_BY_ID[nextBg]) return;
                            const validSigs = new Set(signaturesForBackground(nextBg).map((s) => s.id));
                            void mutate((st) => {
                              const target = st.fighters[fighter.id];
                              if (!target) return;
                              target.fightingBackground = nextBg;
                              target.signatureTechniques = (target.signatureTechniques ?? []).filter((id) => validSigs.has(id));
                              target.favoriteCombos = sanitizeFavoriteCombos(target.favoriteCombos, nextBg);
                            });
                            showToast(`Base Martial Art updated to ${BACKGROUND_BY_ID[nextBg].label}.`);
                          }}
                        >
                          {FIGHTING_BACKGROUNDS.map((bg) => (
                            <option key={bg.id} value={bg.id}>
                              {bg.label}
                            </option>
                          ))}
                        </select>
                        <p className="small faint" style={{ marginTop: 4 }}>{baseArtDef.description}</p>
                      </div>
                      <div className="field">
                        <label className="small" style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
                          Movement Style
                        </label>
                        <select
                          value={moveStyle}
                          onChange={(e) => {
                            const nextMove = e.target.value as MovementStyle;
                            if (!MOVEMENT_STYLE_META[nextMove]) return;
                            void mutate((st) => {
                              const target = st.fighters[fighter.id];
                              if (target) target.movementStyle = nextMove;
                            });
                            showToast(`Movement Style updated to ${MOVEMENT_STYLE_META[nextMove].label}.`);
                          }}
                        >
                          {MOVEMENT_STYLES.map((ms) => (
                            <option key={ms} value={ms}>
                              {MOVEMENT_STYLE_META[ms].label}
                            </option>
                          ))}
                        </select>
                        <p className="small faint" style={{ marginTop: 4 }}>{moveMeta.description}</p>
                      </div>
                    </div>
                  )}
                  <div className="mt">
                    <div className="small" style={{ fontWeight: 600 }}>Strengths</div>
                    <ul className="small dim" style={{ paddingLeft: 16, margin: '4px 0 8px' }}>
                      {sw.strengths.map((t) => (
                        <li key={t.key}>
                          <strong className="good">{t.label}</strong>: {t.detail}
                        </li>
                      ))}
                    </ul>
                    <div className="small" style={{ fontWeight: 600 }}>Weaknesses</div>
                    <ul className="small dim" style={{ paddingLeft: 16, margin: '4px 0 8px' }}>
                      {sw.weaknesses.map((t) => (
                        <li key={t.key}>
                          <strong className="warn">{t.label}</strong>: {t.detail}
                        </li>
                      ))}
                    </ul>
                    {!isMine && sw.exploitHints.length > 0 && (
                      <>
                        <div className="small" style={{ fontWeight: 600 }}>Scouting gameplan</div>
                        <ul className="small dim" style={{ paddingLeft: 16, margin: '4px 0 0' }}>
                          {sw.exploitHints.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </>
              );
            })()}
            <p className="small faint mt">
              Style profiles describe choices and tendencies derived from the six ratings. They are not extra performance ratings.
            </p>
            <div className="mt">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div className="small" style={{ fontWeight: 600 }}>
                  Favorite submissions ({(fighter.favoriteSubmissions ?? []).length} / {MAX_FAVORITE_SUBMISSIONS})
                </div>
                {isMine && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => setEditingFavSubs((v) => !v)}
                  >
                    {editingFavSubs ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
              {(fighter.favoriteSubmissions ?? []).length === 0 ? (
                <p className="small faint">No favorite submissions selected.</p>
              ) : (
                <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {(fighter.favoriteSubmissions ?? []).map((id) => {
                    const meta = SUBMISSION_BY_ID[id];
                    return (
                      <span className="tag" key={id} title={meta?.note}>
                        {meta?.label ?? id}
                      </span>
                    );
                  })}
                </div>
              )}
              {isMine && editingFavSubs && (
                <div className="mt" style={{ borderTop: '1px solid var(--border, #2b2b33)', paddingTop: 8 }}>
                  <p className="small faint" style={{ marginBottom: 6 }}>
                    Select up to {MAX_FAVORITE_SUBMISSIONS} no-gi MMA submissions to prioritize when legal positions arise.
                  </p>
                  {SUBMISSION_CATEGORIES.map((cat) => (
                    <div key={cat.id} style={{ marginBottom: 8 }}>
                      <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
                        {cat.label}
                      </div>
                      <div className="row tight" style={{ flexWrap: 'wrap', gap: 4 }}>
                        {SUBMISSION_CATALOG.filter((s) => s.category === cat.id).map((sub) => {
                          const current = sanitizeFavoriteSubmissions(fighter.favoriteSubmissions);
                          const active = current.includes(sub.id);
                          const disabled = !active && current.length >= MAX_FAVORITE_SUBMISSIONS;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              className={active ? 'small primary' : 'small'}
                              disabled={disabled}
                              title={sub.note}
                              onClick={() => {
                                const next: SubmissionName[] = active
                                  ? current.filter((x) => x !== sub.id)
                                  : [...current, sub.id];
                                void mutate((st) => {
                                  const target = st.fighters[fighter.id];
                                  if (target) target.favoriteSubmissions = sanitizeFavoriteSubmissions(next);
                                });
                                showToast(active ? `Removed ${sub.label}.` : `Added ${sub.label}.`);
                              }}
                            >
                              {sub.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="mt">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div className="small" style={{ fontWeight: 600 }}>
                  Favorite combos ({(fighter.favoriteCombos ?? []).length} / {MAX_FAVORITE_COMBOS})
                </div>
                {isMine && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => setEditingFavCombos((v) => !v)}
                  >
                    {editingFavCombos ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
              {(fighter.favoriteCombos ?? []).length === 0 ? (
                <p className="small faint">No favorite combos selected.</p>
              ) : (
                <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {(fighter.favoriteCombos ?? []).map((id) => {
                    const def = COMBO_BY_ID[id];
                    return (
                      <span className="tag" key={id} title={def?.description}>
                        {def?.label ?? id}
                      </span>
                    );
                  })}
                </div>
              )}
              {isMine && editingFavCombos && (() => {
                const bg = fighter.fightingBackground ?? 'mma';
                const pool = availableCombosForBackground(bg);
                const disciplines = Array.from(new Set(pool.map((c) => c.discipline))) as ComboDiscipline[];
                const current = sanitizeFavoriteCombos(fighter.favoriteCombos, bg);
                return (
                  <div className="mt" style={{ borderTop: '1px solid var(--border, #2b2b33)', paddingTop: 8 }}>
                    <p className="small faint" style={{ marginBottom: 6 }}>
                      Select up to {MAX_FAVORITE_COMBOS} favorite combinations available to {BACKGROUND_BY_ID[bg]?.label ?? bg}.
                    </p>
                    {disciplines.map((disc) => (
                      <div key={disc} style={{ marginBottom: 8 }}>
                        <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
                          {COMBO_DISCIPLINE_LABEL[disc]}
                        </div>
                        <div className="row tight" style={{ flexWrap: 'wrap', gap: 4 }}>
                          {pool.filter((c) => c.discipline === disc).map((combo) => {
                            const active = current.includes(combo.id);
                            const disabled = !active && current.length >= MAX_FAVORITE_COMBOS;
                            return (
                              <button
                                key={combo.id}
                                type="button"
                                className={active ? 'small primary' : 'small'}
                                disabled={disabled}
                                title={combo.description}
                                onClick={() => {
                                  const next = active
                                    ? current.filter((x) => x !== combo.id)
                                    : [...current, combo.id];
                                  void mutate((st) => {
                                    const target = st.fighters[fighter.id];
                                    if (target) target.favoriteCombos = sanitizeFavoriteCombos(next, bg);
                                  });
                                  showToast(active ? `Removed ${combo.label}.` : `Added ${combo.label}.`);
                                }}
                              >
                                {combo.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
            <div className="mt">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div className="small" style={{ fontWeight: 600 }}>
                  Signature moves ({(fighter.signatureTechniques ?? []).length} / 3)
                </div>
                {isMine && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => setEditingSignatures((v) => !v)}
                  >
                    {editingSignatures ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
              {(fighter.signatureTechniques ?? []).length === 0 ? (
                <p className="small faint">No signature moves selected.</p>
              ) : (
                <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {(fighter.signatureTechniques ?? []).map((id) => {
                    const def = SIGNATURE_TECHNIQUE_BY_ID[id];
                    return (
                      <span className="tag" key={id} title={def?.description}>
                        {def?.label ?? id}
                      </span>
                    );
                  })}
                </div>
              )}
              {isMine && editingSignatures && (() => {
                const bg = fighter.fightingBackground ?? 'mma';
                const pool = signaturesForBackground(bg);
                const current = fighter.signatureTechniques ?? [];
                return (
                  <div className="mt" style={{ borderTop: '1px solid var(--border, #2b2b33)', paddingTop: 8 }}>
                    <p className="small faint" style={{ marginBottom: 6 }}>
                      Select up to 3 signature techniques available to {BACKGROUND_BY_ID[bg]?.label ?? bg}.
                    </p>
                    <div className="row tight" style={{ flexWrap: 'wrap', gap: 4 }}>
                      {pool.map((sig) => {
                        const active = current.includes(sig.id);
                        const disabled = !active && current.length >= 3;
                        return (
                          <button
                            key={sig.id}
                            type="button"
                            className={active ? 'small primary' : 'small'}
                            disabled={disabled}
                            title={sig.description}
                            onClick={() => {
                              const next = active
                                ? current.filter((x) => x !== sig.id)
                                : [...current, sig.id];
                              void mutate((st) => {
                                const target = st.fighters[fighter.id];
                                if (target) target.signatureTechniques = next.slice(0, 3);
                              });
                              showToast(active ? `Removed ${sig.label}.` : `Added ${sig.label}.`);
                            }}
                          >
                            {sig.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
            {(fighter.learnedTechniques ?? []).length > 0 && (
              <div className="mt">
                <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
                  Favorite & learned techniques
                </div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {(fighter.learnedTechniques ?? []).map((t) => (
                    <span className="tag" key={t}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {isMine && (
              <table className="mt">
                <tbody>
                  {(
                    [
                      ['Pressure', fighter.tendencies.pressure],
                      ['Counter', fighter.tendencies.counter],
                      ['Range', fighter.tendencies.range],
                      ['Kicking', fighter.tendencies.kicking],
                      ['Clinch', fighter.tendencies.clinch],
                      ['Takedown entries', fighter.tendencies.takedownEntry],
                      ['Top control', fighter.tendencies.topControl],
                      ['Submission hunting', fighter.tendencies.submissionHunt],
                      ['Pace', fighter.tendencies.pace],
                      ['Risk tolerance', fighter.tendencies.riskTolerance],
                    ] as [string, number][]
                  ).map(([label, v]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td style={{ width: 90 }}>
                        <Bar value={v * 100} tone="good" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel title="Standing and money">
            <KeyValues
              rows={[
                ['Popularity', <Bar key="p" value={fighter.popularity} />],
                ['Momentum', <Bar key="m" value={fighter.momentum} />],
                ['Morale', <Bar key="mo" value={fighter.morale} />],
                ['Happiness', <Bar key="h" value={fighter.happiness} />],
                ['Matchmaker relationship', <Bar key="mm" value={fighter.relationships.matchmaker} />],
                ['Career purses', formatMoney(fighter.careerEarnings)],
                ['Last purse', fighter.lastPurse ? formatMoney(fighter.lastPurse) : '-'],
                ['Leverage', <Bar key="l" value={computeLeverage(fighter, save).score} />],
              ]}
            />
            {contract && (
              <p className="small dim mt">
                Contract: {contract.fightsRemaining} of {contract.terms.fights} fights remaining, {formatMoney(contract.terms.showPay)} to
                show and {formatMoney(contract.terms.winBonus)} to win.
              </p>
            )}
            {contract?.isSimulated && <p className="provenance">{contract.note}</p>}
          </Panel>

          {isMine && (
            <Panel title="Happiness drivers">
              <table>
                <tbody>
                  {happinessFactors(save, fighter)
                    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
                    .slice(0, 10)
                    .map((f) => (
                      <tr key={f.label}>
                        <td>{f.label}</td>
                        <td className={`num ${f.delta > 0 ? 'good' : f.delta < 0 ? 'bad' : 'dim'}`}>
                          {f.delta > 0 ? '+' : ''}
                          {f.delta.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </Panel>
          )}

          {fighter.awards.length > 0 && (
            <Panel title="Awards">
              <ul className="small" style={{ paddingLeft: 16, margin: 0 }}>
                {fighter.awards.slice(-14).reverse().map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {tab === 'history' && (
        <Panel title="Fight history" flush>
          <DataTable
            rows={results}
            rowKey={(r) => r.boutId}
            initialSort="date"
            columns={[
              { key: 'date', label: 'Date', sort: (r) => r.date, render: (r) => formatDate(r.date) },
              {
                key: 'event',
                label: 'Event',
                render: (r) => <Link to={`/event/${r.eventId}`}>{save.events[r.eventId]?.name ?? 'Event'}</Link>,
              },
              {
                key: 'opponent',
                label: 'Opponent',
                render: (r) => {
                  const oppId = r.fighterAId === fighter.id ? r.fighterBId : r.fighterAId;
                  const opp = save.fighters[oppId];
                  return opp ? <Link to={`/fighter/${opp.id}`}>{opp.name}</Link> : 'Unknown';
                },
              },
              {
                key: 'result',
                label: 'Result',
                render: (r) =>
                  r.winnerId === fighter.id ? (
                    <span className="good">Win</span>
                  ) : r.winnerId === null ? (
                    <span className="dim">Draw</span>
                  ) : (
                    <span className="bad">Loss</span>
                  ),
              },
              { key: 'method', label: 'Method', render: (r) => METHOD_LABEL[r.method] },
              { key: 'round', label: 'Rd', numeric: true, sort: (r) => r.endRound, render: (r) => r.endRound },
              {
                key: 'time',
                label: 'Time',
                render: (r) => `${Math.floor(r.endTimeSeconds / 60)}:${String(r.endTimeSeconds % 60).padStart(2, '0')}`,
              },
              {
                key: 'strikes',
                label: 'Sig str',
                numeric: true,
                sort: (r) => (r.fighterAId === fighter.id ? r.totalsA.sigStrikesLanded : r.totalsB.sigStrikesLanded),
                render: (r) =>
                  `${r.fighterAId === fighter.id ? r.totalsA.sigStrikesLanded : r.totalsB.sigStrikesLanded} to ${
                    r.fighterAId === fighter.id ? r.totalsB.sigStrikesLanded : r.totalsA.sigStrikesLanded
                  }`,
              },
              {
                key: 'td',
                label: 'TD',
                numeric: true,
                sort: (r) => (r.fighterAId === fighter.id ? r.totalsA.takedownsLanded : r.totalsB.takedownsLanded),
                render: (r) => (r.fighterAId === fighter.id ? r.totalsA.takedownsLanded : r.totalsB.takedownsLanded),
              },
              {
                key: 'title',
                label: '',
                render: (r) =>
                  r.isTitleFight ? <span className="tag champ">title</span> : r.isInterimTitleFight ? <span className="tag interim">interim</span> : null,
              },
              {
                key: 'view',
                label: '',
                render: (r) => (
                  <Link className="btn small" to={`/fight/${r.boutId}`}>
                    View
                  </Link>
                ),
              },
            ]}
            empty="No recorded fights in this save yet."
          />
          {fighter.promotionHistory && fighter.promotionHistory.length > 0 && (
            <div style={{ padding: '12px 14px', borderTop: '1px solid var(--border, #2b2b33)' }}>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Organization history</div>
              <table>
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Joined</th>
                    <th>Left</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {[...fighter.promotionHistory].reverse().map((h, i) => (
                    <tr key={`${h.promotionId}-${h.joinedOn}-${i}`}>
                      <td>{h.promotionName}</td>
                      <td className="nowrap dim small">{formatDate(h.joinedOn)}</td>
                      <td className="nowrap dim small">{h.leftOn ? formatDate(h.leftOn) : <span className="good">Active</span>}</td>
                      <td className="small dim">{h.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'development' && !est.exact && (
        // The Overview shows a rival through the scouting fog. The exact Peak Ovr, Pot confidence and
        // rating log here used to sit one tab away and gave the true numbers straight back, so a fighter
        // you only see from outside gets the estimate and nothing that would point back to the truth.
        <Panel title="Development">
          <KeyValues
            rows={[
              ['Current Ovr', <EstimatedRating key="c" estimate={est.ovr} low={est.ovrLow} high={est.ovrHigh} />],
              ['Pot', <Rating key="pt" value={est.pot} />],
              ['Peak reached', fighter.peakOvrDate ? formatDate(fighter.peakOvrDate) : '-'],
            ]}
          />
          <p className="dim small">Exact development history is visible only for your own fighters.</p>
        </Panel>
      )}

      {tab === 'development' && est.exact && (
        <div className="grid c2">
          <Panel title="Rating history">
            <LineChart
              series={[
                { points: historyPoints, className: 'line-ovr', label: 'Ovr' },
                { points: potPoints, className: 'line-pot', label: 'Pot' },
                { points: lngPoints, className: 'line-lng', label: 'Longevity' },
              ]}
              emptyText="Not enough history yet. The chart fills in after each fight."
            />
            <KeyValues
              rows={[
                ['Peak Ovr', <Rating key="p" value={fighter.peakOvr} />],
                ['Peak reached', fighter.peakOvrDate ? formatDate(fighter.peakOvrDate) : '-'],
                ['Current Ovr', <Rating key="c" value={ovrDisplayed(fighter.ratings)} />],
                ['Pot', <Rating key="pt" value={displayedPot(fighter)} />],
                ['Pot confidence', fighter.potConfidence.replace('-', ' ')],
              ]}
            />
          </Panel>
          <Panel title="Rating log" flush>
            <DataTable
              rows={[...fighter.ratingHistory].reverse()}
              rowKey={(h, i) => `${h.date}-${i}`}
              maxHeight={420}
              columns={[
                { key: 'date', label: 'Date', render: (h) => formatDate(h.date) },
                { key: 'ovr', label: 'Ovr', numeric: true, render: (h) => <Rating value={h.ovr} /> },
                { key: 'pot', label: 'Pot', numeric: true, render: (h) => <Rating value={h.pot} /> },
                { key: 'lng', label: 'Lng', numeric: true, render: (h) => <Rating value={h.longevity} /> },
                { key: 'reason', label: 'Note', render: (h) => <span className="small dim">{h.reason}</span> },
              ]}
            />
          </Panel>
        </div>
      )}

      {tab === 'identity' && (
        <div className="grid c2">
          <Panel title="Public identity">
            <div className="row mb">
              {(fighter.publicLabels ?? []).length === 0 ? (
                <span className="dim small">No strong public identity yet.</span>
              ) : (
                (fighter.publicLabels ?? []).map((l) => (
                  <span className="tag" key={l}>
                    {publicLabelText(l)}
                  </span>
                ))
              )}
            </div>
            {fighter.fame ? (
              <table>
                <tbody>
                  {(
                    [
                      ['Name recognition', fighter.fame.recognition, 'How many people know the name at all'],
                      ['Favorability', fighter.fame.favorability, 'How well liked, separate from how well known'],
                      ['Controversy', fighter.fame.controversy, 'How much of the attention is negative'],
                      ['Hardcore respect', fighter.fame.hardcoreRespect, 'Standing with the dedicated audience'],
                      ['Casual interest', fighter.fame.casualInterest, 'Standing with the wider audience'],
                      ['Sponsor appeal', fighter.fame.sponsorAppeal, 'Willingness of sponsors to attach'],
                      ['Media friendliness', fighter.fame.mediaFriendliness, 'How the press finds them to deal with'],
                      ['Promotional trust', fighter.fame.promotionalTrust, 'How reliable the promotion considers them'],
                      ['Drawing power', fighter.fame.drawingPower, 'Composite commercial pull'],
                    ] as [string, number, string][]
                  ).map(([label, v, title]) => (
                    <tr key={label} title={title}>
                      <td>{label}</td>
                      <td style={{ width: 100 }}>
                        <Bar value={v} tone={label === 'Controversy' ? (v > 55 ? 'bad' : 'good') : undefined} />
                      </td>
                      <td className="num">{Math.round(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="dim small">No identity data on this record.</p>
            )}
            <p className="small faint mt">
              None of this is part of Ovr. Attention and approval are tracked separately on purpose, which is why a
              fighter can be famous and disliked at the same time.
            </p>
          </Panel>

          <Panel title="Personality">
            {fighter.personality ? (
              <>
                <div className="row mb">
                  {fighter.personality.traits.map((t) => (
                    <span className="tag" key={t}>
                      {t.replace('-', ' ')}
                    </span>
                  ))}
                </div>
                <table>
                  <tbody>
                    {(
                      [
                        ['Charisma', fighter.personality.charisma],
                        ['Media comfort', fighter.personality.mediaComfort],
                        ['Ego', fighter.personality.ego],
                        ['Loyalty', fighter.personality.loyalty],
                        ['Money motivation', fighter.personality.moneyMotivation],
                        ['Legacy motivation', fighter.personality.legacyMotivation],
                        ['Risk tolerance', fighter.personality.riskTolerance],
                        ['Discipline', fighter.personality.discipline],
                        ['Temper', fighter.personality.temper],
                      ] as [string, number][]
                    ).map(([label, v]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td style={{ width: 100 }}>
                          <Bar value={v} />
                        </td>
                        <td className="num">{Math.round(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="small faint mt">
                  Personality changes what a fighter chooses to do. It never changes Ovr. Repeated choices shift public
                  identity gradually rather than switching it.
                </p>
                {fighter.personalityHistory && fighter.personalityHistory.length > 0 && (
                  <div className="mt">
                    <h3>Personality evolution</h3>
                    <ul className="small dim">
                      {fighter.personalityHistory.slice().reverse().slice(0, 6).map((h, i) => (
                        <li key={`${h.date}-${i}`}>
                          <strong>{h.date}:</strong> {h.trigger}
                          {h.addedTrait ? ` (+${h.addedTrait.replace('-', ' ')})` : ''}
                          {h.removedTrait ? ` (-${h.removedTrait.replace('-', ' ')})` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {fighter.isRealPerson && (
                  <p className="provenance">
                    Personality is a model estimate generated inside the game. It is not sourced and is not a claim about
                    the real person.
                  </p>
                )}
              </>
            ) : (
              <p className="dim small">No personality data on this record.</p>
            )}
          </Panel>

          <Panel title="Activity">
            {(() => {
              const report = activityReport(save, fighter);
              return (
                <>
                  <div className="row mb">
                    <span className="tag">{report.label}</span>
                    {fighter.activityProfile && (
                      <span className="small dim">
                        targets {fighter.activityProfile.targetFightsPerYear.toFixed(1)} fights a year,{' '}
                        {fighter.activityProfile.preferredTurnaroundDays} day preferred turnaround
                      </span>
                    )}
                  </div>
                  <KeyValues
                    rows={[
                      ['Fights per year', report.fightsPerYear.toFixed(2)],
                      ['Days since last fight', report.daysSinceLastFight ?? 'No recorded fight'],
                      ['Average turnaround', report.averageTurnaroundDays ? `${Math.round(report.averageTurnaroundDays)} days` : '-'],
                      ['Shortest turnaround', report.shortestTurnaroundDays ? `${report.shortestTurnaroundDays} days` : '-'],
                      ['Longest layoff', report.longestLayoffDays ? `${report.longestLayoffDays} days` : '-'],
                      ['Short notice fights', report.shortNoticeFights],
                      ['Offers accepted', report.offersAccepted],
                      ['Offers declined', report.offersDeclined],
                      ['Estimated return', report.estimatedReturn ?? 'Unknown'],
                    ]}
                  />
                  {report.inactivityReason && <p className="small dim mt">{report.inactivityReason}</p>}
                </>
              );
            })()}
          </Panel>

          <Panel title="Social reach">
            {fighter.social ? (
              (() => {
                const allowance = socialActionAllowance(save, fighter);
                return (
              <>
                <KeyValues
                  rows={[
                    ['Photo platform', formatNumber(fighter.social.followers.photo)],
                    ['Short text platform', formatNumber(fighter.social.followers.text)],
                    ['Short video platform', formatNumber(fighter.social.followers.video)],
                    ['Long form video', formatNumber(fighter.social.followers.longform)],
                    ['Total followers', <strong key="t">{formatNumber(totalFollowers(fighter.social))}</strong>],
                    ['Engagement', <Bar key="e" value={fighter.social.engagement} />],
                    ['Last post', fighter.social.lastPostOn ?? 'Never'],
                  ]}
                />
                {isMine && save.player.fighterId === fighter.id && (
                  <>
                    <h3 className="mt">Post something</h3>
                    <p className="small dim">
                      Every action that can work can also fail. A failed post reads as desperate, forced or embarrassing.
                    </p>
                    {allowance.reason && <p className="small warn">{allowance.reason}</p>}
                    <p className="small faint">
                      {allowance.remaining} of {SOCIAL_ACTIONS_PER_WEEK} posts left this week.
                    </p>
                    {/* Only the actions that make sense right now, each with its description written out:
                        a title attribute never shows on a touch screen, so on a phone the buttons
                        were thirteen labels with no explanation. */}
                    <div className="social-actions">
                      {availableSocialActions(save, fighter).map((a) => (
                        <div className="social-action" key={a.key}>
                          <button
                            className="small"
                            // Going quiet is always available; posting is limited, because an
                            // unlimited button that only ever adds followers is not a decision.
                            disabled={a.key !== 'go-silent' && allowance.remaining <= 0}
                            onClick={() => {
                              const outcome = mutate((s) => {
                                const rng = new Rng(s.rng);
                                const r = performSocialAction(s, s.fighters[fighter.id], a.key, rng);
                                s.rng = rng.getState();
                                return r;
                              });
                              if (outcome) {
                                setSocialLog((l) => [`${outcome.headline}: ${outcome.detail}`, ...l].slice(0, 8));
                                showToast(outcome.detail, outcome.succeeded ? 'good' : 'bad');
                              }
                            }}
                          >
                            {a.label}
                          </button>
                          <span className="small dim">{a.description}</span>
                        </div>
                      ))}
                    </div>
                    {socialLog.length > 0 && (
                      <ul className="small dim mt" style={{ paddingLeft: 16 }}>
                        {socialLog.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </>
                );
              })()
            ) : (
              <p className="dim small">No social data on this record.</p>
            )}
          </Panel>
        </div>
      )}

      {tab === 'health' && (
        <div className="grid c2">
          <Panel title="Longevity breakdown">
            <table>
              <tbody>
                {healthReport(fighter).map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td style={{ width: 100 }}>
                      <Bar value={100 - r.value} />
                    </td>
                    <td className="small dim">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small faint mt">
              Rest recovers some wear. Neurological wear is mostly permanent, which is why a long career of hard fights
              cannot be trained away.
            </p>
          </Panel>
          <Panel title="Injuries" flush>
            <DataTable
              rows={fighter.injuries.slice().reverse()}
              rowKey={(i) => i.id}
              columns={[
                { key: 'type', label: 'Injury', render: (i) => i.type },
                { key: 'area', label: 'Area', render: (i) => i.area },
                { key: 'sev', label: 'Severity', numeric: true, sort: (i) => i.severity, render: (i) => i.severity },
                { key: 'cause', label: 'Cause', render: (i) => i.cause },
                { key: 'start', label: 'From', render: (i) => i.startedAt },
                {
                  key: 'status',
                  label: 'Status',
                  render: (i) =>
                    i.actualReturn ? (
                      <span className="dim">cleared {i.actualReturn}</span>
                    ) : (
                      <span className="bad">out until {formatDate(i.expectedReturn)}</span>
                    ),
                },
              ]}
              empty="No recorded injuries."
            />
          </Panel>
        </div>
      )}

      {tab === 'data' && (
        <Panel title="Where this fighter's information comes from">
          {fighter.isRealPerson ? (
            <>
              <p className="small">
                This is a real athlete. The fields below were copied from the official source at the snapshot date.
                Everything not listed is a simulated game value.
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Source</th>
                    <th>Confidence</th>
                    <th>Fetched</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(fighter.provenance).map(([field, p]) => (
                    <tr key={field}>
                      <td>{field}</td>
                      <td>
                        {p.sourceUrl ? (
                          <a href={p.sourceUrl} target="_blank" rel="noreferrer">
                            {p.source}
                          </a>
                        ) : (
                          p.source
                        )}
                      </td>
                      <td>{p.confidence}</td>
                      <td className="small dim">{p.fetchedAt?.slice(0, 10)}</td>
                      <td className="wrap small dim">
                        {p.transformation ?? ''}
                        {/* Recorded by the snapshot builder and previously never shown, which made
                            a manual correction invisible to the reader it exists to inform. */}
                        {p.manuallyOverridden ? <span className="tag warn">manually corrected</span> : null}
                        {p.verifiedAt ? <span className="dim"> verified {p.verifiedAt.slice(0, 10)}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="small">
              This is a fictional fighter generated inside this save. Nothing about this fighter refers to a real person.
            </p>
          )}
          <h3 className="mt">Value kinds on this page</h3>
          <ul className="small dim" style={{ paddingLeft: 16 }}>
            <li>Sourced fact: name, physicals, official record, ranking, activity status, gym affiliation.</li>
            <li>Derived rating: the six performance ratings, produced by the rating model from sourced statistics.</li>
            <li>Model estimate: Pot, Longevity, wear, popularity and tendencies.</li>
            <li>Simulated: contracts, purses, fight results and everything after the snapshot date.</li>
            <li>Unknown: any field shown as Unknown was not published by the source and has not been invented.</li>
          </ul>
        </Panel>
      )}
    </div>
  );
}
