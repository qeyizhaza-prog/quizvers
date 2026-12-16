import crypto from 'crypto';
import type { IncomingMessage } from 'http';
import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  GameAnswer,
  GameSession,
  GameStatus,
  LeaderboardEntry,
  Participant,
  Question,
  SafeQuestion,
  SessionAnalyticsReport,
  TeamLeaderboardEntry,
} from '../src/types/quizverse.ts';
import { hashToken, store } from './store.ts';

export type WsChannel = 'host' | 'player' | 'display';

interface ClientSocketMeta {
  ws: WebSocket;
  sessionId: string;
  pin: string;
  channel: WsChannel;
  participantId?: string;
}

const TEAM_PALETTE = [
  { name: 'Crimson Squad', color: '#E11D48' },
  { name: 'Cobalt Vanguard', color: '#2563EB' },
  { name: 'Amber Sparks', color: '#D97706' },
  { name: 'Emerald Titans', color: '#059669' },
  { name: 'Indigo Pulse', color: '#4F46E5' },
  { name: 'Slate Horizon', color: '#0F172A' },
];

export class GameEngine {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ClientSocketMeta>();
  private sessionTimers = new Map<string, NodeJS.Timeout>();
  private pendingBroadcasts: Promise<void>[] = [];

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws, req);
    });
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const pin = (url.searchParams.get('pin') || '').trim();
    const channel = (url.searchParams.get('channel') || 'player') as WsChannel;
    const rawToken = url.searchParams.get('token') || '';
    const hostAuthHeader = url.searchParams.get('hostToken') || '';

    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === pin.toUpperCase());
    if (!session) {
      ws.send(JSON.stringify({ type: 'error', message: 'Game PIN not found.' }));
      ws.close();
      return;
    }

    let participantId: string | undefined;

    if (channel === 'player') {
      if (!rawToken) {
        ws.send(JSON.stringify({ type: 'error', message: 'Session token required.' }));
        ws.close();
        return;
      }
      const tokenHash = hashToken(rawToken);
      const tokenRecord = store.db.participantTokens.find(
        (t) => t.sessionId === session.id && t.tokenHash === tokenHash && !t.revoked
      );
      if (!tokenRecord || new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
        ws.send(JSON.stringify({ type: 'error', message: 'Session token invalid or expired.' }));
        ws.close();
        return;
      }
      participantId = tokenRecord.participantId;
      const participant = session.participants.find((p) => p.id === participantId);
      if (participant) {
        const wasDisconnected = !participant.connected;
        participant.connected = true;
        participant.lastSeenAt = new Date().toISOString();
        if (wasDisconnected) {
          participant.reconnectCount += 1;
          this.logEvent(session, 'PLAYER_RECONNECT', participant.nickname, 'Smart Reconnect via WebSocket');
        }
        store.save();
      }
    } else if (channel === 'host') {
      // Verify host token passed in query or allow display with host PIN verification
      const hostValid = verifyHostSessionToken(hostAuthHeader, session.hostId);
      if (!hostValid) {
        ws.send(JSON.stringify({ type: 'error', message: 'Host authorization failed.' }));
        ws.close();
        return;
      }
    }

    const meta: ClientSocketMeta = {
      ws,
      sessionId: session.id,
      pin: session.pin,
      channel,
      participantId,
    };
    this.clients.add(meta);

    // Send immediate authoritative snapshot
    this.sendSnapshotToClient(meta, session);
    if (channel === 'player') {
      this.broadcastChannels(session, ['host', 'display']);
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
        }
      } catch {
        // ignore malformed ping
      }
    });

    ws.on('close', () => {
      this.clients.delete(meta);
      if (meta.channel === 'player' && meta.participantId) {
        const currentSession = store.db.gameSessions.find((s) => s.id === meta.sessionId);
        if (currentSession) {
          const p = currentSession.participants.find((item) => item.id === meta.participantId);
          // Only mark disconnected if no other socket for same participant
          const stillOpen = Array.from(this.clients).some(
            (c) => c.sessionId === meta.sessionId && c.participantId === meta.participantId
          );
          if (p && !stillOpen) {
            p.connected = false;
            p.lastSeenAt = new Date().toISOString();
            this.logEvent(currentSession, 'PLAYER_DISCONNECT', p.nickname, 'Koneksi terputus (dapat reconnect)');
            store.save();
            this.broadcastChannels(currentSession, ['host', 'display']);
          }
        }
      }
    });
  }

  private clearTimer(sessionId: string): void {
    const existing = this.sessionTimers.get(sessionId);
    if (existing) {
      clearTimeout(existing);
      this.sessionTimers.delete(sessionId);
    }
  }

  private scheduleTransition(session: GameSession, delayMs: number, fn: () => void): void {
    this.clearTimer(session.id);
    const timer = setTimeout(() => {
      this.sessionTimers.delete(session.id);
      fn();
    }, Math.max(50, delayMs));
    this.sessionTimers.set(session.id, timer);
  }

  logEvent(session: GameSession, type: string, actor: string, detail: string): void {
    session.events.unshift({
      id: `ev_${crypto.randomBytes(5).toString('hex')}`,
      sessionId: session.id,
      type,
      actor,
      detail,
      timestamp: new Date().toISOString(),
    });
    if (session.events.length > 200) {
      session.events.length = 200;
    }
  }

  getQuizForSession(session: GameSession) {
    return store.db.quizzes.find((q) => q.id === session.quizId);
  }

  getCurrentQuestion(session: GameSession): Question | undefined {
    const quiz = this.getQuizForSession(session);
    if (!quiz) return undefined;
    const qId = session.questionOrder[session.currentQuestionIndex];
    if (!qId) return undefined;
    const raw = quiz.questions.find((q) => q.id === qId);
    if (!raw) return undefined;
    const optionOrder = session.optionOrders[raw.id];
    if (!optionOrder) return raw;
    const orderedOptions = optionOrder
      .map((oid) => raw.options.find((o) => o.id === oid))
      .filter((o): o is NonNullable<typeof o> => Boolean(o));
    return { ...raw, options: orderedOptions.length ? orderedOptions : raw.options };
  }

  sanitizeQuestion(q: Question): SafeQuestion {
    return {
      id: q.id,
      text: q.text,
      type: q.type,
      difficulty: q.difficulty,
      category: q.category,
      durationSec: q.durationSec,
      basePoints: q.basePoints,
      maxSpeedBonus: q.maxSpeedBonus,
      mediaUrl: q.mediaUrl,
      mediaDisplay: q.mediaDisplay,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
    };
  }

  computeLeaderboard(session: GameSession, topN?: number): LeaderboardEntry[] {
    const teamMap = new Map(session.teams.map((t) => [t.id, t]));
    const sorted = [...session.participants].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalResponseMs - b.totalResponseMs;
    });

    const entries: LeaderboardEntry[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const prev = i > 0 ? sorted[i - 1] : null;
      const isTied =
        prev !== null &&
        prev.score === p.score &&
        prev.correctCount === p.correctCount &&
        prev.totalResponseMs === p.totalResponseMs;
      const rank = isTied ? entries[i - 1].rank : i + 1;
      if (isTied && entries[i - 1]) {
        entries[i - 1].sharedRank = true;
      }
      const team = p.teamId ? teamMap.get(p.teamId) : undefined;
      entries.push({
        rank,
        participantId: p.id,
        nickname: p.nickname,
        avatarId: p.avatarId,
        teamId: p.teamId,
        teamName: team?.name,
        teamColor: team?.color,
        score: p.score,
        correctCount: p.correctCount,
        totalResponseMs: p.totalResponseMs,
        streak: p.streak,
        connected: p.connected,
        sharedRank: isTied,
      });
    }

    if (topN && topN > 0) {
      return entries.slice(0, topN);
    }
    return entries;
  }

  computeTeamLeaderboard(session: GameSession): TeamLeaderboardEntry[] {
    if (session.mode !== 'team' || session.teams.length === 0) return [];
    const rows = session.teams.map((team) => {
      const members = session.participants.filter((p) => p.teamId === team.id);
      const totalScore = members.reduce((acc, m) => acc + m.score, 0);
      const averageScore = members.length > 0 ? Math.round(totalScore / members.length) : 0;
      const correctCount = members.reduce((acc, m) => acc + m.correctCount, 0);
      const displayScore = session.teamAggregation === 'average' ? averageScore : totalScore;
      return {
        rank: 1,
        teamId: team.id,
        name: team.name,
        color: team.color,
        memberCount: members.length,
        totalScore,
        averageScore,
        displayScore,
        correctCount,
      };
    });
    rows.sort((a, b) => b.displayScore - a.displayScore || b.correctCount - a.correctCount);
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });
    return rows;
  }

  getAnswerDistribution(session: GameSession, question: Question): Record<string, number> {
    const dist: Record<string, number> = {};
    for (const opt of question.options) {
      dist[opt.id] = 0;
    }
    for (const ans of session.answers) {
      if (ans.questionId === question.id && dist[ans.optionId] !== undefined) {
        dist[ans.optionId] += 1;
      }
    }
    return dist;
  }

  /** Lazily advance countdown/question timers when running in serverless mode (e.g. Vercel) */
  syncTimersIfExpired(session: GameSession): void {
    const now = Date.now();
    if (session.status === 'countdown' && session.countdownEndsAt && now >= session.countdownEndsAt) {
      this.activateCurrentQuestion(session);
      return;
    }
    if (session.status === 'question' && session.questionDeadlineAt && now >= session.questionDeadlineAt) {
      this.revealQuestionInternal(session, 'Timer habis');
    }
  }

  buildSafeStatePayload(session: GameSession, channel: WsChannel, participantId?: string) {
    this.syncTimersIfExpired(session);
    const currentQuestion = this.getCurrentQuestion(session);
    const isRevealOrAfter = session.status === 'reveal' || session.status === 'leaderboard' || session.status === 'finished';

    // Never expose correctOptionId to player/display prior to reveal!
    const correctOptionId =
      currentQuestion && (channel === 'host' || isRevealOrAfter)
        ? currentQuestion.options.find((o) => o.isCorrect)?.id
        : undefined;

    const myParticipant = participantId
      ? session.participants.find((p) => p.id === participantId)
      : undefined;

    const myAnswer =
      participantId && currentQuestion
        ? session.answers.find((a) => a.participantId === participantId && a.questionId === currentQuestion.id)
        : undefined;

    const answeredCount = currentQuestion
      ? session.answers.filter((a) => a.questionId === currentQuestion.id).length
      : 0;

    const showLeaderboard =
      channel === 'host' ||
      session.showLeaderboardOnDisplay ||
      session.status === 'leaderboard' ||
      session.status === 'finished';

    const podiumWinnerCount = Math.max(1, Math.min(20, session.podiumWinnerCount ?? 3));
    const displayLimit =
      session.status === 'finished'
        ? Math.max(session.leaderboardTopN, podiumWinnerCount)
        : session.leaderboardTopN;

    const leaderboard = showLeaderboard
      ? this.computeLeaderboard(session, channel === 'host' ? undefined : displayLimit)
      : [];

    const teamLeaderboard = showLeaderboard ? this.computeTeamLeaderboard(session) : [];

    return {
      sessionId: session.id,
      pin: session.pin,
      isBookedPin: Boolean(session.isBookedPin),
      quizTitle: session.quizTitle,
      mode: session.mode,
      teamAggregation: session.teamAggregation,
      answerStyle: session.answerStyle,
      status: session.status,
      stateVersion: session.stateVersion,
      serverNow: Date.now(),
      currentQuestionIndex: session.currentQuestionIndex,
      totalQuestions: session.questionOrder.length,
      questionStartedAt: session.questionStartedAt,
      questionDeadlineAt: session.questionDeadlineAt,
      countdownEndsAt: session.countdownEndsAt,
      countdownDurationMs: session.countdownDurationMs,
      pausedRemainingMs: session.pausedRemainingMs,
      leaderboardTopN: session.leaderboardTopN,
      podiumWinnerCount,
      showLeaderboardOnDisplay: session.showLeaderboardOnDisplay,
      participantCount: session.participants.length,
      connectedCount: session.participants.filter((p) => p.connected).length,
      answeredCount,
      teams: session.teams,
      question: currentQuestion ? this.sanitizeQuestion(currentQuestion) : null,
      correctOptionId,
      explanation: currentQuestion && (channel === 'host' || isRevealOrAfter) ? currentQuestion.explanation : undefined,
      answerDistribution:
        currentQuestion && (channel === 'host' || isRevealOrAfter)
          ? this.getAnswerDistribution(session, currentQuestion)
          : undefined,
      leaderboard,
      teamLeaderboard,
      me: myParticipant
        ? {
            id: myParticipant.id,
            nickname: myParticipant.nickname,
            avatarId: myParticipant.avatarId,
            teamId: myParticipant.teamId,
            score: myParticipant.score,
            correctCount: myParticipant.correctCount,
            streak: myParticipant.streak,
            reconnectCount: myParticipant.reconnectCount,
            rank: this.computeLeaderboard(session).find((e) => e.participantId === myParticipant.id)?.rank || 1,
          }
        : undefined,
      myAnswer: myAnswer
        ? {
            optionId: myAnswer.optionId,
            submitted: true,
            // Only reveal correctness/points once in reveal/leaderboard/finished
            isCorrect: isRevealOrAfter ? myAnswer.isCorrect : undefined,
            pointsAwarded: isRevealOrAfter ? myAnswer.pointsAwarded : undefined,
            responseMs: myAnswer.responseMs,
          }
        : undefined,
      // Host & display roster fields
      participants:
        channel === 'host'
          ? session.participants
          : channel === 'display'
            ? session.participants.map((p) => ({
                id: p.id,
                nickname: p.nickname,
                avatarId: p.avatarId,
                teamId: p.teamId,
                connected: p.connected,
              }))
            : undefined,
      events: channel === 'host' ? session.events.slice(0, 40) : undefined,
    };
  }

  private sendSnapshotToClient(meta: ClientSocketMeta, session: GameSession): void {
    if (meta.ws.readyState !== WebSocket.OPEN) return;
    const payload = this.buildSafeStatePayload(session, meta.channel, meta.participantId);
    meta.ws.send(JSON.stringify({ type: 'state', payload }));
  }

  broadcastAll(session: GameSession): void {
    this.broadcastChannels(session, ['host', 'player', 'display']);
  }

  broadcastChannels(session: GameSession, channels: WsChannel[]): void {
    for (const meta of this.clients) {
      if (meta.sessionId === session.id && channels.includes(meta.channel)) {
        this.sendSnapshotToClient(meta, session);
      }
    }
    this.enqueueSupabaseBroadcast(session);
  }

  /** Push a lightweight state_changed signal via Supabase Realtime Broadcast HTTP API (0 secrets exposed) */
  private enqueueSupabaseBroadcast(session: GameSession): void {
    const sbUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const sbKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      ''
    ).trim();
    if (!sbUrl || !sbKey || sbKey.startsWith('PASTE_') || sbKey.startsWith('MY_')) {
      return;
    }

    const topic = `quizverse:pin:${session.pin.toUpperCase()}`;
    const p = fetch(`${sbUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event: 'state_changed',
            payload: {
              pin: session.pin,
              stateVersion: session.stateVersion,
              status: session.status,
              participantCount: session.participants.length,
              ts: Date.now(),
            },
          },
        ],
      }),
    })
      .then(() => undefined)
      .catch(() => undefined);

    this.pendingBroadcasts.push(p);
    if (this.pendingBroadcasts.length > 20) {
      this.pendingBroadcasts = this.pendingBroadcasts.slice(-10);
    }
  }

  /** Await any in-flight Supabase Realtime broadcasts before finishing a serverless request */
  async flushRealtimeBroadcasts(): Promise<void> {
    if (this.pendingBroadcasts.length === 0) return;
    const batch = this.pendingBroadcasts.splice(0);
    await Promise.allSettled(batch);
  }

  createGame(params: {
    hostId: string;
    quizId: string;
    mode: GameSession['mode'];
    teamAggregation: GameSession['teamAggregation'];
    answerStyle: GameSession['answerStyle'];
    leaderboardTopN: number;
    podiumWinnerCount?: number;
    maxParticipants: number;
    bookedPin?: string;
    teamNames?: string[];
    tournamentId?: string;
    tournamentRoundId?: string;
  }): GameSession {
    const quiz = store.db.quizzes.find((q) => q.id === params.quizId);
    if (!quiz) throw new Error('Quiz not found');
    if (quiz.questions.length === 0) throw new Error('Quiz has no questions');

    // Support custom Booked PIN or generate unique 6-digit PIN
    let pin = '';
    let isBookedPin = false;
    const rawBooked = (params.bookedPin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (rawBooked) {
      if (rawBooked.length < 4 || rawBooked.length > 8) {
        throw new Error('Booking PIN harus terdiri dari 4–8 karakter (huruf/angka).');
      }
      const activeConflict = store.db.gameSessions.find(
        (s) => s.pin.toUpperCase() === rawBooked && s.status !== 'finished' && s.status !== 'cancelled'
      );
      if (activeConflict) {
        throw new Error(`PIN "${rawBooked}" sedang aktif digunakan di sesi lain.`);
      }
      pin = rawBooked;
      isBookedPin = true;
    } else {
      for (let attempt = 0; attempt < 25; attempt++) {
        const candidate = String(Math.floor(100000 + Math.random() * 900000));
        const conflict = store.db.gameSessions.some(
          (s) => s.pin === candidate && s.status !== 'finished' && s.status !== 'cancelled'
        );
        if (!conflict) {
          pin = candidate;
          break;
        }
      }
      if (!pin) {
        pin = String(Math.floor(100000 + Math.random() * 900000));
      }
    }

    const questionOrder = quiz.questions.map((q) => q.id);
    if (quiz.shuffleQuestions) {
      shuffleArray(questionOrder);
    }

    const optionOrders: Record<string, string[]> = {};
    for (const q of quiz.questions) {
      const oids = q.options.map((o) => o.id);
      if (quiz.shuffleOptions) {
        shuffleArray(oids);
      }
      optionOrders[q.id] = oids;
    }

    const teams =
      params.mode === 'team'
        ? (params.teamNames && params.teamNames.length >= 2
            ? params.teamNames.slice(0, 6).map((name, idx) => ({
                id: `team_${idx + 1}`,
                name: name.trim() || TEAM_PALETTE[idx % TEAM_PALETTE.length].name,
                color: TEAM_PALETTE[idx % TEAM_PALETTE.length].color,
              }))
            : TEAM_PALETTE.slice(0, 4).map((t, idx) => ({
                id: `team_${idx + 1}`,
                name: t.name,
                color: t.color,
              })))
        : [];

    const session: GameSession = {
      id: `sess_${crypto.randomBytes(6).toString('hex')}`,
      pin,
      isBookedPin,
      quizId: quiz.id,
      quizTitle: quiz.title,
      hostId: params.hostId,
      mode: params.mode,
      teamAggregation: params.teamAggregation,
      answerStyle: params.answerStyle || quiz.answerStyle,
      maxParticipants: params.maxParticipants,
      status: 'waiting',
      stateVersion: 1,
      currentQuestionIndex: 0,
      questionOrder,
      optionOrders,
      leaderboardTopN: params.leaderboardTopN || 10,
      podiumWinnerCount: Math.max(1, Math.min(20, Math.floor(params.podiumWinnerCount || 3))),
      showLeaderboardOnDisplay: true,
      tournamentId: params.tournamentId,
      tournamentRoundId: params.tournamentRoundId,
      teams,
      participants: [],
      answers: [],
      events: [],
      createdAt: new Date().toISOString(),
    };

    this.logEvent(session, 'GAME_CREATED', 'Host', `Room PIN ${pin} dibuat (${params.mode})`);
    store.db.gameSessions.unshift(session);
    store.save();
    return session;
  }

  joinGame(pin: string, nickname: string, preferredTeamId?: string, avatarId?: string) {
    const cleanPin = pin.trim().toUpperCase();
    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === cleanPin);
    if (!session) throw new Error('Game PIN tidak ditemukan.');
    if (session.status === 'finished' || session.status === 'cancelled') {
      throw new Error('Sesi game ini sudah berakhir.');
    }
    if (session.participants.length >= session.maxParticipants) {
      throw new Error(`Kapasitas sesi penuh (maksimal ${session.maxParticipants} peserta).`);
    }

    const cleanNick = nickname.trim().slice(0, 32);
    if (cleanNick.length < 2) {
      throw new Error('Nickname minimal 2 karakter.');
    }

    // Check duplicate nickname in active session
    const duplicate = session.participants.find(
      (p) => p.nickname.toLowerCase() === cleanNick.toLowerCase()
    );
    const finalNick = duplicate
      ? `${cleanNick} #${Math.floor(10 + Math.random() * 89)}`
      : cleanNick;

    let assignedTeamId: string | undefined;
    if (session.mode === 'team' && session.teams.length > 0) {
      if (preferredTeamId && session.teams.some((t) => t.id === preferredTeamId)) {
        assignedTeamId = preferredTeamId;
      } else {
        // Balanced auto-assign to smallest team
        const counts = session.teams.map((t) => ({
          id: t.id,
          count: session.participants.filter((p) => p.teamId === t.id).length,
        }));
        counts.sort((a, b) => a.count - b.count);
        assignedTeamId = counts[0]?.id;
      }
    }

    const cleanAvatarId =
      typeof avatarId === 'string' && avatarId.trim().length > 0
        ? avatarId.trim().slice(0, 32)
        : 'mochi-cat';

    const participant: Participant = {
      id: `part_${crypto.randomBytes(6).toString('hex')}`,
      sessionId: session.id,
      nickname: finalNick,
      avatarId: cleanAvatarId,
      teamId: assignedTeamId,
      score: 0,
      correctCount: 0,
      totalResponseMs: 0,
      streak: 0,
      connected: true,
      reconnectCount: 0,
      joinedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

    session.participants.push(participant);
    store.db.participantTokens.push({
      participantId: participant.id,
      sessionId: session.id,
      tokenHash,
      revoked: false,
      expiresAt,
    });

    this.logEvent(session, 'PLAYER_JOINED', finalNick, 'Bergabung ke waiting room');
    store.save();
    this.broadcastChannels(session, ['host', 'display']);

    return {
      session,
      participant,
      sessionToken: rawToken,
    };
  }

  reconnectPlayer(pin: string, rawToken: string) {
    const cleanPin = pin.trim().toUpperCase();
    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === cleanPin);
    if (!session) throw new Error('Sesi game tidak ditemukan.');

    const tokenHash = hashToken(rawToken);
    const tokenRow = store.db.participantTokens.find(
      (t) => t.sessionId === session.id && t.tokenHash === tokenHash && !t.revoked
    );
    if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
      throw new Error('Token sesi tidak valid atau sudah kadaluarsa.');
    }

    const participant = session.participants.find((p) => p.id === tokenRow.participantId);
    if (!participant) {
      throw new Error('Data peserta tidak ditemukan.');
    }

    participant.connected = true;
    participant.lastSeenAt = new Date().toISOString();
    participant.reconnectCount += 1;
    this.logEvent(session, 'PLAYER_RECONNECT', participant.nickname, 'Memulihkan sesi & skor');
    store.save();
    this.broadcastChannels(session, ['host', 'display']);

    return {
      session,
      participant,
      state: this.buildSafeStatePayload(session, 'player', participant.id),
    };
  }

  /** Read-only player state snapshot for live polling fallback (does not increment reconnectCount) */
  getPlayerState(pin: string, rawToken: string) {
    const cleanPin = pin.trim().toUpperCase();
    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === cleanPin);
    if (!session) throw new Error('Sesi game tidak ditemukan.');

    const tokenHash = hashToken(rawToken);
    const tokenRow = store.db.participantTokens.find(
      (t) => t.sessionId === session.id && t.tokenHash === tokenHash && !t.revoked
    );
    if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
      throw new Error('Token sesi tidak valid atau sudah kadaluarsa.');
    }

    const participant = session.participants.find((p) => p.id === tokenRow.participantId);
    if (!participant) {
      throw new Error('Data peserta tidak ditemukan.');
    }

    participant.connected = true;
    participant.lastSeenAt = new Date().toISOString();
    return {
      participantId: participant.id,
      state: this.buildSafeStatePayload(session, 'player', participant.id),
    };
  }

  startGame(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    if (session.status !== 'waiting') {
      throw new Error('Game hanya bisa dimulai dari status waiting.');
    }
    const countdownMs = 3800;
    session.currentQuestionIndex = 0;
    session.status = 'countdown';
    session.countdownDurationMs = countdownMs;
    session.countdownEndsAt = Date.now() + countdownMs;
    session.stateVersion += 1;
    this.logEvent(session, 'GAME_STARTED', 'Host', 'Memulai hitungan mundur 3-2-1 pertanyaan pertama');
    store.save();
    this.broadcastAll(session);

    this.scheduleTransition(session, countdownMs, () => {
      this.activateCurrentQuestion(session);
    });
    return session;
  }

  private activateCurrentQuestion(session: GameSession): void {
    const q = this.getCurrentQuestion(session);
    if (!q) {
      this.finishGameInternal(session);
      return;
    }
    const now = Date.now();
    session.status = 'question';
    session.stateVersion += 1;
    session.questionStartedAt = now;
    session.questionDeadlineAt = now + q.durationSec * 1000;
    session.pausedRemainingMs = undefined;
    this.logEvent(session, 'QUESTION_ACTIVE', 'Server', `Soal ${session.currentQuestionIndex + 1} aktif (${q.durationSec}s)`);
    store.save();
    this.broadcastAll(session);

    this.scheduleTransition(session, q.durationSec * 1000, () => {
      if (session.status === 'question') {
        this.revealQuestionInternal(session, 'Timer habis');
      }
    });
  }

  revealQuestion(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    this.clearTimer(session.id);
    this.revealQuestionInternal(session, 'Host membuka kunci jawaban');
    return session;
  }

  private revealQuestionInternal(session: GameSession, reason: string): void {
    if (session.status !== 'question' && session.status !== 'paused') return;
    const q = this.getCurrentQuestion(session);
    // Reset streaks for participants who did not answer or answered wrong?
    // Wait: wrong answers already reset streak on submit; unanswered participants get streak = 0
    if (q) {
      const answeredSet = new Set(
        session.answers.filter((a) => a.questionId === q.id).map((a) => a.participantId)
      );
      for (const p of session.participants) {
        if (!answeredSet.has(p.id)) {
          p.streak = 0;
        }
      }
    }
    session.status = 'reveal';
    session.stateVersion += 1;
    session.pausedRemainingMs = undefined;
    this.logEvent(session, 'QUESTION_REVEALED', 'Server', reason);
    store.save();
    this.broadcastAll(session);
  }

  showLeaderboardPhase(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    this.clearTimer(session.id);
    session.status = 'leaderboard';
    session.stateVersion += 1;
    this.logEvent(session, 'LEADERBOARD_SHOWN', 'Host', 'Menampilkan klasemen sementara');
    store.save();
    this.broadcastAll(session);
    return session;
  }

  nextQuestion(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    this.clearTimer(session.id);
    if (session.currentQuestionIndex + 1 >= session.questionOrder.length) {
      this.finishGameInternal(session);
      return session;
    }
    const countdownMs = 3600;
    session.currentQuestionIndex += 1;
    session.status = 'countdown';
    session.countdownDurationMs = countdownMs;
    session.countdownEndsAt = Date.now() + countdownMs;
    session.stateVersion += 1;
    this.logEvent(session, 'NEXT_QUESTION', 'Host', `Menuju soal ${session.currentQuestionIndex + 1}`);
    store.save();
    this.broadcastAll(session);

    this.scheduleTransition(session, countdownMs, () => {
      this.activateCurrentQuestion(session);
    });
    return session;
  }

  pauseGame(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    if (session.status !== 'question') {
      throw new Error('Hanya sesi yang sedang berjalan pada soal yang bisa dijeda.');
    }
    this.clearTimer(session.id);
    const remaining = Math.max(0, (session.questionDeadlineAt || Date.now()) - Date.now());
    session.previousStatusBeforePause = session.status;
    session.status = 'paused';
    session.pausedRemainingMs = remaining;
    session.stateVersion += 1;
    this.logEvent(session, 'GAME_PAUSED', 'Host', `Dijeda (sisa ${Math.ceil(remaining / 1000)}s)`);
    store.save();
    this.broadcastAll(session);
    return session;
  }

  resumeGame(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    if (session.status !== 'paused') {
      throw new Error('Game tidak dalam status paused.');
    }
    const q = this.getCurrentQuestion(session);
    const remaining = session.pausedRemainingMs ?? (q ? q.durationSec * 1000 : 10000);
    const totalMs = q ? q.durationSec * 1000 : 20000;
    const now = Date.now();
    session.status = 'question';
    session.questionDeadlineAt = now + remaining;
    session.questionStartedAt = session.questionDeadlineAt - totalMs;
    session.pausedRemainingMs = undefined;
    session.stateVersion += 1;
    this.logEvent(session, 'GAME_RESUMED', 'Host', 'Permainan dilanjutkan');
    store.save();
    this.broadcastAll(session);

    this.scheduleTransition(session, remaining, () => {
      if (session.status === 'question') {
        this.revealQuestionInternal(session, 'Timer habis');
      }
    });
    return session;
  }

  finishGame(sessionId: string, hostId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    this.clearTimer(session.id);
    this.finishGameInternal(session);
    return session;
  }

  /** Replay or completely reset a session while keeping the exact same PIN & QR Code */
  resetSession(
    sessionId: string,
    hostId: string,
    options: { keepParticipants?: boolean } = {}
  ): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    this.clearTimer(session.id);

    const quiz = this.getQuizForSession(session);
    if (quiz && quiz.questions.length > 0) {
      const questionOrder = quiz.questions.map((q) => q.id);
      if (quiz.shuffleQuestions) shuffleArray(questionOrder);
      session.questionOrder = questionOrder;

      const optionOrders: Record<string, string[]> = {};
      for (const q of quiz.questions) {
        const oids = q.options.map((o) => o.id);
        if (quiz.shuffleOptions) shuffleArray(oids);
        optionOrders[q.id] = oids;
      }
      session.optionOrders = optionOrders;
      session.quizTitle = quiz.title;
    }

    session.status = 'waiting';
    session.currentQuestionIndex = 0;
    session.questionStartedAt = undefined;
    session.questionDeadlineAt = undefined;
    session.countdownEndsAt = undefined;
    session.countdownDurationMs = undefined;
    session.pausedRemainingMs = undefined;
    session.finishedAt = undefined;
    session.answers = [];

    if (options.keepParticipants) {
      for (const p of session.participants) {
        p.score = 0;
        p.correctCount = 0;
        p.totalResponseMs = 0;
        p.streak = 0;
      }
      this.logEvent(
        session,
        'GAME_REPLAYED',
        'Host',
        `Replay sesi dengan PIN ${session.pin} (peserta dipertahankan, skor direset)`
      );
    } else {
      // Notify & disconnect all active player sockets before clearing participants
      for (const meta of Array.from(this.clients)) {
        if (meta.sessionId === session.id && meta.channel === 'player') {
          if (meta.ws.readyState === WebSocket.OPEN) {
            meta.ws.send(
              JSON.stringify({
                type: 'kicked',
                message: 'Sesi telah di-Replay & direset oleh Host. Silakan gabung ulang.',
              })
            );
          }
          meta.ws.close();
        }
      }
      session.participants = [];
      for (const t of store.db.participantTokens) {
        if (t.sessionId === session.id) {
          t.revoked = true;
        }
      }
      this.logEvent(
        session,
        'GAME_REPLAY_RESET',
        'Host',
        `Replay & Reset sesi dengan PIN ${session.pin} (skor & seluruh peserta direset)`
      );
    }

    session.stateVersion += 1;
    store.save();
    this.broadcastAll(session);
    return session;
  }

  /** Kick a specific participant from the session by ID */
  kickParticipant(sessionId: string, hostId: string, participantId: string): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    const idx = session.participants.findIndex((p) => p.id === participantId);
    if (idx === -1) {
      throw new Error('Peserta tidak ditemukan di sesi ini.');
    }
    const [removed] = session.participants.splice(idx, 1);

    // Remove answers submitted by kicked participant so stats & distribution stay accurate
    session.answers = session.answers.filter((a) => a.participantId !== participantId);

    // Revoke participant session tokens so they cannot auto-reconnect
    for (const t of store.db.participantTokens) {
      if (t.sessionId === session.id && t.participantId === participantId) {
        t.revoked = true;
      }
    }

    // Disconnect active player WebSocket(s) immediately
    for (const meta of Array.from(this.clients)) {
      if (
        meta.sessionId === session.id &&
        meta.channel === 'player' &&
        meta.participantId === participantId
      ) {
        if (meta.ws.readyState === WebSocket.OPEN) {
          meta.ws.send(
            JSON.stringify({
              type: 'kicked',
              message: 'Anda telah dikeluarkan dari sesi oleh Host.',
            })
          );
        }
        meta.ws.close();
      }
    }

    session.stateVersion += 1;
    this.logEvent(session, 'PLAYER_KICKED', 'Host', `Mengeluarkan peserta "${removed.nickname}"`);
    store.save();
    this.broadcastChannels(session, ['host', 'display']);
    return session;
  }

  private finishGameInternal(session: GameSession): void {
    session.status = 'finished';
    session.stateVersion += 1;
    session.finishedAt = new Date().toISOString();
    this.logEvent(session, 'GAME_FINISHED', 'Server', 'Kompetisi selesai & podium dibuka');
    store.save();
    this.broadcastAll(session);
  }

  updateDisplaySettings(
    sessionId: string,
    hostId: string,
    settings: {
      leaderboardTopN?: number;
      podiumWinnerCount?: number;
      showLeaderboardOnDisplay?: boolean;
    }
  ): GameSession {
    const session = this.requireHostSession(sessionId, hostId);
    if (typeof settings.leaderboardTopN === 'number' && settings.leaderboardTopN >= 1) {
      session.leaderboardTopN = Math.min(500, Math.floor(settings.leaderboardTopN));
    }
    if (typeof settings.podiumWinnerCount === 'number' && settings.podiumWinnerCount >= 1) {
      session.podiumWinnerCount = Math.min(20, Math.floor(settings.podiumWinnerCount));
    }
    if (typeof settings.showLeaderboardOnDisplay === 'boolean') {
      session.showLeaderboardOnDisplay = settings.showLeaderboardOnDisplay;
    }
    session.stateVersion += 1;
    store.save();
    this.broadcastAll(session);
    return session;
  }

  submitAnswer(params: {
    pin: string;
    rawToken: string;
    questionId: string;
    optionId: string;
  }) {
    const cleanPin = params.pin.trim().toUpperCase();
    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === cleanPin);
    if (!session) throw new Error('Sesi game tidak ditemukan.');

    const tokenHash = hashToken(params.rawToken);
    const tokenRow = store.db.participantTokens.find(
      (t) => t.sessionId === session.id && t.tokenHash === tokenHash && !t.revoked
    );
    if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
      throw new Error('Token sesi tidak valid.');
    }

    const participant = session.participants.find((p) => p.id === tokenRow.participantId);
    if (!participant) throw new Error('Peserta tidak ditemukan.');

    if (session.status !== 'question') {
      throw new Error('Pertanyaan tidak sedang menerima jawaban.');
    }

    const activeQ = this.getCurrentQuestion(session);
    if (!activeQ || activeQ.id !== params.questionId) {
      throw new Error('Pertanyaan tidak sesuai dengan soal aktif saat ini.');
    }

    const now = Date.now();
    if (session.questionDeadlineAt && now > session.questionDeadlineAt + 250) {
      throw new Error('Batas waktu menjawab telah berakhir.');
    }

    // Idempotency / unique constraint check: (participantId, questionId)
    const existing = session.answers.find(
      (a) => a.participantId === participant.id && a.questionId === activeQ.id
    );
    if (existing) {
      return {
        alreadySubmitted: true,
        answer: {
          optionId: existing.optionId,
          submitted: true,
          responseMs: existing.responseMs,
        },
      };
    }

    const chosenOption = activeQ.options.find((o) => o.id === params.optionId);
    if (!chosenOption) {
      throw new Error('Opsi jawaban tidak valid untuk pertanyaan ini.');
    }

    const totalMs = activeQ.durationSec * 1000;
    const startedAt = session.questionStartedAt || now;
    const deadlineAt = session.questionDeadlineAt || startedAt + totalMs;
    const remainingMs = Math.max(0, Math.min(totalMs, deadlineAt - now));
    const responseMs = Math.max(100, Math.min(totalMs, now - startedAt));

    // PRD 5.7 Formula: Score = BasePoint + floor(MaxSpeedBonus * RemainingTime / TotalTime)
    const pointsAwarded = chosenOption.isCorrect
      ? activeQ.basePoints + Math.floor((activeQ.maxSpeedBonus * remainingMs) / totalMs)
      : 0;

    const answer: GameAnswer = {
      id: `ans_${crypto.randomBytes(6).toString('hex')}`,
      sessionId: session.id,
      participantId: participant.id,
      questionId: activeQ.id,
      optionId: chosenOption.id,
      isCorrect: chosenOption.isCorrect,
      pointsAwarded,
      responseMs,
      answeredAt: new Date().toISOString(),
    };

    session.answers.push(answer);
    participant.score += pointsAwarded;
    participant.totalResponseMs += responseMs;
    participant.lastSeenAt = new Date().toISOString();
    if (chosenOption.isCorrect) {
      participant.correctCount += 1;
      participant.streak += 1;
    } else {
      participant.streak = 0;
    }

    store.save();

    // Check if all connected participants have answered -> auto-reveal if >=1 participant
    const activeConnected = session.participants.filter((p) => p.connected);
    const answeredForQ = new Set(
      session.answers.filter((a) => a.questionId === activeQ.id).map((a) => a.participantId)
    );
    if (
      activeConnected.length > 0 &&
      activeConnected.every((p) => answeredForQ.has(p.id))
    ) {
      this.clearTimer(session.id);
      this.revealQuestionInternal(session, 'Semua peserta aktif telah menjawab');
    } else {
      this.broadcastChannels(session, ['host', 'display']);
    }

    const isRevealedNow = session.status !== 'question';

    return {
      alreadySubmitted: false,
      answer: {
        optionId: answer.optionId,
        submitted: true,
        responseMs: answer.responseMs,
        ...(isRevealedNow
          ? {
              isCorrect: answer.isCorrect,
              pointsAwarded: answer.pointsAwarded,
            }
          : {}),
      },
    };
  }

  buildAnalyticsReport(sessionId: string): SessionAnalyticsReport {
    const session = store.db.gameSessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Sesi tidak ditemukan.');
    const quiz = store.db.quizzes.find((q) => q.id === session.quizId);
    const questions = quiz?.questions || [];

    const totalParticipants = session.participants.length;
    const activeParticipants = session.participants.filter((p) => p.connected).length;
    const disconnectedCount = session.participants.filter((p) => !p.connected).length;
    const totalReconnects = session.participants.reduce((acc, p) => acc + p.reconnectCount, 0);

    const totalAnswers = session.answers.length;
    const totalCorrect = session.answers.filter((a) => a.isCorrect).length;
    const overallAccuracyPct = totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0;
    const avgResponseMs =
      totalAnswers > 0
        ? Math.round(session.answers.reduce((acc, a) => acc + a.responseMs, 0) / totalAnswers)
        : 0;

    const questionStats = session.questionOrder
      .map((qId) => questions.find((q) => q.id === qId))
      .filter((q): q is Question => Boolean(q))
      .map((q) => {
        const qAnswers = session.answers.filter((a) => a.questionId === q.id);
        const correct = qAnswers.filter((a) => a.isCorrect).length;
        const accPct = qAnswers.length > 0 ? Math.round((correct / qAnswers.length) * 100) : 0;
        const qAvgMs =
          qAnswers.length > 0
            ? Math.round(qAnswers.reduce((acc, a) => acc + a.responseMs, 0) / qAnswers.length)
            : 0;
        return {
          questionId: q.id,
          questionText: q.text,
          category: q.category,
          difficulty: q.difficulty,
          totalAnswered: qAnswers.length,
          correctCount: correct,
          accuracyPct: accPct,
          errorRatePct: qAnswers.length > 0 ? 100 - accPct : 0,
          avgResponseMs: qAvgMs,
        };
      });

    const catMap = new Map<string, { answered: number; correct: number }>();
    for (const qs of questionStats) {
      const prev = catMap.get(qs.category) || { answered: 0, correct: 0 };
      prev.answered += qs.totalAnswered;
      prev.correct += qs.correctCount;
      catMap.set(qs.category, prev);
    }

    const categoryStats = Array.from(catMap.entries()).map(([category, val]) => ({
      category,
      totalAnswered: val.answered,
      accuracyPct: val.answered > 0 ? Math.round((val.correct / val.answered) * 100) : 0,
    }));

    return {
      sessionId: session.id,
      pin: session.pin,
      quizTitle: session.quizTitle,
      mode: session.mode,
      createdAt: session.createdAt,
      finishedAt: session.finishedAt,
      totalParticipants,
      activeParticipants,
      disconnectedCount,
      totalReconnects,
      overallAccuracyPct,
      avgResponseMs,
      questionStats,
      categoryStats,
      leaderboard: this.computeLeaderboard(session),
      teamLeaderboard: this.computeTeamLeaderboard(session),
    };
  }

  private requireHostSession(sessionId: string, hostId: string): GameSession {
    const session = store.db.gameSessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Sesi game tidak ditemukan.');
    if (session.hostId !== hostId) {
      const actor = store.db.users.find((u) => u.id === hostId);
      if (actor?.role !== 'super_admin') {
        throw new Error('Anda tidak memiliki akses ke sesi game ini.');
      }
    }
    return session;
  }
}

// Deterministic host session signing key across serverless instances (e.g. Vercel lambdas)
function getHostTokenSecret(): string {
  const seed =
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    'quizverse_default_host_secret_v1';
  return crypto.createHash('sha256').update(`quizverse-host-jwt:${seed}`).digest('hex');
}

export function signHostToken(userId: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24;
  const payload = Buffer.from(JSON.stringify({ userId, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getHostTokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyHostToken(token: string): { userId: string } | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getHostTokenSecret())
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      userId: string;
      exp: number;
    };
    if (!decoded.userId || decoded.exp < Date.now()) return null;
    return { userId: decoded.userId };
  } catch {
    return null;
  }
}

function verifyHostSessionToken(token: string, expectedHostId: string): boolean {
  if (!token) return false;
  const verified = verifyHostToken(token);
  if (!verified) return false;
  if (verified.userId === expectedHostId) return true;
  const u = store.db.users.find((user) => user.id === verified.userId);
  return u?.role === 'super_admin';
}

function shuffleArray<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export const gameEngine = new GameEngine();
