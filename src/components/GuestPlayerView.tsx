import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  LogOut,
  PauseCircle,
  RefreshCw,
  Trophy,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { AnswerStyle, GameMode, GameSession, QuestionMediaDisplay } from '../types/quizverse';
import { apiFetch, buildWsUrl, OPTION_VISUALS } from '../lib/api';
import { CuteAvatar, getDeterministicAvatarId } from './CuteAvatars';
import { AudioToggleButton, FestiveCountdown, FinalistPodium } from './GameEffects';
import { QuestionWithMedia } from './QuestionMedia';
import { soundEngine } from '../lib/soundEngine';
import { subscribePinRealtime } from '../lib/realtimeSync';

interface PlayerStatePayload {
  sessionId: string;
  pin: string;
  quizTitle: string;
  mode: GameMode;
  answerStyle: AnswerStyle;
  status: GameSession['status'];
  stateVersion: number;
  serverNow?: number;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionStartedAt?: number;
  questionDeadlineAt?: number;
  countdownEndsAt?: number;
  countdownDurationMs?: number;
  pausedRemainingMs?: number;
  podiumWinnerCount?: number;
  participantCount: number;
  teams: GameSession['teams'];
  question: {
    id: string;
    text: string;
    type: string;
    difficulty: string;
    category: string;
    durationSec: number;
    basePoints: number;
    maxSpeedBonus: number;
    mediaUrl?: string;
    mediaDisplay?: QuestionMediaDisplay;
    options: Array<{ id: string; text: string }>;
  } | null;
  correctOptionId?: string;
  explanation?: string;
  leaderboard: Array<{
    rank: number;
    participantId: string;
    nickname: string;
    avatarId?: string;
    score: number;
    correctCount: number;
  }>;
  me?: {
    id: string;
    nickname: string;
    avatarId?: string;
    teamId?: string;
    score: number;
    correctCount: number;
    streak: number;
    reconnectCount: number;
    rank: number;
  };
  myAnswer?: {
    optionId: string;
    submitted: boolean;
    isCorrect?: boolean;
    pointsAwarded?: number;
    responseMs: number;
  };
}

interface GuestPlayerViewProps {
  pin: string;
  sessionToken: string;
  initialState: PlayerStatePayload;
  onExit: () => void;
}

