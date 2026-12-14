import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Maximize2,
  Sparkles,
  Trophy,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AnswerStyle, GameMode, GameSession, QuestionMediaDisplay } from '../types/quizverse';
import { apiFetch, buildWsUrl, OPTION_VISUALS } from '../lib/api';
import { CuteAvatar, getDeterministicAvatarId } from './CuteAvatars';
import { AudioToggleButton, FestiveCountdown, FinalistPodium } from './GameEffects';
import { QuestionWithMedia } from './QuestionMedia';
import { soundEngine } from '../lib/soundEngine';
import { subscribePinRealtime } from '../lib/realtimeSync';

interface DisplayState {
  pin: string;
  quizTitle: string;
  mode: GameMode;
  teamAggregation: string;
  answerStyle: AnswerStyle;
  status: GameSession['status'];
  stateVersion: number;
  serverNow?: number;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionDeadlineAt?: number;
  countdownEndsAt?: number;
  countdownDurationMs?: number;
  pausedRemainingMs?: number;
  leaderboardTopN: number;
  podiumWinnerCount?: number;
  showLeaderboardOnDisplay: boolean;
  participantCount: number;
  answeredCount: number;
  participants?: Array<{
    id: string;
    nickname: string;
    avatarId?: string;
    teamId?: string;
    connected: boolean;
  }>;
  question: {
    id: string;
    text: string;
    durationSec: number;
    category: string;
    mediaUrl?: string;
    mediaDisplay?: QuestionMediaDisplay;
    options: Array<{ id: string; text: string }>;
  } | null;
  correctOptionId?: string;
  explanation?: string;
  answerDistribution?: Record<string, number>;
  leaderboard: Array<{
    rank: number;
    participantId: string;
    nickname: string;
    avatarId?: string;
    teamName?: string;
    score: number;
    correctCount: number;
  }>;
  teamLeaderboard: Array<{
    rank: number;
    teamId: string;
    name: string;
    color: string;
    memberCount: number;
    displayScore: number;
  }>;
}

interface PresentationDisplayProps {
  pin: string;
  onExit: () => void;
}

