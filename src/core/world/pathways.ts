import { clamp, hashString, Rng } from '../rng';
import type { DivisionId } from '../config/divisions';
import type { FighterId, IsoDate } from '../types/common';
import { ovrDisplayed, type Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { PROMOTION_NAME } from '../config/branding';
import { addInboxMessage } from './inbox';
import { generateContract } from './economy';
import { isPlayerFighter } from './player-roster';

/**
 * Seasonal UFC pathway tournaments inside the same career world:
 *   1. Dana White's Contender Series (DWCS): invite-only showcase bouts where winning does NOT
 *      guarantee a UFC contract, and a rare standout losing effort can still earn one.
 *   2. The Ultimate Fighter (TUF): seasonal 2-team elimination tournament with well-known UFC
 *      coaches, team training dynamics, bracket elimination, finale, and selective contracts.
 *
 * Designed to complement the existing regional Proving Ground tryouts in `regional.ts` without
 * creating conflicting records or bypassing save safety.
 */

export type DwcsOutcomeStatus = 'invited' | 'signed' | 'unsigned' | 'standout-loss-signed';

export interface DwcsAppearance {
  id: string;
  season: number;
  date: IsoDate;
  fighterId: FighterId;
  opponentName: string;
  divisionId: DivisionId;
  won: boolean;
  finished: boolean;
  excitementScore: number;
  contractEarned: boolean;
  status: DwcsOutcomeStatus;
  note: string;
}

export interface TufCoachPair {
  teamAName: string;
  teamACoach: string;
  teamBName: string;
  teamBCoach: string;
}

export const TUF_COACH_PAIRS: TufCoachPair[] = [
  { teamAName: 'Team Mendez', teamACoach: 'Javier Mendez', teamBName: 'Team Zahabi', teamBCoach: 'Firas Zahabi' },
  { teamAName: 'Team Serra-Longo', teamACoach: 'Ray Longo', teamBName: 'Team Jackson', teamBCoach: 'Greg Jackson' },
  { teamAName: 'Team Bareman', teamACoach: 'Eugene Bareman', teamBName: 'Team Hooft', teamBCoach: 'Henri Hooft' },
  { teamAName: 'Team Cordeiro', teamACoach: 'Rafael Cordeiro', teamBName: 'Team Hume', teamBCoach: 'Matt Hume' },
];

export interface TufParticipant {
  fighterId: FighterId;
  name: string;
  team: 'A' | 'B';
  eliminatedRound: number | null;
  isPlayer: boolean;
  chemistry: number;
}

export interface TufMatch {
  id: string;
  round: 'quarterfinal' | 'semifinal' | 'finale';
  fighterAId: FighterId;
  fighterBId: FighterId;
  winnerId: FighterId | null;
  finished: boolean;
  summary: string | null;
}

export interface TufSeasonState {
  season: number;
  divisionId: DivisionId;
  startedOn: IsoDate;
  coaches: TufCoachPair;
  participants: TufParticipant[];
  matches: TufMatch[];
  status: 'active' | 'completed';
  championId: FighterId | null;
  signedFighterIds: FighterId[];
  teamMoraleA: number;
  teamMoraleB: number;
}

export interface PathwaysState {
  dwcsSeason: number;
  dwcsHistory: DwcsAppearance[];
  tufSeason: number;
  activeTuf: TufSeasonState | null;
  tufHistory: TufSeasonState[];
}

export function ensurePathwaysState(save: SaveGame): PathwaysState {
  if (!save.pathways) {
    save.pathways = {
      dwcsSeason: 1,
      dwcsHistory: [],
      tufSeason: 1,
      activeTuf: null,
      tufHistory: [],
    };
  }
  return save.pathways;
}

/**
 * Evaluates whether a fighter qualifies for a DWCS showcase invite based on record, finishes,
 * Pot, fame, activity, and division need.
 */
export function evaluateDwcsEligibility(_save: SaveGame, fighter: Fighter): {
  eligible: boolean;
  score: number;
  reason: string;
} {
  if (!fighter.circuit) {
    return { eligible: false, score: 0, reason: `Already competing outside the regional circuit (${PROMOTION_NAME}).` };
  }
  if (fighter.circuit.endsWith(':am')) {
    return { eligible: false, score: 0, reason: 'Amateur fighters must turn pro before receiving a DWCS invite.' };
  }
  const wins = fighter.record.wins;
  const losses = fighter.record.losses;
  const finishes = fighter.methods.koWins + fighter.methods.subWins;
  const finishRate = wins > 0 ? finishes / wins : 0;
  const ovr = ovrDisplayed(fighter.ratings);
  const fame = fighter.fame?.recognition ?? fighter.popularity ?? 0;

  const score = Math.round(
    ovr * 0.52 +
      wins * 2.4 -
      losses * 3.8 +
      finishRate * 14 +
      fighter.winStreak * 2.5 +
      fighter.pot * 0.14 +
      fame * 0.15
  );
  const eligible = wins >= 4 && fighter.winStreak >= 2 && score >= 52;
  const reason = eligible
    ? `Strong regional momentum (${wins}-${losses}, ${Math.round(finishRate * 100)}% finish rate, score ${score}).`
    : wins < 4
      ? 'Need at least 4 pro wins to enter DWCS consideration.'
      : fighter.winStreak < 2
        ? 'Need an active win streak (2+ wins) to draw matchmaker attention.'
        : `Showcase readiness (${score}/52) needs stronger wins or finishes.`;
  return { eligible, score, reason };
}

/**
 * Runs a DWCS showcase bout decision.
 * Crucially: winning does NOT guarantee a UFC contract (safe point wins can be passed over),
 * and a rare high-action losing effort can still earn a contract.
 */
export function resolveDwcsAppearance(
  save: SaveGame,
  fighter: Fighter,
  opts: { won: boolean; finished: boolean; excitementScore?: number }
): DwcsAppearance {
  const pw = ensurePathwaysState(save);
  const rng = new Rng(hashString(`dwcs-${save.seed}-${fighter.id}-${pw.dwcsSeason}-${save.date}`));
  const excitementScore = clamp(
    opts.excitementScore ?? Math.round((opts.finished ? 76 : 54) + rng.range(-12, 22)),
    15,
    100
  );
  const ovr = ovrDisplayed(fighter.ratings);

  let contractEarned = false;
  let status: DwcsOutcomeStatus = 'unsigned';
  let note: string;

  if (opts.won) {
    if (opts.finished && excitementScore >= 62) {
      contractEarned = true;
      status = 'signed';
      note = `Emphatic finish on DWCS earned ${fighter.name} a ${PROMOTION_NAME} contract.`;
    } else if (excitementScore >= 76 && ovr >= 64) {
      contractEarned = true;
      status = 'signed';
      note = `Non-stop pace and composure convinced the matchmakers to offer a ${PROMOTION_NAME} contract.`;
    } else {
      contractEarned = false;
      status = 'unsigned';
      note = `Won the bout, but the matchmakers passed for now. ${fighter.name} returns to the regional circuit to chase a statement finish.`;
    }
  } else if (excitementScore >= 90 && ovr >= 63 && rng.chance(0.35)) {
    // Rare standout losing war earns a deal.
    contractEarned = true;
    status = 'standout-loss-signed';
    note = `Despite coming up short on the scorecards, an electric performance earned a rare ${PROMOTION_NAME} contract.`;
  } else {
    contractEarned = false;
    status = 'unsigned';
    note = `Fell short on DWCS and returns to the regional promotion to rebuild momentum.`;
  }

  const entry: DwcsAppearance = {
    id: `dwcs-${pw.dwcsSeason}-${fighter.id}`,
    season: pw.dwcsSeason,
    date: save.date,
    fighterId: fighter.id,
    opponentName: rng.pick(['Marco Silva', 'Devon Brooks', 'Lukas Novak', 'Tariq Hassan', 'Tomasz Kowalski', 'Mateo Cruz']),
    divisionId: fighter.divisionId,
    won: opts.won,
    finished: opts.finished,
    excitementScore,
    contractEarned,
    status,
    note,
  };
  pw.dwcsHistory.unshift(entry);
  pw.dwcsSeason += 1;

  if (contractEarned && isPlayerFighter(save, fighter.id)) {
    fighter.circuit = null;
    const contract = generateContract(fighter, save, rng, {
      isPlayerFighter: true,
      fights: 4,
      note: `Contract earned via DWCS Season ${entry.season}.`,
    });
    save.contracts[contract.id] = contract;
    fighter.contractId = contract.id;
  }

  if (isPlayerFighter(save, fighter.id)) {
    addInboxMessage(save, {
      sender: 'matchmaker',
      senderName: 'DWCS Matchmaking',
      subject: contractEarned ? `DWCS Season ${entry.season}: Contract offered` : `DWCS Season ${entry.season}: Decision`,
      body: note,
      category: 'contract',
      requiresAction: false,
      choices: [],
      linkedFighterId: fighter.id,
    });
  }
  return entry;
}

/**
 * Starts a seasonal 8-fighter Ultimate Fighter (TUF) elimination tournament featuring 2 teams,
 * recognizable UFC head coaches, team training morale, and quarterfinal -> semifinal -> finale.
 */
export function startTufSeason(save: SaveGame, playerFighter: Fighter): TufSeasonState | null {
  const pw = ensurePathwaysState(save);
  if (pw.activeTuf) return pw.activeTuf;

  const rng = new Rng(hashString(`tuf-${save.seed}-${pw.tufSeason}-${playerFighter.id}`));
  const coaches = TUF_COACH_PAIRS[(pw.tufSeason - 1) % TUF_COACH_PAIRS.length];
  const pool = Object.values(save.fighters)
    .filter((f) => f.id !== playerFighter.id && f.divisionId === playerFighter.divisionId && !f.retired && !f.isChampion)
    .sort((a, b) => Math.abs(ovrDisplayed(a.ratings) - ovrDisplayed(playerFighter.ratings)) - Math.abs(ovrDisplayed(b.ratings) - ovrDisplayed(playerFighter.ratings)))
    .slice(0, 7);

  if (pool.length < 7) return null;

  const participants: TufParticipant[] = [
    {
      fighterId: playerFighter.id,
      name: playerFighter.name,
      team: 'A',
      eliminatedRound: null,
      isPlayer: true,
      chemistry: 70,
    },
    ...pool.map((f, idx) => ({
      fighterId: f.id,
      name: f.name,
      team: (idx % 2 === 0 ? 'B' : 'A') as 'A' | 'B',
      eliminatedRound: null,
      isPlayer: false,
      chemistry: rng.int(52, 82),
    })),
  ];

  const teamA = participants.filter((p) => p.team === 'A');
  const teamB = participants.filter((p) => p.team === 'B');
  const matches: TufMatch[] = [];
  for (let i = 0; i < Math.min(teamA.length, teamB.length); i++) {
    matches.push({
      id: `tuf-${pw.tufSeason}-qf-${i + 1}`,
      round: 'quarterfinal',
      fighterAId: teamA[i].fighterId,
      fighterBId: teamB[i].fighterId,
      winnerId: null,
      finished: false,
      summary: null,
    });
  }

  const season: TufSeasonState = {
    season: pw.tufSeason,
    divisionId: playerFighter.divisionId,
    startedOn: save.date,
    coaches,
    participants,
    matches,
    status: 'active',
    championId: null,
    signedFighterIds: [],
    teamMoraleA: 72,
    teamMoraleB: 72,
  };
  pw.activeTuf = season;
  return season;
}

/** Advances the active TUF season by one tournament round (quarterfinal -> semifinal -> finale). */
export function advanceTufRound(save: SaveGame): { ok: boolean; message: string; season: TufSeasonState | null } {
  const pw = ensurePathwaysState(save);
  const season = pw.activeTuf;
  if (!season || season.status === 'completed') {
    return { ok: false, message: 'No active TUF season to advance.', season: null };
  }
  const rng = new Rng(hashString(`tuf-adv-${save.seed}-${season.season}-${season.matches.filter((m) => m.winnerId).length}`));
  const open = season.matches.filter((m) => !m.winnerId);
  if (open.length === 0) return { ok: false, message: 'Current round already resolved.', season };

  const winners: FighterId[] = [];
  const roundName = open[0].round;
  for (const m of open) {
    const a = save.fighters[m.fighterAId];
    const b = save.fighters[m.fighterBId];
    const ovrA = a ? ovrDisplayed(a.ratings) : 65;
    const ovrB = b ? ovrDisplayed(b.ratings) : 65;
    const pA = clamp(0.5 + (ovrA - ovrB) * 0.025 + (season.teamMoraleA - season.teamMoraleB) * 0.002, 0.18, 0.82);
    const aWins = rng.chance(pA);
    m.winnerId = aWins ? m.fighterAId : m.fighterBId;
    m.finished = rng.chance(0.45);
    const winName = aWins ? a?.name ?? m.fighterAId : b?.name ?? m.fighterBId;
    const loseId = aWins ? m.fighterBId : m.fighterAId;
    m.summary = `${winName} advanced by ${m.finished ? 'finish' : 'decision'}.`;
    winners.push(m.winnerId);
    const loser = season.participants.find((p) => p.fighterId === loseId);
    if (loser) loser.eliminatedRound = roundName === 'quarterfinal' ? 1 : roundName === 'semifinal' ? 2 : 3;
    const winPart = season.participants.find((p) => p.fighterId === m.winnerId);
    if (winPart?.team === 'A') season.teamMoraleA = clamp(season.teamMoraleA + 4, 20, 100);
    else season.teamMoraleB = clamp(season.teamMoraleB + 4, 20, 100);
  }

  if (roundName === 'quarterfinal') {
    for (let i = 0; i < winners.length; i += 2) {
      if (!winners[i + 1]) continue;
      season.matches.push({
        id: `tuf-${season.season}-sf-${i / 2 + 1}`,
        round: 'semifinal',
        fighterAId: winners[i],
        fighterBId: winners[i + 1],
        winnerId: null,
        finished: false,
        summary: null,
      });
    }
    return { ok: true, message: `TUF Season ${season.season} quarterfinals complete. Semifinals are set.`, season };
  }

  if (roundName === 'semifinal') {
    if (winners.length >= 2) {
      season.matches.push({
        id: `tuf-${season.season}-finale`,
        round: 'finale',
        fighterAId: winners[0],
        fighterBId: winners[1],
        winnerId: null,
        finished: false,
        summary: null,
      });
    }
    return { ok: true, message: `TUF Season ${season.season} semifinals complete. The finale is locked in.`, season };
  }

  // Finale complete: champion earns a contract; runner-up gets one only on a strong showing.
  const champId = winners[0];
  season.status = 'completed';
  season.championId = champId;
  season.signedFighterIds = [champId];
  const finale = open[0];
  const runnerUpId = finale.fighterAId === champId ? finale.fighterBId : finale.fighterAId;
  if (!finale.finished && rng.chance(0.45)) {
    season.signedFighterIds.push(runnerUpId);
  }

  for (const sid of season.signedFighterIds) {
    const f = save.fighters[sid];
    if (f && f.circuit && isPlayerFighter(save, f.id)) {
      f.circuit = null;
      const contract = generateContract(f, save, rng, {
        isPlayerFighter: true,
        fights: 4,
        note: `Contract earned from TUF Season ${season.season}.`,
      });
      save.contracts[contract.id] = contract;
      f.contractId = contract.id;
    }
  }

  pw.tufHistory.unshift(season);
  pw.activeTuf = null;
  pw.tufSeason += 1;
  const champName = save.fighters[champId]?.name ?? champId;
  return {
    ok: true,
    message: `TUF Season ${season.season} concluded. ${champName} won the tournament and earned a ${PROMOTION_NAME} contract.`,
    season,
  };
}
