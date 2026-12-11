import React, { useState } from 'react';
import { Award, CheckCircle2, Play, Plus, Trophy, Users } from 'lucide-react';
import type { Quiz, Tournament, TournamentFormat } from '../types/quizverse';
import { apiFetch } from '../lib/api';

interface TournamentManagerProps {
  tournaments: Tournament[];
  quizzes: Quiz[];
  onRefresh: () => void;
  onLaunchRoundSession: (params: {
    quizId: string;
    tournamentId: string;
    tournamentRoundId: string;
  }) => void;
}

export const TournamentManager: React.FC<TournamentManagerProps> = ({
  tournaments,
  quizzes,
  onRefresh,
  onLaunchRoundSession,
}) => {
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('qualification');
  const [scorePolicy, setScorePolicy] = useState<'reset' | 'cumulative'>('cumulative');
  const [tieBreakerRule, setTieBreakerRule] = useState<'score_correct_time' | 'shared_rank'>(
    'score_correct_time'
  );
  const [rosterText, setRosterText] = useState('Nadia, Raka, Siti, Dimas, Budi, Clara');
  const [rounds, setRounds] = useState<
    Array<{ name: string; quizId: string; advanceCount: number; groupSize: number }>
  >([
    { name: 'Babak Kualifikasi', quizId: quizzes[0]?.id || '', advanceCount: 4, groupSize: 4 },
    { name: 'Final Podium', quizId: quizzes[1]?.id || quizzes[0]?.id || '', advanceCount: 3, groupSize: 4 },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/tournaments', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          format,
          scorePolicy,
          tieBreakerRule,
          rosterNicknames: rosterText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          rounds,
        }),
      });
      setCreating(false);
      setTitle('');
      setDescription('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat turnamen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvanceRound = async (tournamentId: string, roundId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/tournaments/${tournamentId}/rounds/${roundId}/advance`, {
        method: 'POST',
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses advancement.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Tournament Engine</h1>
          <p className="text-sm text-slate-600 mt-1">
            Atur kompetisi Qualification Top N dan Knockout Bracket (termasuk slot BYE & tie-breaker).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Tutup Builder' : 'Buat Turnamen Baru'}
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {creating && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-950">Konfigurasi Turnamen</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Turnamen</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Misal: Kejuaraan Engineering Q4"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="qualification">Qualification (Top N)</option>
                <option value="knockout">Knockout Bracket</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kebijakan Skor</label>
              <select
                value={scorePolicy}
                onChange={(e) => setScorePolicy(e.target.value as 'reset' | 'cumulative')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="cumulative">Akumulasi Antar Ronde</option>
                <option value="reset">Reset Setiap Ronde</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Aturan Tie-Breaker</label>
              <select
                value={tieBreakerRule}
                onChange={(e) =>
                  setTieBreakerRule(e.target.value as 'score_correct_time' | 'shared_rank')
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="score_correct_time">Skor → Benar → Waktu Tercepat</option>
                <option value="shared_rank">Shared Rank jika seri</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Roster Awal Peserta (pisahkan dengan koma)
            </label>
            <input
              type="text"
              value={rosterText}
              onChange={(e) => setRosterText(e.target.value)}
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Daftar Ronde</span>
              <button
                type="button"
                onClick={() =>
                  setRounds((prev) => [
                    ...prev,
                    {
                      name: `Ronde ${prev.length + 1}`,
                      quizId: quizzes[0]?.id || '',
                      advanceCount: 2,
                      groupSize: 4,
                    },
                  ])
                }
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                + Tambah Ronde
              </button>
            </div>
            {rounds.map((r, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <input
                  type="text"
                  value={r.name}
                  onChange={(e) =>
                    setRounds((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                    )
                  }
                  placeholder="Nama Ronde"
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded text-xs"
                />
                <select
                  value={r.quizId}
                  onChange={(e) =>
                    setRounds((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, quizId: e.target.value } : item))
                    )
                  }
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded text-xs"
                >
                  {quizzes.map((qz) => (
                    <option key={qz.id} value={qz.id}>
                      {qz.title}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Lolos:</span>
                  <input
                    type="number"
                    min={1}
                    value={r.advanceCount}
                    onChange={(e) =>
                      setRounds((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, advanceCount: Number(e.target.value) } : item
                        )
                      )
                    }
                    className="w-16 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Grup:</span>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={r.groupSize}
                    onChange={(e) =>
                      setRounds((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, groupSize: Number(e.target.value) } : item
                        )
                      )
                    }
                    className="w-16 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Turnamen'}
          </button>
        </form>
      )}

      {/* Tournament Cards */}
      <div className="space-y-6">
        {tournaments.map((t) => (
          <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-blue-700 capitalize">{t.format}</span>
                  <span aria-hidden="true">·</span>
                  <span>Skor: {t.scorePolicy}</span>
                  <span aria-hidden="true">·</span>
                  <span>Status: {t.status}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{t.roster.length} peserta</span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-950 mt-1">{t.title}</h2>
                {t.description && <p className="text-xs text-slate-600 mt-0.5">{t.description}</p>}
              </div>
              <Trophy className="w-6 h-6 text-amber-500 shrink-0" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {t.rounds.map((rnd) => (
                <div key={rnd.id} className="border border-slate-200 rounded-xl p-5 bg-slate-50/60 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] font-bold text-slate-500">
                        RONDE {rnd.roundNumber} · {rnd.status.toUpperCase()}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-950">{rnd.name}</h3>
                      <p className="text-xs text-slate-600">
                        Target lolos: Top {rnd.advanceCount}
                        {t.format === 'knockout' ? ` per bracket (${rnd.groupSize} peserta/grup)` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!rnd.gameSessionId && rnd.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchRoundSession({
                              quizId: rnd.quizId,
                              tournamentId: t.id,
                              tournamentRoundId: rnd.id,
                            })
                          }
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Mainkan
                        </button>
                      )}
                      {rnd.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => handleAdvanceRound(t.id, rnd.id)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Kunci & Seleksi Finalis
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Knockout Bracket Groups */}
                  {t.format === 'knockout' && rnd.groups.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {rnd.groups.map((grp) => (
                        <div key={grp.groupIndex} className="p-3 bg-white border border-slate-200 rounded-lg text-xs">
                          <div className="flex items-center justify-between font-semibold text-slate-800 mb-1.5">
                            <span>{grp.name}</span>
                            {grp.hasBye && <span className="text-amber-700 font-mono">BYE</span>}
                          </div>
                          <ul className="space-y-1 text-slate-600">
                            {grp.participantIds.map((pid) => {
                              const adv = rnd.advancements.find((a) => a.participantId === pid);
                              const rosterItem = t.roster.find((r) => r.id === pid);
                              const isWinner = grp.winnerIds.includes(pid);
                              return (
                                <li key={pid} className="flex items-center justify-between">
                                  <span className={isWinner ? 'font-semibold text-emerald-700' : ''}>
                                    {adv?.nickname || rosterItem?.nickname || pid}
                                  </span>
                                  {isWinner && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Advancement Snapshot */}
                  {rnd.advancements.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-600 flex justify-between">
                        <span>Snapshot Hasil Seleksi</span>
                        <span>Tie-breaker aktif</span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {rnd.advancements.map((a) => (
                          <div key={a.participantId} className="px-3 py-2 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-slate-500 w-5 tabular-nums">#{a.rank}</span>
                              <span className="font-semibold text-slate-900">{a.nickname}</span>
                              {a.sharedRank && <span className="text-[10px] text-amber-700">(Seri)</span>}
                            </div>
                            <div className="flex items-center gap-3 font-mono tabular-nums">
                              <span className="text-slate-600">{a.score.toLocaleString()}</span>
                              <span className={a.advanced ? 'text-emerald-700 font-bold' : 'text-slate-400'}>
                                {a.advanced ? 'LOLOS' : 'Gugur'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
