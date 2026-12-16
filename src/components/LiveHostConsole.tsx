import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Flag,
  Monitor,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Search,
  SkipForward,
  Trophy,
  UserX,
  Users,
} from 'lucide-react';
import type {
  AnswerStyle,
  GameMode,
  GameSession,
  PlanEntitlements,
  QuestionMediaDisplay,
  Quiz,
  TeamAggregation,
} from '../types/quizverse';
import { apiFetch, buildWsUrl, getHostAuthToken, OPTION_VISUALS } from '../lib/api';
import { CuteAvatar, getDeterministicAvatarId } from './CuteAvatars';
import { AudioToggleButton, FestiveCountdown, FinalistPodium } from './GameEffects';
import { QuestionWithMedia } from './QuestionMedia';
import { soundEngine } from '../lib/soundEngine';
import { subscribePinRealtime } from '../lib/realtimeSync';

interface LiveHostState {
  sessionId: string;
  pin: string;
  isBookedPin?: boolean;
  quizTitle: string;
  mode: GameMode;
  teamAggregation: TeamAggregation;
  answerStyle: AnswerStyle;
  status: GameSession['status'];
  stateVersion: number;
  serverNow: number;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionStartedAt?: number;
  questionDeadlineAt?: number;
  countdownEndsAt?: number;
  countdownDurationMs?: number;
  pausedRemainingMs?: number;
  leaderboardTopN: number;
  podiumWinnerCount?: number;
  showLeaderboardOnDisplay: boolean;
  participantCount: number;
  connectedCount: number;
  answeredCount: number;
  teams: GameSession['teams'];
  question: {
    id: string;
    text: string;
    durationSec: number;
    basePoints: number;
    maxSpeedBonus: number;
    mediaUrl?: string;
    mediaDisplay?: QuestionMediaDisplay;
    options: Array<{ id: string; text: string }>;
  } | null;
  correctOptionId?: string;
  answerDistribution?: Record<string, number>;
  leaderboard: Array<{
    rank: number;
    participantId: string;
    nickname: string;
    avatarId?: string;
    teamName?: string;
    teamColor?: string;
    score: number;
    correctCount: number;
    streak: number;
    connected: boolean;
  }>;
  teamLeaderboard: Array<{
    rank: number;
    teamId: string;
    name: string;
    color: string;
    memberCount: number;
    displayScore: number;
  }>;
  participants?: GameSession['participants'];
  events?: GameSession['events'];
}

interface SessionSummaryItem {
  id: string;
  pin: string;
  isBookedPin?: boolean;
  quizTitle: string;
  mode: GameMode;
  status: GameSession['status'];
  participantCount: number;
  connectedCount: number;
  createdAt: string;
}

interface LiveHostConsoleProps {
  quizzes: Quiz[];
  entitlements: PlanEntitlements;
  preselectedQuizId?: string;
  onOpenPresentation: (pin: string) => void;
}