export const PresentationDisplay: React.FC<PresentationDisplayProps> = ({ pin, onExit }) => {
  const [state, setState] = useState<DisplayState | null>(null);
  const [qrData, setQrData] = useState<{ joinUrl: string; svg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [qrZoom, setQrZoom] = useState<'compact' | 'normal' | 'large'>('normal');
  const prevStatusRef = useRef<GameSession['status'] | null>(null);
  const prevParticipantCountRef = useRef<number>(0);
  const lastTickSecRef = useRef<number>(-1);
  const clockOffsetRef = useRef<number>(0);

  useEffect(() => {
    if (typeof state?.serverNow === 'number') {
      clockOffsetRef.current = state.serverNow - Date.now();
    }
  }, [state?.serverNow]);

  useEffect(() => {
    apiFetch<{ state: DisplayState }>(`/api/display/${pin}`)
      .then((res) => setState(res.state))
      .catch((err) => setError(err instanceof Error ? err.message : 'Sesi tidak ditemukan.'));

    apiFetch<{ joinUrl: string; svg: string }>(`/api/games/qr/${pin}`)
      .then(setQrData)
      .catch(() => {});

    let unmounted = false;
    let wsOpen = false;
    let realtimeConnected = false;

    const fetchDisplaySnapshot = () => {
      if (unmounted) return;
      apiFetch<{ state: DisplayState }>(`/api/display/${pin}`)
        .then((res) => {
          if (unmounted) return;
          setState((prev) =>
            !prev || res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch(() => {});
    };

    const ws = new WebSocket(buildWsUrl({ pin, channel: 'display' }));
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
          setState((prev) =>
            !prev || msg.payload.stateVersion >= prev.stateVersion ? msg.payload : prev
          );
        }
      } catch {
        // ignore
      }
    };

    // Instant Supabase Realtime Broadcast subscription (zero 1s polling on Vercel!)
    const unsubscribeRealtime = subscribePinRealtime(pin, {
      onStateChanged: () => {
        if (!wsOpen) fetchDisplaySnapshot();
      },
      onStatusChange: (connected) => {
        realtimeConnected = connected;
      },
    });

    // Gentle safety heartbeat ONLY if both WS and Supabase Realtime are disconnected & tab is visible
    const pollId = window.setInterval(() => {
      if (unmounted || wsOpen || realtimeConnected || document.hidden) return;
      fetchDisplaySnapshot();
    }, 12000);

    return () => {
      unmounted = true;
      window.clearInterval(pollId);
      unsubscribeRealtime();
      ws.close();
    };
  }, [pin]);

  useEffect(() => {
    if (!state) return;
    const tick = () => {
      if (state.status === 'paused' && typeof state.pausedRemainingMs === 'number') {
        setRemainingSec(Math.ceil(state.pausedRemainingMs / 1000));
        return;
      }
      if (state.status === 'question' && state.questionDeadlineAt) {
        const syncedNow = Date.now() + clockOffsetRef.current;
        setRemainingSec(Math.max(0, Math.ceil((state.questionDeadlineAt - syncedNow) / 1000)));
      } else {
        setRemainingSec(0);
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [state?.status, state?.questionDeadlineAt, state?.pausedRemainingMs]);

  // Trigger a single state refresh right when countdown or question timer expires (for serverless mode)
  useEffect(() => {
    if (!state) return;
    const deadline =
      state.status === 'countdown'
        ? state.countdownEndsAt
        : state.status === 'question'
          ? state.questionDeadlineAt
          : undefined;
    if (!deadline) return;
    const syncedNow = Date.now() + clockOffsetRef.current;
    const delayMs = Math.max(150, deadline - syncedNow + 250);
    const id = window.setTimeout(() => {
      apiFetch<{ state: DisplayState }>(`/api/display/${pin}`)
        .then((res) => {
          setState((prev) =>
            !prev || res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch(() => {});
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [pin, state?.status, state?.countdownEndsAt, state?.questionDeadlineAt]);

  // Full Audio Lifecycle (BGM + SFX) for Presentation Display
  useEffect(() => {
    return () => {
      soundEngine.setBgm('none');
    };
  }, []);

  useEffect(() => {
    if (!state) return;

    // Play cute join chime when a new player joins waiting room
    if (
      state.status === 'waiting' &&
      prevParticipantCountRef.current > 0 &&
      state.participantCount > prevParticipantCountRef.current
    ) {
      soundEngine.playJoin();
    }
    prevParticipantCountRef.current = state.participantCount;

    const prevStatus = prevStatusRef.current;
    if (prevStatus !== state.status) {
      prevStatusRef.current = state.status;
      if (state.status === 'waiting') {
        soundEngine.setBgm('lobby');
      } else if (state.status === 'countdown') {
        soundEngine.setBgm('none');
      } else if (state.status === 'question') {
        soundEngine.playQuestionStart();
        soundEngine.setQuestionBgm(state.currentQuestionIndex);
      } else if (state.status === 'paused') {
        soundEngine.setBgm('none');
      } else if (state.status === 'reveal') {
        soundEngine.setBgm('none');
        soundEngine.playRevealHost();
      } else if (state.status === 'leaderboard') {
        soundEngine.setBgm('none');
        soundEngine.playLeaderboard();
      } else if (state.status === 'finished') {
        soundEngine.startPodiumCelebration();
      } else {
        soundEngine.setBgm('none');
      }
    } else if (state.status === 'question') {
      // Ensure question BGM keeps looping even if question index changes
      soundEngine.setQuestionBgm(state.currentQuestionIndex);
    }
  }, [state?.status, state?.participantCount, state?.currentQuestionIndex]);

  // Urgent tick audio in last 5 seconds of a question
  useEffect(() => {
    if (state?.status !== 'question') {
      lastTickSecRef.current = -1;
      return;
    }
    if (remainingSec > 0 && remainingSec <= 5 && remainingSec !== lastTickSecRef.current) {
      lastTickSecRef.current = remainingSec;
      soundEngine.playTimerTick(remainingSec <= 3);
    }
  }, [state?.status, remainingSec]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleOpenSeparateWindow = () => {
    const url = `${window.location.origin}/?display=${encodeURIComponent(pin)}`;
    const popup = window.open(
      url,
      `quizverse_display_${pin}`,
      'width=1280,height=800,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
    );
    if (popup) popup.focus();
  };

  /** Close presentation display safely WITHOUT stopping or affecting the live game */
  const handleSafeClose = () => {
    soundEngine.setBgm('none');
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (window.opener) {
      window.close();
      return;
    }
    onExit();
  };

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 space-y-4">
        <p className="text-rose-400 text-sm">{error}</p>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 bg-slate-800 rounded-lg text-sm cursor-pointer"
        >
          Kembali
        </button>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        Memuat layar presentasi PIN {pin}...
      </div>
    );
  }

  const waitingRoster =
    state.participants && state.participants.length > 0
      ? state.participants
      : state.leaderboard.map((l) => ({
          id: l.participantId,
          nickname: l.nickname,
          avatarId: l.avatarId,
          connected: true,
        }));

  const correctOptionIndex =
    state.question && state.correctOptionId
      ? state.question.options.findIndex((o) => o.id === state.correctOptionId)
      : -1;
  const correctOption =
    correctOptionIndex >= 0 && state.question ? state.question.options[correctOptionIndex] : null;

  return (
    <div className="qv-gamer-bg min-h-screen text-white flex flex-col relative overflow-x-hidden">
      {/* Broadcast Stage Top HUD Bar */}
      <header className="relative z-20 bg-[#07091a]/85 backdrop-blur-md border-b border-cyan-500/25 px-6 sm:px-8 py-3.5 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={handleSafeClose}
            className="p-2 text-slate-400 hover:text-cyan-300 rounded-lg cursor-pointer"
            title="Kembali / Tutup Layar Presentasi (game tetap berjalan)"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-display text-lg font-extrabold tracking-tight bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 bg-clip-text text-transparent qv-neon-text">
            QUIZVERSE
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/40 text-[10px] font-mono font-bold uppercase tracking-widest text-fuchsia-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE STAGE
          </span>
          <span className="text-slate-600" aria-hidden="true">|</span>
          <span className="text-sm text-slate-200 font-medium truncate">{state.quizTitle}</span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="px-3 py-1 rounded-lg bg-cyan-500/10 border border-cyan-400/35 font-mono text-sm sm:text-base font-extrabold text-cyan-300 tracking-wider tabular-nums">
            PIN {state.pin}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono tabular-nums">
            <Users className="w-4 h-4 text-slate-400" />
            {state.participantCount}
          </div>
          <AudioToggleButton variant="dark" />
          {!window.opener && (
            <button
              type="button"
              onClick={handleOpenSeparateWindow}
              className="px-2.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Buka di Jendela Baru (untuk proyektor / monitor ke-2)"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Window Baru</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-300 cursor-pointer"
            title="Layar Penuh"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSafeClose}
            className="px-3 py-2 bg-rose-950/70 hover:bg-rose-900/80 border border-rose-700/70 rounded-lg text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Tutup Layar Presentasi tanpa menghentikan game"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Tutup Layar</span>
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-8 py-10 flex flex-col justify-center">
        {state.status === 'waiting' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Clickable Zoomable QR & PIN Card — players remain visible in ALL zoom states */}
            <div
              className={`transition-all duration-300 ${
                qrZoom === 'compact'
                  ? 'lg:col-span-3'
                  : qrZoom === 'large'
                    ? 'lg:col-span-7'
                    : 'lg:col-span-5'
              }`}
            >
              <div
                onClick={() =>
                  setQrZoom((prev) =>
                    prev === 'normal' ? 'compact' : prev === 'compact' ? 'large' : 'normal'
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setQrZoom((prev) =>
                      prev === 'normal' ? 'compact' : prev === 'compact' ? 'large' : 'normal'
                    );
                  }
                }}
                title="Klik untuk Zoom Out / Zoom In QR Code & PIN"
                className={`bg-white text-slate-950 rounded-2xl flex flex-col items-center text-center transition-all duration-300 cursor-pointer hover:ring-4 hover:ring-blue-400/50 select-none ${
                  qrZoom === 'compact'
                    ? 'p-4 space-y-2'
                    : qrZoom === 'large'
                      ? 'p-8 sm:p-10 space-y-5'
                      : 'p-7 space-y-4'
                }`}
              >
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {qrZoom === 'compact'
                      ? 'Mode Ringkas'
                      : qrZoom === 'large'
                        ? 'Mode Zoom Besar'
                        : 'Scan QR / PIN'}
                  </span>
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setQrZoom((prev) => (prev === 'large' ? 'normal' : 'compact'))
                      }
                      disabled={qrZoom === 'compact'}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 cursor-pointer"
                      title="Zoom Out (Perkecil QR)"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrZoom((prev) => (prev === 'compact' ? 'normal' : 'large'))
                      }
                      disabled={qrZoom === 'large'}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 cursor-pointer"
                      title="Zoom In (Perbesar QR)"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {qrData && (
                  <div
                    className={`transition-all duration-300 flex items-center justify-center [&>svg]:w-full [&>svg]:h-auto ${
                      qrZoom === 'compact'
                        ? 'w-32 sm:w-36'
                        : qrZoom === 'large'
                          ? 'w-72 sm:w-96'
                          : 'w-52 sm:w-60'
                    }`}
                    dangerouslySetInnerHTML={{ __html: qrData.svg }}
                  />
                )}

                <div>
                  <p className="text-[11px] font-semibold text-slate-500">GABUNG DENGAN PIN</p>
                  <p
                    className={`font-mono font-bold tracking-widest text-slate-950 tabular-nums mt-0.5 transition-all duration-300 ${
                      qrZoom === 'compact'
                        ? 'text-2xl'
                        : qrZoom === 'large'
                          ? 'text-6xl sm:text-7xl'
                          : 'text-4xl sm:text-5xl'
                    }`}
                  >
                    {state.pin}
                  </p>
                  {qrData?.joinUrl && (
                    <p className="mt-1.5 font-mono text-[11px] text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md break-all">
                      {new URL(qrData.joinUrl).origin}/join
                    </p>
                  )}
                </div>

                <p className="text-[11px] text-slate-400">
                  Klik kotak QR untuk ubah ukuran tampilan
                </p>
              </div>
            </div>

            {/* Joined Players Area — ALWAYS visible alongside QR in every zoom level */}
            <div
              className={`space-y-5 transition-all duration-300 ${
                qrZoom === 'compact'
                  ? 'lg:col-span-9'
                  : qrZoom === 'large'
                    ? 'lg:col-span-5'
                    : 'lg:col-span-7'
              }`}
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-semibold">
                  <Users className="w-3.5 h-3.5" />
                  {waitingRoster.length} Peserta Bergabung
                </div>
                <h1
                  className={`font-display font-bold transition-all ${
                    qrZoom === 'large' ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                  }`}
                >
                  Menunggu Peserta Bergabung
                </h1>
                <p className="text-slate-400 text-sm sm:text-base">
                  Layar presentasi dikendalikan oleh Host. Pemain yang bergabung akan muncul secara real-time di sini.
                </p>
              </div>

              {waitingRoster.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-800 text-center text-sm text-slate-500">
                  Belum ada peserta. Silakan scan QR Code atau masukkan PIN {state.pin}.
                </div>
              ) : (
                <div
                  className={`grid gap-3 pt-1 max-h-[60vh] overflow-y-auto pr-1 ${
                    qrZoom === 'compact'
                      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
                      : qrZoom === 'large'
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-2 sm:grid-cols-3'
                  }`}
                >
                  {waitingRoster.map((p) => (
                    <motion.div
                      key={p.id}
                      initial={{ scale: 0.6, opacity: 0, y: 12 }}
                      animate={{ scale: 1, opacity: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                      className="qv-hud-card px-3.5 py-2.5 rounded-xl flex items-center gap-3 hover:border-fuchsia-400/50 transition-colors"
                    >
                      <CuteAvatar
                        avatarId={p.avatarId || getDeterministicAvatarId(p.nickname)}
                        size={38}
                      />
                      <span className="text-sm font-semibold truncate">{p.nickname}</span>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {state.status === 'countdown' && (
          <FestiveCountdown
            countdownEndsAt={state.countdownEndsAt}
            countdownDurationMs={state.countdownDurationMs}
            serverNow={state.serverNow}
            questionNumber={state.currentQuestionIndex + 1}
            totalQuestions={state.totalQuestions}
            isOpening={state.currentQuestionIndex === 0}
            playAudio
          />
        )}

        {(state.status === 'question' || state.status === 'paused' || state.status === 'reveal') &&
          state.question && (
            <div className="space-y-8">
              <div className="flex items-center justify-between font-mono text-sm tabular-nums">
                <span className="text-slate-400">
                  SOAL {state.currentQuestionIndex + 1} / {state.totalQuestions} · {state.question.category}
                </span>
                <div className="flex items-center gap-6">
                  <span className="text-slate-300">
                    {state.answeredCount} / {state.participantCount} menjawab
                  </span>
                  {state.status !== 'reveal' && (
                    <span className="text-3xl font-bold text-blue-400">{remainingSec}s</span>
                  )}
                </div>
              </div>

              <QuestionWithMedia
                text={state.question.text}
                mediaUrl={state.question.mediaUrl}
                mediaDisplay={state.question.mediaDisplay}
                surface="display"
                isRevealed={state.status === 'reveal'}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {state.question.options.map((opt, idx) => {
                  const visual = OPTION_VISUALS[idx % OPTION_VISUALS.length];
                  const isCorrect = state.status === 'reveal' && state.correctOptionId === opt.id;
                  const isDimmed = state.status === 'reveal' && !isCorrect;
                  const count = state.answerDistribution?.[opt.id] ?? 0;
                  const pct =
                    state.answeredCount > 0
                      ? Math.round((count / state.answeredCount) * 100)
                      : 0;

                  return (
                    <div
                      key={opt.id}
                      className={`p-6 rounded-2xl border transition-all ${
                        isCorrect
                          ? 'bg-emerald-950/80 border-emerald-400 shadow-[0_0_32px_rgba(52,211,153,0.35)] scale-[1.01]'
                          : isDimmed
                            ? 'bg-slate-950/50 border-slate-800/70 opacity-45'
                            : 'qv-hud-card hover:border-cyan-400/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <span
                            className="w-10 h-10 rounded-lg flex items-center justify-center font-mono font-bold text-base shrink-0 text-white"
                            style={{ backgroundColor: visual.barHex }}
                          >
                            {visual.letter}
                          </span>
                          <span className="text-lg font-semibold">{opt.text}</span>
                        </div>
                        {isCorrect && <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />}
                      </div>

                      {state.status === 'reveal' && (
                        <div className="mt-4 space-y-1">
                          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${pct}%`, backgroundColor: visual.barHex }}
                            />
                          </div>
                          <p className="font-mono text-xs text-slate-300 tabular-nums">
                            {count} peserta ({pct}%)
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {state.status === 'reveal' && correctOption && (
                <motion.div
                  initial={{ scale: 0.92, opacity: 0, y: -10 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950/90 via-emerald-900/70 to-teal-950/90 border-2 border-emerald-400 flex flex-wrap items-center justify-between gap-4 shadow-[0_0_40px_rgba(16,185,129,0.28)]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-mono font-black text-xl shrink-0">
                      {OPTION_VISUALS[correctOptionIndex % OPTION_VISUALS.length].letter}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        Jawaban Benar
                      </p>
                      <p className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                        {correctOption.text}
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                </motion.div>
              )}

              {state.status === 'reveal' && state.explanation && (
                <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl text-sm text-slate-300">
                  <span className="font-semibold text-blue-400 mr-2">Pembahasan:</span>
                  {state.explanation}
                </div>
              )}
            </div>
          )}

        {state.status === 'leaderboard' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-3xl font-bold flex items-center gap-3">
                <Trophy className="w-8 h-8 text-amber-400" />
                Top {state.leaderboardTopN} Klasemen
              </h1>
              {!state.showLeaderboardOnDisplay && (
                <span className="text-sm text-slate-400">Disembunyikan oleh Host</span>
              )}
            </div>

            {state.showLeaderboardOnDisplay && (
              <div className="qv-hud-card-glow rounded-2xl divide-y divide-cyan-500/15 overflow-hidden">
                {state.leaderboard.map((entry, idx) => (
                  <motion.div
                    key={entry.participantId}
                    initial={{ x: -18, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{ delay: idx * 0.05 }}
                    className="px-6 py-4 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-xl font-bold text-slate-400 w-10 tabular-nums">
                        #{entry.rank}
                      </span>
                      <CuteAvatar
                        avatarId={entry.avatarId || getDeterministicAvatarId(entry.nickname)}
                        size={42}
                        showCrown={entry.rank === 1}
                      />
                      <span className="text-lg font-semibold">{entry.nickname}</span>
                      {entry.teamName && (
                        <span className="text-xs text-slate-400">· {entry.teamName}</span>
                      )}
                    </div>
                    <span className="font-mono text-xl font-bold text-blue-400 tabular-nums">
                      {entry.score.toLocaleString()}
                    </span>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}

        {state.status === 'finished' && (
          <FinalistPodium
            leaderboard={state.leaderboard}
            quizTitle={state.quizTitle}
            winnerCount={state.podiumWinnerCount ?? 3}
          />
        )}
      </main>
    </div>
  );
};
