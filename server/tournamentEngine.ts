import crypto from 'crypto';
import type {
  KnockoutMatchGroup,
  Tournament,
  TournamentAdvancement,
  TournamentRound,
} from '../src/types/quizverse.ts';
import { gameEngine } from './gameEngine.ts';
import { store } from './store.ts';

export function buildKnockoutGroups(
  candidates: Array<{ id: string; nickname: string }>,
  groupSize: number
): KnockoutMatchGroup[] {
  const safeSize = Math.max(2, Math.min(8, groupSize));
  if (candidates.length === 0) return [];

  const groups: KnockoutMatchGroup[] = [];
  let idx = 0;
  let groupNum = 0;
  while (idx < candidates.length) {
    const slice = candidates.slice(idx, idx + safeSize);
    const hasBye = slice.length === 1;
    groups.push({
      groupIndex: groupNum,
      name: `Bracket ${String.fromCharCode(65 + groupNum)}`,
      participantIds: slice.map((c) => c.id),
      hasBye,
      winnerIds: hasBye ? [slice[0].id] : [],
    });
    idx += safeSize;
    groupNum += 1;
  }
  return groups;
}

export function advanceTournamentRound(params: {
  tournamentId: string;
  roundId: string;
  hostId: string;
}): Tournament {
  const tournament = store.db.tournaments.find((t) => t.id === params.tournamentId);
  if (!tournament) throw new Error('Turnamen tidak ditemukan.');
  if (tournament.hostId !== params.hostId) {
    const actor = store.db.users.find((u) => u.id === params.hostId);
    if (actor?.role !== 'super_admin') throw new Error('Tidak memiliki izin mengelola turnamen ini.');
  }

  const roundIndex = tournament.rounds.findIndex((r) => r.id === params.roundId);
  if (roundIndex === -1) throw new Error('Ronde turnamen tidak ditemukan.');
  const round = tournament.rounds[roundIndex];

  // Determine source standings: either linked gameSession or roster
  const linkedSession = round.gameSessionId
    ? store.db.gameSessions.find((s) => s.id === round.gameSessionId)
    : undefined;

  let standings: Array<{
    participantId: string;
    nickname: string;
    score: number;
    correctCount: number;
    totalResponseMs: number;
  }> = [];

  if (linkedSession && linkedSession.participants.length > 0) {
    const lb = gameEngine.computeLeaderboard(linkedSession);
    standings = lb.map((entry) => ({
      participantId: entry.participantId,
      nickname: entry.nickname,
      score: entry.score,
      correctCount: entry.correctCount,
      totalResponseMs: entry.totalResponseMs,
    }));
  } else {
    // Fallback to tournament roster or previous round's advancements
    const previousRound = roundIndex > 0 ? tournament.rounds[roundIndex - 1] : undefined;
    const baseCandidates =
      previousRound && previousRound.advancements.length > 0
        ? previousRound.advancements
            .filter((a) => a.advanced)
            .map((a) => ({ id: a.participantId, nickname: a.nickname, baseScore: tournament.scorePolicy === 'cumulative' ? a.score : 0 }))
        : tournament.roster.map((r) => ({ id: r.id, nickname: r.nickname, baseScore: 0 }));

    standings = baseCandidates.map((c, idx) => ({
      participantId: c.id,
      nickname: c.nickname,
      score: c.baseScore,
      correctCount: 0,
      totalResponseMs: (idx + 1) * 1000,
    }));
  }

  // Sort using tie-breaker chain: Total Score -> Correct Count -> Lowest Total Response Time
  standings.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseMs - b.totalResponseMs;
  });

  const advancements: TournamentAdvancement[] = [];

  if (tournament.format === 'qualification') {
    const cutoff = Math.min(round.advanceCount, standings.length);
    for (let i = 0; i < standings.length; i++) {
      const s = standings[i];
      const prev = i > 0 ? standings[i - 1] : null;
      const exactTie =
        prev !== null &&
        prev.score === s.score &&
        prev.correctCount === s.correctCount &&
        prev.totalResponseMs === s.totalResponseMs;
      const rank = exactTie ? advancements[i - 1].rank : i + 1;
      if (exactTie && advancements[i - 1]) advancements[i - 1].sharedRank = true;
      const advanced =
        tournament.tieBreakerRule === 'shared_rank' ? rank <= cutoff : i < cutoff;

      advancements.push({
        participantId: s.participantId,
        nickname: s.nickname,
        rank,
        score: s.score,
        correctCount: s.correctCount,
        totalResponseMs: s.totalResponseMs,
        advanced,
        sharedRank: exactTie,
      });
    }
  } else {
    // Knockout format: group brackets with BYE handling
    const groups = buildKnockoutGroups(
      standings.map((s) => ({ id: s.participantId, nickname: s.nickname })),
      round.groupSize
    );
    const standingMap = new Map(standings.map((s, i) => [s.participantId, { ...s, rank: i + 1 }]));

    for (const grp of groups) {
      const groupMembers = grp.participantIds
        .map((id) => standingMap.get(id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m))
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
          return a.totalResponseMs - b.totalResponseMs;
        });

      const winnersPerGroup = Math.max(1, Math.min(round.advanceCount, groupMembers.length));
      grp.winnerIds = groupMembers.slice(0, winnersPerGroup).map((m) => m.participantId);

      groupMembers.forEach((m, idx) => {
        advancements.push({
          participantId: m.participantId,
          nickname: m.nickname,
          rank: m.rank,
          score: m.score,
          correctCount: m.correctCount,
          totalResponseMs: m.totalResponseMs,
          groupIndex: grp.groupIndex,
          advanced: idx < winnersPerGroup,
          isBye: grp.hasBye,
        });
      });
    }
    round.groups = groups;
  }

  // Unique snapshot per participant per round
  round.advancements = advancements;
  round.status = 'completed';

  // Propagate status to next round or complete tournament
  if (roundIndex + 1 < tournament.rounds.length) {
    const nextRound = tournament.rounds[roundIndex + 1];
    nextRound.status = 'active';
    if (tournament.format === 'knockout') {
      const qualified = advancements
        .filter((a) => a.advanced)
        .map((a) => ({ id: a.participantId, nickname: a.nickname }));
      nextRound.groups = buildKnockoutGroups(qualified, nextRound.groupSize);
    }
  } else {
    tournament.status = 'completed';
  }

  store.save();
  return tournament;
}