export const LiveHostConsole: React.FC<LiveHostConsoleProps> = ({
  quizzes,
  entitlements,
  preselectedQuizId,
  onOpenPresentation,
}) => {
  const [sessions, setSessions] = useState<SessionSummaryItem[]>([]);
  const [activeState, setActiveState] = useState<LiveHostState | null>(null);
  const [qrData, setQrData] = useState<{ joinUrl: string; svg: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedJoinPinUrl, setCopiedJoinPinUrl] = useState(false);

  // Setup Form State
  const [quizId, setQuizId] = useState(preselectedQuizId || quizzes[0]?.id || '');
  const [mode, setMode] = useState<GameMode>('individual');
  const [teamAggregation, setTeamAggregation] = useState<TeamAggregation>('average');
  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>('abcd');
  const [leaderboardTopN, setLeaderboardTopN] = useState(10);
  const [podiumWinnerCount, setPodiumWinnerCount] = useState(3);
  const [bookedPin, setBookedPin] = useState('');
  const [teamNamesText, setTeamNamesText] = useState('Tim Merah, Tim Biru, Tim Emas, Tim Hijau');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');
  const [kickingId, setKickingId] = useState<string | null>(null);

  // Countdown tick
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const prevStatusRef = useRef<GameSession['status'] | null>(null);
  const prevParticipantCountRef = useRef<number>(0);
  const lastTickSecRef = useRef<number>(-1);

  const loadSessions = async () => {
    try {
      const res = await apiFetch<{ sessions: SessionSummaryItem[] }>('/api/games');
      setSessions(res.sessions);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    if (preselectedQuizId) setQuizId(preselectedQuizId);
  }, [preselectedQuizId]);

  // Connect Host WebSocket + Supabase Realtime Broadcast (zero 1s polling on Vercel!)
  useEffect(() => {
    if (!activeState?.pin || !activeState?.sessionId) return;
    let unmounted = false;
    let wsOpen = false;
    let realtimeConnected = false;
    const sessionId = activeState.sessionId;
    const currentPin = activeState.pin;
    const token = getHostAuthToken() || '';

    const fetchHostSnapshot = () => {
      if (unmounted) return;
      apiFetch<{ state: LiveHostState }>(`/api/games/${sessionId}/host-state`)
        .then((res) => {
          if (unmounted) return;
          setActiveState((prev) =>
            !prev || res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch(() => {});
    };

    const ws = new WebSocket(
      buildWsUrl({ pin: currentPin, channel: 'host', hostToken: token })
    );
    wsRef.current = ws;

    ws.onopen = () => {
      wsOpen = true;
    };
    ws.onclose = () => {
      wsOpen = false;
    };
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'state' && msg.payload) {
          setActiveState((prev) =>
            !prev || msg.payload.stateVersion >= prev.stateVersion ? msg.payload : prev
          );
        }
      } catch {
        // ignore
      }
    };

    const unsubscribeRealtime = subscribePinRealtime(currentPin, {
      onStateChanged: () => {
        if (!wsOpen) fetchHostSnapshot();
      },
      onStatusChange: (connected) => {
        realtimeConnected = connected;
      },
    });

    const pollId = window.setInterval(() => {
      if (unmounted || wsOpen || realtimeConnected || document.hidden) return;
      fetchHostSnapshot();
    }, 12000);

    return () => {
      unmounted = true;
      window.clearInterval(pollId);
      unsubscribeRealtime();
      ws.close();
      wsRef.current = null;
    };
  }, [activeState?.pin, activeState?.sessionId]);

  // Single boundary refresh when countdown/question timer ends on serverless
  useEffect(() => {
    if (!activeState?.sessionId) return;
    const deadline =
      activeState.status === 'countdown'
        ? activeState.countdownEndsAt
        : activeState.status === 'question'
          ? activeState.questionDeadlineAt
          : undefined;
    if (!deadline) return;
    const offset = typeof activeState.serverNow === 'number' ? activeState.serverNow - Date.now() : 0;
    const delayMs = Math.max(150, deadline - (Date.now() + offset) + 250);
    const sid = activeState.sessionId;
    const id = window.setTimeout(() => {
      apiFetch<{ state: LiveHostState }>(`/api/games/${sid}/host-state`)
        .then((res) => {
          setActiveState((prev) =>
            !prev || res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch(() => {});
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [activeState?.sessionId, activeState?.status, activeState?.countdownEndsAt, activeState?.questionDeadlineAt]);

  // Fetch QR SVG when activeState.pin changes
  useEffect(() => {
    if (!activeState?.pin) {
      setQrData(null);
      return;
    }
    apiFetch<{ joinUrl: string; svg: string }>(`/api/games/qr/${activeState.pin}`)
      .then(setQrData)
      .catch(() => {});
  }, [activeState?.pin]);

  // Server-deadline live timer ticker
  useEffect(() => {
    if (!activeState) return;
    const updateTimer = () => {
      if (activeState.status === 'paused' && typeof activeState.pausedRemainingMs === 'number') {
        setRemainingSec(Math.ceil(activeState.pausedRemainingMs / 1000));
        return;
      }
      if (activeState.status === 'question' && activeState.questionDeadlineAt) {
        const ms = Math.max(0, activeState.questionDeadlineAt - Date.now());
        setRemainingSec(Math.ceil(ms / 1000));
      } else {
        setRemainingSec(0);
      }
    };
    updateTimer();
    const id = setInterval(updateTimer, 200);
    return () => clearInterval(id);
  }, [activeState?.status, activeState?.questionDeadlineAt, activeState?.pausedRemainingMs]);

  // Audio cues for Live Host Console
  useEffect(() => {
    return () => {
      soundEngine.setBgm('none');
    };
  }, []);

  useEffect(() => {
    if (!activeState) {
      prevStatusRef.current = null;
      prevParticipantCountRef.current = 0;
      soundEngine.setBgm('none');
      return;
    }
    if (
      activeState.status === 'waiting' &&
      prevParticipantCountRef.current > 0 &&
      activeState.participantCount > prevParticipantCountRef.current
    ) {
      soundEngine.playJoin();
    }
    prevParticipantCountRef.current = activeState.participantCount;

    if (prevStatusRef.current !== activeState.status) {
      prevStatusRef.current = activeState.status;
      if (activeState.status === 'question') {
        soundEngine.playQuestionStart();
        soundEngine.setQuestionBgm(activeState.currentQuestionIndex);
      } else if (activeState.status === 'reveal') {
        soundEngine.setBgm('none');
        soundEngine.playRevealHost();
      } else if (activeState.status === 'leaderboard') {
        soundEngine.setBgm('none');
        soundEngine.playLeaderboard();
      } else if (activeState.status === 'finished') {
        soundEngine.startPodiumCelebration();
      } else {
        soundEngine.setBgm('none');
      }
    } else if (activeState.status === 'question') {
      soundEngine.setQuestionBgm(activeState.currentQuestionIndex);
    }
  }, [activeState?.status, activeState?.participantCount, activeState?.currentQuestionIndex]);

  useEffect(() => {
    if (activeState?.status !== 'question') {
      lastTickSecRef.current = -1;
      return;
    }
    if (remainingSec > 0 && remainingSec <= 5 && remainingSec !== lastTickSecRef.current) {
      lastTickSecRef.current = remainingSec;
      soundEngine.playTimerTick(remainingSec <= 3);
    }
  }, [activeState?.status, remainingSec]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quizId) {
      setError('Pilih kuis terlebih dahulu.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const teamNames = teamNamesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ session: LiveHostState }>('/api/games', {
        method: 'POST',
        body: JSON.stringify({
          quizId,
          mode,
          teamAggregation,
          answerStyle,
          leaderboardTopN,
          podiumWinnerCount,
          bookedPin: bookedPin.trim() || undefined,
          teamNames,
        }),
      });
      setActiveState(res.session);
      setBookedPin('');
      loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat sesi game.');
    } finally {
      setCreating(false);
    }
  };

  const openExistingSession = async (sessionId: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ state: LiveHostState }>(`/api/games/${sessionId}/host-state`);
      setActiveState(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka sesi.');
    }
  };

  const sendCommand = async (action: 'start' | 'reveal' | 'leaderboard' | 'next' | 'pause' | 'resume' | 'finish') => {
    if (!activeState) return;
    setError(null);
    try {
      const res = await apiFetch<{ state: LiveHostState }>(
        `/api/games/${activeState.sessionId}/${action}`,
        { method: 'POST' }
      );
      setActiveState(res.state);
      loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim perintah.');
    }
  };

  const resetOrReplaySession = async (sessionId: string, keepParticipants = false) => {
    setError(null);
    try {
      const res = await apiFetch<{ state: LiveHostState }>(`/api/games/${sessionId}/reset`, {
        method: 'POST',
        body: JSON.stringify({ keepParticipants }),
      });
      setActiveState(res.state);
      setPlayerSearch('');
      loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mereset / replay sesi.');
    }
  };

  const handleKickParticipant = async (participantId: string) => {
    if (!activeState || kickingId) return;
    setError(null);
    setKickingId(participantId);
    try {
      const res = await apiFetch<{ state: LiveHostState }>(
        `/api/games/${activeState.sessionId}/participants/${participantId}`,
        { method: 'DELETE' }
      );
      setActiveState(res.state);
      loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengeluarkan peserta.');
    } finally {
      setKickingId(null);
    }
  };

  const updateDisplayConfig = async (patch: {
    leaderboardTopN?: number;
    podiumWinnerCount?: number;
    showLeaderboardOnDisplay?: boolean;
  }) => {
    if (!activeState) return;
    try {
      const res = await apiFetch<{ state: LiveHostState }>(
        `/api/games/${activeState.sessionId}/display-settings`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      setActiveState(res.state);
    } catch {
      // ignore
    }
  };

  const copyJoinUrl = () => {
    if (!qrData?.joinUrl) return;
    navigator.clipboard.writeText(qrData.joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyPinPortalUrl = () => {
    const base = qrData?.joinUrl ? new URL(qrData.joinUrl).origin : window.location.origin;
    navigator.clipboard.writeText(`${base}/join`);
    setCopiedJoinPinUrl(true);
    setTimeout(() => setCopiedJoinPinUrl(false), 1800);
  };

  if (activeState) {
    return (
      <div className="space-y-6">
        {/* Console Header */}
        <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Live Host Console</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{activeState.mode} Mode</span>
              <span aria-hidden="true">·</span>
              <span>Status: {activeState.status}</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {activeState.quizTitle}
            </h1>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <div className="font-mono text-2xl font-bold tracking-widest text-blue-400 tabular-nums inline-flex items-center gap-2">
                <span>PIN {activeState.pin}</span>
                {activeState.isBookedPin && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-sans font-bold tracking-normal inline-flex items-center gap-1">
                    <Bookmark className="w-3 h-3" />
                    PIN Terbooking
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={copyJoinUrl}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Link Disalin' : 'Salin Link Join'}
              </button>
              <button
                type="button"
                onClick={copyPinPortalUrl}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                title="Salin link khusus halaman masukkan PIN (/join)"
              >
                {copiedJoinPinUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedJoinPinUrl ? 'Link /join Disalin' : 'Salin Link /join (PIN)'}
              </button>
              <a
                href={`/join?pin=${activeState.pin}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Tab Player
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <AudioToggleButton variant="dark" />
            <button
              type="button"
              onClick={() => onOpenPresentation(activeState.pin)}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Monitor className="w-4 h-4" />
              Layar Presentasi
            </button>
            <button
              type="button"
              onClick={() => setActiveState(null)}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Daftar Sesi
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Primary Game Flow Controls */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {activeState.status === 'waiting' && (
              <button
                type="button"
                onClick={() => sendCommand('start')}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Mulai Game
              </button>
            )}
            {(activeState.status === 'question' || activeState.status === 'paused') && (
              <button
                type="button"
                onClick={() => sendCommand('reveal')}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Buka Jawaban (Reveal)
              </button>
            )}
            {activeState.status === 'question' && (
              <button
                type="button"
                onClick={() => sendCommand('pause')}
                className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
                Jeda
              </button>
            )}
            {activeState.status === 'paused' && (
              <button
                type="button"
                onClick={() => sendCommand('resume')}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Lanjutkan
              </button>
            )}
            {activeState.status === 'reveal' && (
              <button
                type="button"
                onClick={() => sendCommand('leaderboard')}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                Tampilkan Leaderboard
              </button>
            )}
            {(activeState.status === 'reveal' || activeState.status === 'leaderboard') && (
              <button
                type="button"
                onClick={() => sendCommand('next')}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
                {activeState.currentQuestionIndex + 1 >= activeState.totalQuestions
                  ? 'Finalisasi Podium'
                  : 'Soal Berikutnya'}
              </button>
            )}
            {activeState.status !== 'finished' && activeState.status !== 'waiting' && (
              <button
                type="button"
                onClick={() => sendCommand('finish')}
                className="px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Akhiri Sesi
              </button>
            )}
            {(activeState.status !== 'waiting' || activeState.participantCount > 0) && (
              <button
                type="button"
                onClick={() => resetOrReplaySession(activeState.sessionId, false)}
                className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                title="Replay sesi dari awal: reset skor, jawaban, dan kosongkan semua peserta (PIN & QR tetap sama)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay (Reset Skor &amp; Player)
              </button>
            )}
          </div>

          {/* Finalist / Leaderboard Controls */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-slate-700 font-medium">
              <span>Juara Podium:</span>
              <select
                value={activeState.podiumWinnerCount ?? 3}
                onChange={(e) => updateDisplayConfig({ podiumWinnerCount: Number(e.target.value) })}
                className="px-2.5 py-1.5 bg-amber-50 border border-amber-300 text-amber-950 font-semibold rounded-md font-mono"
              >
                <option value={1}>1 Juara</option>
                <option value={2}>2 Juara</option>
                <option value={3}>3 Juara (Default)</option>
                <option value={4}>4 Juara</option>
                <option value={5}>5 Juara</option>
                <option value={6}>6 Juara</option>
                <option value={8}>8 Juara</option>
                <option value={10}>10 Juara</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-slate-700 font-medium">
              <span>Top N Display:</span>
              <select
                value={activeState.leaderboardTopN}
                onChange={(e) => updateDisplayConfig({ leaderboardTopN: Number(e.target.value) })}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-md font-mono"
              >
                <option value={3}>Top 3</option>
                <option value={5}>Top 5</option>
                <option value={10}>Top 10</option>
                <option value={20}>Top 20</option>
                <option value={500}>All</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() =>
                updateDisplayConfig({
                  showLeaderboardOnDisplay: !activeState.showLeaderboardOnDisplay,
                })
              }
              className="px-3 py-1.5 border border-slate-300 rounded-md inline-flex items-center gap-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {activeState.showLeaderboardOnDisplay ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  Leaderboard Terlihat
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                  Leaderboard Disembunyikan
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main 3-Column Telemetry & Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Active Question / QR Stage */}
          <div className="lg:col-span-7 space-y-6">
            {activeState.status === 'countdown' ? (
              <FestiveCountdown
                countdownEndsAt={activeState.countdownEndsAt}
                countdownDurationMs={activeState.countdownDurationMs}
                serverNow={activeState.serverNow}
                questionNumber={activeState.currentQuestionIndex + 1}
                totalQuestions={activeState.totalQuestions}
                isOpening={activeState.currentQuestionIndex === 0}
                compact
                playAudio
              />
            ) : activeState.status === 'finished' ? (
              <div className="bg-slate-950 rounded-2xl p-5 border border-slate-800">
                <FinalistPodium
                  leaderboard={activeState.leaderboard}
                  quizTitle={activeState.quizTitle}
                  winnerCount={activeState.podiumWinnerCount ?? 3}
                  compact
                />
              </div>
            ) : activeState.status === 'waiting' && qrData ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row items-center gap-6">
                <div
                  className="p-3 bg-white border border-slate-200 rounded-xl shrink-0"
                  dangerouslySetInnerHTML={{ __html: qrData.svg }}
                />
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
                    <QrCode className="w-4 h-4" />
                    <span>Waiting Room Terbuka</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-950">
                    Peserta dapat memindai QR atau memasukkan PIN {activeState.pin}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Batas kapasitas paket saat ini: {entitlements.maxParticipantsPerGame} peserta.
                    Klik &quot;Mulai Game&quot; setelah peserta bergabung.
                  </p>
                </div>
              </div>
            ) : activeState.question ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-slate-500 tabular-nums">
                    SOAL {activeState.currentQuestionIndex + 1} / {activeState.totalQuestions}
                  </span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-slate-600">
                      Dijawab: {activeState.answeredCount} / {activeState.participantCount}
                    </span>
                    <span
                      className={`font-bold px-2.5 py-1 rounded ${
                        remainingSec <= 5 && activeState.status === 'question'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-slate-100 text-slate-900'
                      }`}
                    >
                      {remainingSec}s
                    </span>
                  </div>
                </div>

                <QuestionWithMedia
                  text={activeState.question.text}
                  mediaUrl={activeState.question.mediaUrl}
                  mediaDisplay={activeState.question.mediaDisplay}
                  surface="host"
                  isRevealed={activeState.status === 'reveal'}
                />

                {/* Highlighted Correct Answer Banner for Host */}
                {(() => {
                  const correctIdx = activeState.question.options.findIndex(
                    (o) => o.id === activeState.correctOptionId
                  );
                  const correctOpt =
                    correctIdx >= 0 ? activeState.question.options[correctIdx] : null;
                  if (!correctOpt) return null;
                  const letter = OPTION_VISUALS[correctIdx % OPTION_VISUALS.length].letter;
                  return (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-400 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                            Kunci Jawaban Benar (Khusus Host)
                          </p>
                          <p className="text-sm font-bold text-emerald-950 truncate">
                            {letter}. {correctOpt.text}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold shrink-0">
                        BENAR
                      </span>
                    </div>
                  );
                })()}

                <div className="space-y-2.5">
                  {activeState.question.options.map((opt, idx) => {
                    const isCorrect = activeState.correctOptionId === opt.id;
                    const count = activeState.answerDistribution?.[opt.id] ?? 0;
                    const pct =
                      activeState.answeredCount > 0
                        ? Math.round((count / activeState.answeredCount) * 100)
                        : 0;
                    return (
                      <div
                        key={opt.id}
                        className={`p-3 rounded-lg border ${
                          isCorrect
                            ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-300'
                            : 'border-slate-200 bg-slate-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-medium text-slate-900 flex items-center gap-2">
                            <span className="font-mono font-bold">
                              {OPTION_VISUALS[idx % OPTION_VISUALS.length].letter}.
                            </span>
                            <span>{opt.text}</span>
                            {isCorrect && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                                <Check className="w-3 h-3" />
                                Jawaban Benar
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                            {count} ({pct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Live Leaderboard */}
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-lg font-bold text-slate-950 mb-4">
                Klasemen Langsung ({activeState.leaderboard.length})
              </h3>
              {activeState.teamLeaderboard.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                  {activeState.teamLeaderboard.map((team) => (
                    <div key={team.teamId} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                      <p className="text-xs font-semibold text-slate-900 truncate">{team.name}</p>
                      <p className="font-mono text-lg font-bold text-slate-950 tabular-nums mt-1">
                        {team.displayScore.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {team.memberCount} anggota · {activeState.teamAggregation}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {activeState.leaderboard.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">Belum ada peserta bergabung.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Nickname</th>
                        <th className="py-2 pr-3 text-right">Benar</th>
                        <th className="py-2 text-right">Skor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeState.leaderboard.map((entry) => (
                        <tr key={entry.participantId}>
                          <td className="py-2.5 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                            {entry.rank}
                          </td>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2.5">
                              <CuteAvatar
                                avatarId={entry.avatarId || getDeterministicAvatarId(entry.nickname)}
                                size={28}
                                showCrown={entry.rank === 1}
                              />
                              <span>{entry.nickname}</span>
                              {entry.teamName && (
                                <span className="text-xs text-slate-500">· {entry.teamName}</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">
                            {entry.correctCount}
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold text-slate-950 tabular-nums">
                            {entry.score.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Participants & Audit Events */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  Peserta ({activeState.connectedCount} aktif / {activeState.participantCount} total)
                </h3>
              </div>

              {/* Search Participant by Name to Kick */}
              <div className="relative mb-3">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Cari nama peserta untuk kick..."
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none rounded-lg text-xs text-slate-900"
                />
              </div>

              {(() => {
                const allParticipants = activeState.participants || [];
                const query = playerSearch.trim().toLowerCase();
                const filtered = query
                  ? allParticipants.filter((p) => p.nickname.toLowerCase().includes(query))
                  : allParticipants;

                return (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {allParticipants.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">Menunggu peserta masuk...</p>
                    ) : filtered.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">
                        Tidak ada peserta dengan nama &quot;{playerSearch}&quot;.
                      </p>
                    ) : (
                      filtered.map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CuteAvatar
                              avatarId={p.avatarId || getDeterministicAvatarId(p.nickname)}
                              size={28}
                            />
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 truncate block">
                                {p.nickname}
                              </span>
                              <span
                                className={
                                  p.connected
                                    ? 'text-[11px] text-emerald-700 font-medium'
                                    : 'text-[11px] text-amber-700 font-medium'
                                }
                              >
                                {p.connected ? 'Terhubung' : 'Terputus'}
                                {p.reconnectCount > 0 ? ` · reconnect ${p.reconnectCount}x` : ''}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={kickingId === p.id}
                            onClick={() => handleKickParticipant(p.id)}
                            title={`Kick ${p.nickname} dari sesi`}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 disabled:opacity-50 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            {kickingId === p.id ? '...' : 'Kick'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-base font-bold text-slate-950 mb-3">
                Log State & Event Server
              </h3>
              <div className="max-h-56 overflow-y-auto space-y-2 text-xs">
                {(activeState.events || []).map((ev) => (
                  <div key={ev.id} className="pb-2 border-b border-slate-100 flex justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-800">{ev.type}</span>
                      <p className="text-slate-600">{ev.actor} — {ev.detail}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-950">Live Games & Setup</h1>
        <p className="text-sm text-slate-600 mt-1">
          Buat room kompetisi baru (Individual, Team Battle, atau Turnamen) atau kelola sesi aktif.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* New Game Setup */}
        <form
          onSubmit={handleCreateSession}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-slate-950">Luncurkan Sesi Baru</h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Kuis</label>
            <select
              value={quizId}
              onChange={(e) => setQuizId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
            >
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.questions.length} soal)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mode Permainan</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as GameMode)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
              >
                <option value="individual">Individual</option>
                <option value="team">Team Battle</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gaya Opsi</label>
              <select
                value={answerStyle}
                onChange={(e) => setAnswerStyle(e.target.value as AnswerStyle)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
              >
                <option value="abcd">Label A / B / C / D</option>
                <option value="color_shape">Warna & Bentuk</option>
              </select>
            </div>
          </div>

          {mode === 'team' && (
            <div className="space-y-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Metode Agregasi Skor Tim
                </label>
                <select
                  value={teamAggregation}
                  onChange={(e) => setTeamAggregation(e.target.value as TeamAggregation)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                >
                  <option value="average">Rata-rata Anggota (Adil untuk ukuran tim berbeda)</option>
                  <option value="total">Total Skor Tim</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Tim (pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={teamNamesText}
                  onChange={(e) => setTeamNamesText(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
              <Bookmark className="w-3.5 h-3.5 text-amber-600" />
              Booking PIN Khusus (Opsional)
            </label>
            <input
              type="text"
              maxLength={8}
              value={bookedPin}
              onChange={(e) => setBookedPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="Kosongkan = acak, atau isi misal: 888999 / QUIZ01"
              className="w-full px-3 py-2 bg-white border border-amber-300 focus:border-amber-500 focus:outline-none rounded-lg text-sm font-mono tracking-widest uppercase"
            />
            <p className="text-[11px] text-amber-800">
              PIN yang dibooking bisa dicetak QR-nya lebih dulu, lalu di-<strong>Replay</strong> atau <strong>Reset</strong> berkali-kali.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jumlah Juara Podium (Default 3)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={podiumWinnerCount}
                onChange={(e) => setPodiumWinnerCount(Math.max(1, Math.min(20, Number(e.target.value) || 3)))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Leaderboard Display (Top N)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={leaderboardTopN}
                onChange={(e) => setLeaderboardTopN(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={creating || quizzes.length === 0}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {creating ? 'Membuat Room...' : 'Buat PIN & Buka Console'}
          </button>
        </form>

        {/* Session List */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-950 mb-4">
            Riwayat & Sesi Aktif
          </h2>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">Belum ada sesi permainan.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {sessions.map((s) => (
                <div key={s.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-bold text-slate-900">PIN {s.pin}</span>
                      {s.isBookedPin && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold inline-flex items-center gap-1">
                          <Bookmark className="w-2.5 h-2.5" />
                          Booked
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{s.mode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{s.participantCount} peserta</span>
                    </div>
                    <p className="font-semibold text-sm text-slate-900 mt-0.5">{s.quizTitle}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {s.status !== 'waiting' && (
                      <button
                        type="button"
                        onClick={() => resetOrReplaySession(s.id, false)}
                        className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        title="Reset sesi ke Waiting Room dengan PIN yang sama"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset & Pakai Lagi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openExistingSession(s.id)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Buka Console
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPresentation(s.pin)}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Presentasi
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