export const GuestPlayerView: React.FC<GuestPlayerViewProps> = ({
  pin,
  sessionToken,
  initialState,
  onExit,
}) => {
  const [state, setState] = useState<PlayerStatePayload>(initialState);
  const [wsConnected, setWsConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [exited, setExited] = useState(false);
  const [exitMessage, setExitMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const prevStatusRef = useRef<GameSession['status']>(initialState.status);
  const lastTickSecRef = useRef<number>(-1);
  const clockOffsetRef = useRef<number>(
    typeof initialState.serverNow === 'number' ? initialState.serverNow - Date.now() : 0
  );

  useEffect(() => {
    if (typeof state.serverNow === 'number') {
      clockOffsetRef.current = state.serverNow - Date.now();
    }
  }, [state.serverNow]);

  useEffect(() => {
    let unmounted = false;
    let wsOpen = false;
    let realtimeConnected = false;
    let wsFailCount = 0;

    const fetchPlayerSnapshot = () => {
      if (unmounted) return;
      apiFetch<{ state: PlayerStatePayload }>('/api/games/player-state', {
        method: 'POST',
        body: JSON.stringify({ pin, sessionToken }),
      })
        .then((res) => {
          if (unmounted) return;
          setWsConnected(true);
          setReconnecting(false);
          setState((prev) =>
            res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch((err) => {
          if (unmounted) return;
          const msg = err instanceof Error ? err.message : '';
          if (msg.toLowerCase().includes('tidak valid') || msg.toLowerCase().includes('tidak ditemukan')) {
            soundEngine.setBgm('none');
            sessionStorage.removeItem('quizverse_guest_session');
            setExitMessage('Sesi Anda telah direset atau dikeluarkan oleh Host.');
            setExited(true);
            return;
          }
          if (!wsOpen && !realtimeConnected) setWsConnected(false);
        });
    };

    const connect = () => {
      if (unmounted || wsFailCount >= 2) return;
      const ws = new WebSocket(buildWsUrl({ pin, channel: 'player', token: sessionToken }));
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        wsOpen = true;
        wsFailCount = 0;
        setWsConnected(true);
        setReconnecting(false);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'kicked') {
            soundEngine.setBgm('none');
            sessionStorage.removeItem('quizverse_guest_session');
            setExitMessage(msg.message || 'Anda dikeluarkan dari sesi oleh Host.');
            setExited(true);
            return;
          }
          if (msg.type === 'state' && msg.payload) {
            setState((prev) =>
              msg.payload.stateVersion >= prev.stateVersion ? msg.payload : prev
            );
            setSubmitError(null);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        wsOpen = false;
        wsFailCount += 1;
        if (wsFailCount < 2 && !realtimeConnected) {
          setWsConnected(false);
          setReconnecting(true);
          reconnectTimerRef.current = window.setTimeout(() => {
            connect();
          }, 1500);
        }
      };
    };

    connect();

    // Instant Supabase Realtime Broadcast subscription (eliminates 1s polling on Vercel!)
    const unsubscribeRealtime = subscribePinRealtime(pin, {
      onStateChanged: () => {
        if (!wsOpen) fetchPlayerSnapshot();
      },
      onStatusChange: (connected) => {
        realtimeConnected = connected;
        if (connected && !unmounted) {
          setWsConnected(true);
          setReconnecting(false);
        }
      },
    });

    // Gentle safety heartbeat ONLY if both WS & Realtime are down and tab is visible
    const pollId = window.setInterval(() => {
      if (unmounted || wsOpen || realtimeConnected || document.hidden) return;
      fetchPlayerSnapshot();
    }, 12000);

    return () => {
      unmounted = true;
      window.clearInterval(pollId);
      unsubscribeRealtime();
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [pin, sessionToken]);

  // Single boundary refresh when countdown/question timer ends on serverless
  useEffect(() => {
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
      apiFetch<{ state: PlayerStatePayload }>('/api/games/player-state', {
        method: 'POST',
        body: JSON.stringify({ pin, sessionToken }),
      })
        .then((res) => {
          setState((prev) =>
            res.state.stateVersion >= prev.stateVersion ? res.state : prev
          );
        })
        .catch(() => {});
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [pin, sessionToken, state.status, state.countdownEndsAt, state.questionDeadlineAt]);

  // Countdown tick based on server deadline (no extra time on reconnect)
  useEffect(() => {
    const tick = () => {
      if (state.status === 'paused' && typeof state.pausedRemainingMs === 'number') {
        setRemainingMs(state.pausedRemainingMs);
        return;
      }
      if (state.status === 'question' && state.questionDeadlineAt) {
        const syncedNow = Date.now() + clockOffsetRef.current;
        setRemainingMs(Math.max(0, state.questionDeadlineAt - syncedNow));
      } else {
        setRemainingMs(0);
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [state.status, state.questionDeadlineAt, state.pausedRemainingMs]);

  // Full audio feedback + per-question & podium BGM for Player View
  useEffect(() => {
    return () => {
      soundEngine.setBgm('none');
    };
  }, []);

  useEffect(() => {
    if (prevStatusRef.current !== state.status) {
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
        const answeredCorrectly =
          state.myAnswer?.isCorrect ??
          Boolean(
            state.myAnswer?.optionId &&
              state.correctOptionId &&
              state.myAnswer.optionId === state.correctOptionId
          );
        if (answeredCorrectly) {
          soundEngine.playRevealCorrect();
        } else {
          soundEngine.playRevealWrong();
        }
      } else if (state.status === 'leaderboard') {
        soundEngine.setBgm('none');
        soundEngine.playLeaderboard();
      } else if (state.status === 'finished') {
        soundEngine.startPodiumCelebration();
      } else {
        soundEngine.setBgm('none');
      }
    } else if (state.status === 'question') {
      soundEngine.setQuestionBgm(state.currentQuestionIndex);
    }
  }, [
    state.status,
    state.currentQuestionIndex,
    state.myAnswer?.isCorrect,
    state.myAnswer?.optionId,
    state.correctOptionId,
  ]);

  useEffect(() => {
    if (state.status !== 'question' || state.myAnswer?.submitted) {
      lastTickSecRef.current = -1;
      return;
    }
    const sec = Math.ceil(remainingMs / 1000);
    if (sec > 0 && sec <= 5 && sec !== lastTickSecRef.current) {
      lastTickSecRef.current = sec;
      soundEngine.playTimerTick(sec <= 3);
    }
  }, [state.status, state.myAnswer?.submitted, remainingMs]);

  const handleManualReconnect = async () => {
    setReconnecting(true);
    try {
      const res = await apiFetch<{ state: PlayerStatePayload }>('/api/games/reconnect', {
        method: 'POST',
        body: JSON.stringify({ pin, sessionToken }),
      });
      setState(res.state);
      setSubmitError(null);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal reconnect.');
    } finally {
      setReconnecting(false);
    }
  };

  const handleSubmitOption = async (optionId: string) => {
    if (!state.question || state.myAnswer?.submitted || submittingId) return;
    soundEngine.playAnswerLock();
    setSubmittingId(optionId);
    setSubmitError(null);
    try {
      const res = await apiFetch<{
        answer: {
          optionId: string;
          submitted: boolean;
          responseMs: number;
          isCorrect?: boolean;
          pointsAwarded?: number;
        };
      }>('/api/games/answer', {
        method: 'POST',
        body: JSON.stringify({
          pin,
          sessionToken,
          questionId: state.question.id,
          optionId,
        }),
      });
      setState((prev) => ({
        ...prev,
        myAnswer: {
          ...prev.myAnswer,
          ...res.answer,
          isCorrect: res.answer.isCorrect ?? prev.myAnswer?.isCorrect,
          pointsAwarded: res.answer.pointsAwarded ?? prev.myAnswer?.pointsAwarded,
        },
      }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleExitAndClose = () => {
    soundEngine.setBgm('none');
    sessionStorage.removeItem('quizverse_guest_session');
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    wsRef.current?.close();
    // Clear main URL & old PIN query immediately so player can re-scan QR or enter a new PIN cleanly
    window.history.replaceState({}, '', '/join');
    setExited(true);
    // Attempt to close the browser tab/window directly
    try {
      window.open('', '_self');
      window.close();
    } catch {
      // ignore if browser blocks script-initiated close
    }
  };

  if (exited) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center">
          <LogOut className="w-7 h-7 text-slate-300" />
        </div>
        <div className="space-y-1.5 max-w-sm">
          <h1 className="font-display text-2xl font-bold">
            {exitMessage ? 'Sesi Berakhir' : 'Anda Telah Keluar'}
          </h1>
          <p className="text-sm text-slate-400">
            {exitMessage ||
              'Sesi sebelumnya sudah ditutup. Anda bisa menutup tab ini, scan QR Code baru, atau langsung masukkan PIN baru.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          Masukkan PIN Baru
        </button>
      </div>
    );
  }

  const myTeam = state.me?.teamId
    ? state.teams.find((t) => t.id === state.me?.teamId)
    : undefined;
  const totalMs = (state.question?.durationSec || 20) * 1000;
  const progressPct = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;

  return (
    <div className="qv-gamer-bg min-h-screen text-white flex flex-col">
      {/* Cyber-Arcade Player Status Header */}
      <header className="bg-[#07091a]/88 backdrop-blur-md border-b border-cyan-500/25 px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-0.5 rounded-full bg-gradient-to-tr from-cyan-400 to-fuchsia-500 shrink-0">
            <CuteAvatar
              avatarId={state.me?.avatarId || getDeterministicAvatarId(state.me?.nickname || 'player')}
              size={38}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-mono font-bold text-cyan-300">PIN {state.pin}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{state.quizTitle}</span>
            </div>
            <p className="text-sm font-bold text-white truncate mt-0.5">
              {state.me?.nickname || 'Peserta'}
              {myTeam && <span className="text-fuchsia-300 font-normal ml-2">· {myTeam.name}</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          <div className="px-3 py-1 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-right">
            <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">XP Score</p>
            <p className="font-mono text-sm sm:text-base font-extrabold text-white tabular-nums">
              {(state.me?.score ?? 0).toLocaleString()}
            </p>
          </div>

          <AudioToggleButton variant="dark" />

          <button
            type="button"
            onClick={handleManualReconnect}
            title="Sinkronkan ulang status dengan server"
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              wsConnected
                ? 'border-slate-700 bg-slate-900 text-emerald-400'
                : 'border-amber-700 bg-amber-950 text-amber-300'
            }`}
          >
            {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {reconnecting ? 'Menyambung...' : wsConnected ? 'Terhubung' : 'Reconnect'}
          </button>

          <button
            type="button"
            onClick={handleExitAndClose}
            aria-label="Keluar dari game"
            title="Keluar & tutup halaman"
            className="p-2 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Arena Viewport */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-5 py-8 flex flex-col justify-center">
        {state.status === 'waiting' && (
          <div className="qv-hud-card-glow rounded-3xl p-8 text-center space-y-4">
            <div className="flex justify-center pt-2">
              <CuteAvatar
                avatarId={state.me?.avatarId || getDeterministicAvatarId(state.me?.nickname || 'player')}
                size={96}
                mood="happy"
                bounce
              />
            </div>
            <p className="text-xs font-semibold text-blue-400 uppercase tracking-wider">
              Waiting Room
            </p>
            <h1 className="font-display text-3xl font-bold">
              Anda sudah terdaftar, {state.me?.nickname}
            </h1>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Menunggu Host memulai pertanyaan pertama. Anda dapat me-refresh halaman ini kapan saja tanpa kehilangan posisi.
            </p>
            <div className="pt-4 font-mono text-sm text-slate-300 tabular-nums">
              {state.participantCount} peserta bergabung di sesi ini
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
            compact
            playAudio
          />
        )}

        {(state.status === 'question' || state.status === 'paused') && state.question && (
          <div className="space-y-6">
            {/* Timer Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-slate-400">
                  SOAL {state.currentQuestionIndex + 1} / {state.totalQuestions} · {state.question.category}
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-white">
                  <Clock className="w-3.5 h-3.5 text-blue-400" />
                  {Math.ceil(remainingMs / 1000)} detik
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    remainingMs < 5000 ? 'bg-rose-500' : 'bg-blue-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {state.status === 'paused' && (
              <div className="p-4 rounded-xl bg-amber-950/70 border border-amber-700 flex items-center gap-3 text-sm text-amber-200">
                <PauseCircle className="w-5 h-5 shrink-0" />
                <span>Permainan sedang dijeda sementara oleh Host. Waktu Anda dibekukan.</span>
              </div>
            )}

            <QuestionWithMedia
              text={state.question.text}
              mediaUrl={state.question.mediaUrl}
              mediaDisplay={state.question.mediaDisplay}
              surface="player"
              isRevealed={false}
            />

            {submitError && (
              <div role="alert" className="p-3 rounded-lg bg-rose-950/80 border border-rose-800 text-xs text-rose-200">
                {submitError}
              </div>
            )}

            {state.myAnswer?.submitted ? (
              <div className="bg-slate-900 border border-blue-800 rounded-2xl p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-blue-400 mx-auto" />
                <h3 className="font-display text-xl font-bold">Jawaban Terkunci di Server</h3>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  Waktu respons: {(state.myAnswer.responseMs / 1000).toFixed(2)} detik · Menunggu kunci dibuka
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {state.question.options.map((opt, idx) => {
                  const visual = OPTION_VISUALS[idx % OPTION_VISUALS.length];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={state.status === 'paused' || Boolean(submittingId)}
                      onClick={() => handleSubmitOption(opt.id)}
                      className={`p-5 rounded-2xl text-left border transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 flex items-center gap-4 ${
                        state.answerStyle === 'color_shape'
                          ? `${visual.bgClass} border-white/25 text-white shadow-lg`
                          : 'qv-hud-card hover:border-cyan-400/70 hover:shadow-[0_0_24px_rgba(34,211,238,0.25)] text-white'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                          state.answerStyle === 'color_shape'
                            ? 'bg-black/25 text-white'
                            : 'bg-slate-800 text-blue-400 border border-slate-700'
                        }`}
                      >
                        {visual.letter}
                      </span>
                      <span className="text-sm sm:text-base font-semibold leading-snug">
                        {opt.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {state.status === 'reveal' && state.question && (() => {
          const isPlayerCorrect =
            state.myAnswer?.isCorrect ??
            Boolean(
              state.myAnswer?.optionId &&
                state.correctOptionId &&
                state.myAnswer.optionId === state.correctOptionId
            );
          return (
          <div className="space-y-5">
            <div
              className={`p-7 rounded-2xl border text-center space-y-2 ${
                isPlayerCorrect
                  ? 'bg-emerald-950/60 border-emerald-700'
                  : 'bg-rose-950/50 border-rose-800'
              }`}
            >
              <div className="flex justify-center pb-1">
                <CuteAvatar
                  avatarId={state.me?.avatarId || getDeterministicAvatarId(state.me?.nickname || 'player')}
                  size={84}
                  mood={isPlayerCorrect ? 'excited' : 'sad'}
                />
              </div>
              {isPlayerCorrect ? (
                <>
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-white">Jawaban Benar!</h2>
                  <p className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                    +{(state.myAnswer?.pointsAwarded ?? 0).toLocaleString()} poin
                  </p>
                </>
              ) : (
                <>
                  <XCircle className="w-8 h-8 text-rose-400 mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-white">
                    {state.myAnswer ? 'Belum Tepat' : 'Waktu Habis'}
                  </h2>
                  <p className="font-mono text-sm text-rose-200 tabular-nums">+0 poin</p>
                </>
              )}
              <p className="text-xs text-slate-300 pt-1">
                Peringkat sementara: <span className="font-mono font-bold">#{state.me?.rank ?? '-'}</span> ·
                Streak: <span className="font-mono font-bold">{state.me?.streak ?? 0}</span>
              </p>
            </div>

            {state.explanation && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-semibold text-blue-400">Penjelasan Jawaban</p>
                <p className="text-sm text-slate-200 leading-relaxed">{state.explanation}</p>
              </div>
            )}
          </div>
          );
        })()}

        {state.status === 'finished' && (
          <div className="space-y-6">
            <FinalistPodium
              leaderboard={state.leaderboard}
              quizTitle={state.quizTitle}
              myParticipantId={state.me?.id}
              winnerCount={state.podiumWinnerCount ?? 3}
              compact
            />
            <button
              type="button"
              onClick={handleExitAndClose}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors"
            >
              Selesai & Tutup Halaman
            </button>
          </div>
        )}

        {state.status === 'leaderboard' && (
          <div className="qv-hud-card-glow rounded-3xl p-7 space-y-6">
            <div className="text-center space-y-2">
              <Trophy className="w-9 h-9 text-amber-400 mx-auto" />
              <h2 className="font-display text-2xl font-bold">Klasemen Sementara</h2>
              <p className="text-sm text-slate-300">
                Posisi Anda: <span className="font-mono font-bold text-blue-400">#{state.me?.rank ?? '-'}</span> dengan{' '}
                <span className="font-mono font-bold text-white tabular-nums">
                  {(state.me?.score ?? 0).toLocaleString()}
                </span>{' '}
                poin
              </p>
            </div>

            <div className="divide-y divide-slate-800">
              {state.leaderboard.slice(0, 10).map((entry) => (
                <div
                  key={entry.participantId}
                  className={`py-3 px-3 rounded-lg flex items-center justify-between text-sm ${
                    entry.participantId === state.me?.id ? 'bg-blue-950/60' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400 w-6 tabular-nums">
                      #{entry.rank}
                    </span>
                    <CuteAvatar
                      avatarId={entry.avatarId || getDeterministicAvatarId(entry.nickname)}
                      size={32}
                      showCrown={entry.rank === 1}
                    />
                    <span className="font-semibold">{entry.nickname}</span>
                  </div>
                  <span className="font-mono font-bold tabular-nums">
                    {entry.score.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
