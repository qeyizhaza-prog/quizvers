import React, { useEffect, useState } from 'react';
import { ArrowLeft, Award, CheckCircle2, Maximize2, Trophy, Users } from 'lucide-react';
import type { AnswerStyle, GameMode, GameSession } from '../types/quizverse';
import { apiFetch, buildWsUrl, OPTION_VISUALS } from '../lib/api';

interface DisplayState {
  pin: string;
  quizTitle: string;
  mode: GameMode;
  teamAggregation: string;
  answerStyle: AnswerStyle;
  status: GameSession['status'];
  stateVersion: number;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionDeadlineAt?: number;
  pausedRemainingMs?: number;
  leaderboardTopN: number;
  showLeaderboardOnDisplay: boolean;
  participantCount: number;
  answeredCount: number;
  question: {
    id: string;
    text: string;
    durationSec: number;
    category: string;
    options: Array<{ id: string; text: string }>;
  } | null;
  correctOptionId?: string;
  explanation?: string;
  answerDistribution?: Record<string, number>;
  leaderboard: Array<{
    rank: number;
    participantId: string;
    nickname: string;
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

  useEffect(() => {
    apiFetch<{ state: DisplayState }>(`/api/display/${pin}`)
      .then((res) => setState(res.state))
      .catch((err) => setError(err instanceof Error ? err.message : 'Sesi tidak ditemukan.'));

    apiFetch<{ joinUrl: string; svg: string }>(`/api/games/qr/${pin}`)
      .then(setQrData)
      .catch(() => {});

    const ws = new WebSocket(buildWsUrl({ pin, channel: 'display' }));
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
    return () => ws.close();
  }, [pin]);

  useEffect(() => {
    if (!state) return;
    const tick = () => {
      if (state.status === 'paused' && typeof state.pausedRemainingMs === 'number') {
        setRemainingSec(Math.ceil(state.pausedRemainingMs / 1000));
        return;
      }
      if (state.status === 'question' && state.questionDeadlineAt) {
        setRemainingSec(Math.max(0, Math.ceil((state.questionDeadlineAt - Date.now()) / 1000)));
      } else {
        setRemainingSec(0);
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [state?.status, state?.questionDeadlineAt, state?.pausedRemainingMs]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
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

  const top3 = state.leaderboard.slice(0, 3);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Minimal Stage Top Bar */}
      <header className="border-b border-slate-800 px-8 py-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="p-2 text-slate-400 hover:text-white rounded-lg cursor-pointer"
            title="Keluar dari layar presentasi"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-display text-lg font-bold tracking-tight">QUIZVERSE</span>
          <span className="text-slate-600" aria-hidden="true">|</span>
          <span className="text-sm text-slate-300 truncate">{state.quizTitle}</span>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div className="font-mono text-base font-bold text-blue-400 tracking-wider tabular-nums">
            PIN {state.pin}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono tabular-nums">
            <Users className="w-4 h-4 text-slate-400" />
            {state.participantCount}
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-300 cursor-pointer"
            title="Layar Penuh"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-8 py-10 flex flex-col justify-center">
        {state.status === 'waiting' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 bg-white text-slate-950 rounded-2xl p-8 flex flex-col items-center text-center space-y-4">
              {qrData && (
                <div dangerouslySetInnerHTML={{ __html: qrData.svg }} />
              )}
              <div>
                <p className="text-xs font-semibold text-slate-500">GABUNG DENGAN PIN</p>
                <p className="font-mono text-5xl font-bold tracking-widest text-slate-950 tabular-nums mt-1">
                  {state.pin}
                </p>
              </div>
            </div>
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-display text-4xl font-bold">
                Menunggu Peserta Bergabung
              </h1>
              <p className="text-slate-400 text-base">
                Layar presentasi dikendalikan oleh Host. Pemain yang bergabung akan muncul secara real-time di sini.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                {state.leaderboard.slice(0, 18).map((p) => (
                  <div
                    key={p.participantId}
                    className="px-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-sm font-semibold truncate"
                  >
                    {p.nickname}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {state.status === 'countdown' && (
          <div className="text-center space-y-4 py-20">
            <p className="text-blue-400 font-semibold text-base">Bersiap</p>
            <h1 className="font-display text-6xl font-bold">
              Pertanyaan {state.currentQuestionIndex + 1}
            </h1>
          </div>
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

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10">
                <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
                  {state.question.text}
                </h1>
              </div>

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
                      className={`p-6 rounded-xl border transition-opacity ${
                        isCorrect
                          ? 'bg-emerald-950/70 border-emerald-500'
                          : isDimmed
                            ? 'bg-slate-900/40 border-slate-800 opacity-50'
                            : 'bg-slate-900 border-slate-800'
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
              <div className="bg-slate-900 border border-slate-800 rounded-2xl divide-y divide-slate-800">
                {state.leaderboard.map((entry) => (
                  <div key={entry.participantId} className="px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-xl font-bold text-slate-400 w-10 tabular-nums">
                        #{entry.rank}
                      </span>
                      <span className="text-lg font-semibold">{entry.nickname}</span>
                      {entry.teamName && (
                        <span className="text-xs text-slate-400">· {entry.teamName}</span>
                      )}
                    </div>
                    <span className="font-mono text-xl font-bold text-blue-400 tabular-nums">
                      {entry.score.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {state.status === 'finished' && (
          <div className="space-y-10 text-center">
            <div className="space-y-2">
              <Award className="w-12 h-12 text-amber-400 mx-auto" />
              <h1 className="font-display text-4xl font-bold">Podium Pemenang</h1>
              <p className="text-slate-400">{state.quizTitle}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end max-w-4xl mx-auto">
              {[1, 0, 2].map((slotIdx) => {
                const winner = top3[slotIdx];
                if (!winner) return <div key={slotIdx} />;
                const heightClass = slotIdx === 0 ? 'py-12 border-amber-500/80' : slotIdx === 1 ? 'py-8 border-slate-600' : 'py-6 border-amber-800';
                return (
                  <div
                    key={winner.participantId}
                    className={`bg-slate-900 border rounded-2xl px-6 ${heightClass} space-y-2`}
                  >
                    <p className="font-mono text-sm font-bold text-amber-400">
                      JUARA #{winner.rank}
                    </p>
                    <h2 className="font-display text-2xl font-bold truncate">{winner.nickname}</h2>
                    <p className="font-mono text-2xl font-bold text-blue-400 tabular-nums">
                      {winner.score.toLocaleString()}
                    </p>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {winner.correctCount} jawaban benar
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
