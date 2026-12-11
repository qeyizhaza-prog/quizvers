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
import type { AnswerStyle, GameMode, GameSession } from '../types/quizverse';
import { apiFetch, buildWsUrl, OPTION_VISUALS } from '../lib/api';

interface PlayerStatePayload {
  sessionId: string;
  pin: string;
  quizTitle: string;
  mode: GameMode;
  answerStyle: AnswerStyle;
  status: GameSession['status'];
  stateVersion: number;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionStartedAt?: number;
  questionDeadlineAt?: number;
  pausedRemainingMs?: number;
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
    options: Array<{ id: string; text: string }>;
  } | null;
  correctOptionId?: string;
  explanation?: string;
  leaderboard: Array<{
    rank: number;
    participantId: string;
    nickname: string;
    score: number;
    correctCount: number;
  }>;
  me?: {
    id: string;
    nickname: string;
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

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const ws = new WebSocket(buildWsUrl({ pin, channel: 'player', token: sessionToken }));
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
        setReconnecting(false);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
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
        setWsConnected(false);
        setReconnecting(true);
        reconnectTimerRef.current = window.setTimeout(() => {
          connect();
        }, 1500);
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [pin, sessionToken]);

  // Countdown tick based on server deadline (no extra time on reconnect)
  useEffect(() => {
    const tick = () => {
      if (state.status === 'paused' && typeof state.pausedRemainingMs === 'number') {
        setRemainingMs(state.pausedRemainingMs);
        return;
      }
      if (state.status === 'question' && state.questionDeadlineAt) {
        setRemainingMs(Math.max(0, state.questionDeadlineAt - Date.now()));
      } else {
        setRemainingMs(0);
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [state.status, state.questionDeadlineAt, state.pausedRemainingMs]);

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
    setSubmittingId(optionId);
    setSubmitError(null);
    try {
      const res = await apiFetch<{
        answer: { optionId: string; submitted: boolean; responseMs: number };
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
        myAnswer: res.answer,
      }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
    } finally {
      setSubmittingId(null);
    }
  };

  const myTeam = state.me?.teamId
    ? state.teams.find((t) => t.id === state.me?.teamId)
    : undefined;
  const totalMs = (state.question?.durationSec || 20) * 1000;
  const progressPct = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Compact Player Status Header */}
      <header className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono font-bold text-slate-200">PIN {state.pin}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{state.quizTitle}</span>
          </div>
          <p className="text-sm font-bold text-white truncate mt-0.5">
            {state.me?.nickname || 'Peserta'}
            {myTeam && <span className="text-slate-400 font-normal ml-2">· {myTeam.name}</span>}
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-[11px] text-slate-400">Skor Anda</p>
            <p className="font-mono text-base font-bold text-blue-400 tabular-nums">
              {(state.me?.score ?? 0).toLocaleString()}
            </p>
          </div>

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
            onClick={() => {
              sessionStorage.removeItem('quizverse_guest_session');
              onExit();
            }}
            aria-label="Keluar dari game"
            className="p-2 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Arena Viewport */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-5 py-8 flex flex-col justify-center">
        {state.status === 'waiting' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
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
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-blue-400">Bersiap</p>
            <h1 className="font-display text-4xl font-bold">
              Pertanyaan {state.currentQuestionIndex + 1} dari {state.totalQuestions}
            </h1>
            <p className="text-sm text-slate-400">
              Ketepatan dan kecepatan menentukan bonus poin Anda.
            </p>
          </div>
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

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8">
              <h2 className="font-display text-xl sm:text-2xl font-bold leading-snug">
                {state.question.text}
              </h2>
            </div>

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
                      className={`p-5 rounded-xl text-left border transition-transform active:scale-[0.99] cursor-pointer disabled:opacity-50 flex items-center gap-4 ${
                        state.answerStyle === 'color_shape'
                          ? `${visual.bgClass} border-transparent text-white`
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white'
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

        {state.status === 'reveal' && state.question && (
          <div className="space-y-5">
            <div
              className={`p-7 rounded-2xl border text-center space-y-2 ${
                state.myAnswer?.isCorrect
                  ? 'bg-emerald-950/60 border-emerald-700'
                  : 'bg-rose-950/50 border-rose-800'
              }`}
            >
              {state.myAnswer?.isCorrect ? (
                <>
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-white">Jawaban Benar!</h2>
                  <p className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                    +{(state.myAnswer.pointsAwarded ?? 0).toLocaleString()} poin
                  </p>
                </>
              ) : (
                <>
                  <XCircle className="w-10 h-10 text-rose-400 mx-auto" />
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
        )}

        {(state.status === 'leaderboard' || state.status === 'finished') && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-7 space-y-6">
            <div className="text-center space-y-2">
              <Trophy className="w-9 h-9 text-amber-400 mx-auto" />
              <h2 className="font-display text-2xl font-bold">
                {state.status === 'finished' ? 'Hasil Akhir Kompetisi' : 'Klasemen Sementara'}
              </h2>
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
                    <span className="font-semibold">{entry.nickname}</span>
                  </div>
                  <span className="font-mono font-bold tabular-nums">
                    {entry.score.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            {state.status === 'finished' && (
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem('quizverse_guest_session');
                  onExit();
                }}
                className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Selesai & Kembali ke Beranda
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
