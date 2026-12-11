import React, { useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw, Target, Users } from 'lucide-react';
import type { PlanEntitlements, SessionAnalyticsReport } from '../types/quizverse';
import { apiFetch, getHostAuthToken } from '../lib/api';

interface AnalyticsReportsProps {
  entitlements: PlanEntitlements;
}

export const AnalyticsReports: React.FC<AnalyticsReportsProps> = ({ entitlements }) => {
  const [reports, setReports] = useState<SessionAnalyticsReport[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const loadReports = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ reports: SessionAnalyticsReport[] }>('/api/reports');
      setReports(res.reports);
      if (res.reports.length > 0 && !selectedId) {
        setSelectedId(res.reports[0].sessionId);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const activeReport = reports.find((r) => r.sessionId === selectedId) || reports[0];

  const handleExport = async (format: 'csv' | 'json') => {
    if (!activeReport) return;
    const token = getHostAuthToken();
    const res = await fetch(`/api/reports/${activeReport.sessionId}/export?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quizverse-report-${activeReport.pin}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Memuat laporan analitik...</div>;
  }

  if (!activeReport) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
        <BarChart3 className="w-8 h-8 text-slate-300 mx-auto" />
        <h2 className="font-display text-lg font-bold text-slate-900">Belum Ada Laporan Sesi</h2>
        <p className="text-xs text-slate-500">Jalankan sesi kuis live untuk melihat analitik pembelajaran di sini.</p>
      </div>
    );
  }

  const hardestQuestions = [...activeReport.questionStats].sort(
    (a, b) => b.errorRatePct - a.errorRatePct
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Analytics & Reports</h1>
          <p className="text-sm text-slate-600 mt-1">
            Evaluasi pemahaman per kategori materi, soal paling sulit, dan statistik Smart Reconnect.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeReport.sessionId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
          >
            {reports.map((r) => (
              <option key={r.sessionId} value={r.sessionId}>
                PIN {r.pin} — {r.quizTitle} ({r.totalParticipants} peserta)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!entitlements.exportEnabled}
            onClick={() => handleExport('csv')}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV (Excel)
          </button>
          <button
            type="button"
            disabled={!entitlements.exportEnabled}
            onClick={() => handleExport('json')}
            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            JSON
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Total / Aktif
          </p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {activeReport.totalParticipants} / {activeReport.activeParticipants}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {activeReport.disconnectedCount} sempat putus
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Pemulihan Reconnect
          </p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {activeReport.totalReconnects}x
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Sesi dipulihkan otomatis</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5" /> Rata-rata Akurasi
          </p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-2">
            {activeReport.overallAccuracyPct}%
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Semua pertanyaan</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Rata-rata Waktu Jawab</p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {(activeReport.avgResponseMs / 1000).toFixed(2)}s
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Kecepatan respons peserta</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Hardest Questions & Error Rate */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-950">
            Analisis Soal & Tingkat Kesalahan
          </h2>
          <div className="divide-y divide-slate-100">
            {hardestQuestions.map((qs) => (
              <div key={qs.questionId} className="py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{qs.questionText}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {qs.category} · {qs.difficulty} · Avg {(qs.avgResponseMs / 1000).toFixed(1)}s
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs shrink-0 tabular-nums">
                    <p className="font-bold text-emerald-700">{qs.accuracyPct}% benar</p>
                    <p className="text-rose-600">{qs.errorRatePct}% salah</p>
                  </div>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${qs.accuracyPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Category Mastery & Leaderboard */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-950">
              Penguasaan per Kategori Materi
            </h2>
            <div className="space-y-3">
              {activeReport.categoryStats.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-800">{cat.category}</span>
                    <span className="font-mono tabular-nums text-slate-600">{cat.accuracyPct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${cat.accuracyPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-slate-950 mb-3">
              Peringkat Peserta
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2">#</th>
                    <th className="py-2">Peserta</th>
                    <th className="py-2 text-right">Benar</th>
                    <th className="py-2 text-right">Skor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeReport.leaderboard.map((row) => (
                    <tr key={row.participantId}>
                      <td className="py-2 font-mono text-slate-500 tabular-nums">{row.rank}</td>
                      <td className="py-2 font-medium text-slate-900">{row.nickname}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{row.correctCount}</td>
                      <td className="py-2 text-right font-mono font-bold text-slate-950 tabular-nums">
                        {row.score.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