export function createTournament(params: {
  hostId: string;
  title: string;
  description: string;
  format: Tournament['format'];
  scorePolicy: Tournament['scorePolicy'];
  tieBreakerRule: Tournament['tieBreakerRule'];
  rosterNicknames: string[];
  rounds: Array<{
    name: string;
    quizId: string;
    advanceCount: number;
    groupSize: number;
  }>;
}): Tournament {
  const roster = params.rosterNicknames
    .map((n) => n.trim())
    .filter(Boolean)
    .map((nickname) => ({
      id: `trp_${crypto.randomBytes(4).toString('hex')}`,
      nickname,
    }));

  const rounds: TournamentRound[] = params.rounds.map((r, idx) => ({
    id: `rnd_${crypto.randomBytes(4).toString('hex')}`,
    roundNumber: idx + 1,
    name: r.name.trim() || `Round ${idx + 1}`,
    quizId: r.quizId,
    advanceCount: Math.max(1, r.advanceCount),
    groupSize: Math.max(2, r.groupSize || 4),
    status: idx === 0 ? 'active' : 'pending',
    groups:
      idx === 0 && params.format === 'knockout'
        ? buildKnockoutGroups(roster, r.groupSize || 4)
        : [],
    advancements: [],
  }));

  const tournament: Tournament = {
    id: `tour_${crypto.randomBytes(5).toString('hex')}`,
    hostId: params.hostId,
    title: params.title.trim(),
    description: params.description.trim(),
    format: params.format,
    scorePolicy: params.scorePolicy,
    tieBreakerRule: params.tieBreakerRule,
    status: 'active',
    roster,
    rounds,
    createdAt: new Date().toISOString(),
  };

  store.db.tournaments.unshift(tournament);
  store.save();
  return tournament;
}
