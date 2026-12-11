import React, { useEffect, useState } from 'react';
import { Check, Shield, Sparkles } from 'lucide-react';
import type {
  AiGenerationRecord,
  AuditLog,
  HostUser,
  PlanEntitlements,
  PlanTier,
} from '../types/quizverse';
import { apiFetch } from '../lib/api';

interface SubscriptionViewProps {
  user: HostUser;
  entitlements: PlanEntitlements;
  onUserUpdated: (user: HostUser, entitlements: PlanEntitlements) => void;
}

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({
  user,
  entitlements,
  onUserUpdated,
}) => {
  const [plans, setPlans] = useState<PlanEntitlements[]>([]);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    apiFetch<{ plans: PlanEntitlements[] }>('/api/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
  }, []);

  const handleSelectPlan = async (tier: PlanTier) => {
    setUpdating(true);
    try {
      const res = await apiFetch<{ user: HostUser; entitlements: PlanEntitlements }>(
        '/api/subscription/upgrade',
        {
          method: 'POST',
          body: JSON.stringify({ plan: tier }),
        }
      );
      onUserUpdated(res.user, res.entitlements);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-950">Subscription & Kuota</h1>
        <p className="text-sm text-slate-600 mt-1">
          Pemakaian AI dan kapasitas sesi dikontrol langsung di backend sesuai paket aktif Anda.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div>
          <p className="text-xs text-slate-500">Paket Aktif</p>
          <p className="font-display text-xl font-bold text-slate-950 mt-1">{entitlements.name}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Kapasitas Peserta / Sesi</p>
          <p className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1">
            {entitlements.maxParticipantsPerGame} peserta
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Penggunaan AI Bulan Ini</p>
          <p className="font-mono text-xl font-bold text-blue-600 tabular-nums mt-1">
            {user.aiUsageThisMonth} / {entitlements.aiGenerationsPerMonth} generasi
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((p) => {
          const isCurrent = p.tier === user.plan;
          return (
            <div
              key={p.tier}
              className={`bg-white rounded-xl border p-6 flex flex-col justify-between ${
                isCurrent ? 'border-blue-600' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex justify-between items-baseline">
                  <h2 className="font-display text-lg font-bold text-slate-950">{p.name}</h2>
                  <span className="font-mono font-bold text-slate-950 tabular-nums">
                    ${p.priceMonthlyUsd}/bln
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5">{p.tagline}</p>
                <ul className="mt-5 space-y-2 text-xs text-slate-700 border-t border-slate-100 pt-4">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Maks {p.maxParticipantsPerGame} peserta per sesi
                  </li>
                  <li className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    {p.aiGenerationsPerMonth} generasi AI / bulan
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Hingga {p.maxQuestionsPerAiRequest} soal per permintaan
                  </li>
                </ul>
              </div>
              <button
                type="button"
                disabled={isCurrent || updating}
                onClick={() => handleSelectPlan(p.tier)}
                className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer ${
                  isCurrent
                    ? 'bg-slate-100 text-slate-500 cursor-default'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {isCurrent ? 'Paket Aktif Saat Ini' : `Gunakan ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface AdminConsoleOverview {
  users: HostUser[];
  activeGames: Array<{
    id: string;
    pin: string;
    quizTitle: string;
    status: string;
    participants: number;
    connected: number;
    createdAt: string;
  }>;
  aiGenerations: AiGenerationRecord[];
  auditLogs: AuditLog[];
}

export const AdminConsoleView: React.FC = () => {
  const [data, setData] = useState<AdminConsoleOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiFetch<AdminConsoleOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Admin Console.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const changeUserPlan = async (userId: string, plan: PlanTier) => {
    await apiFetch(`/api/admin/users/${userId}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ plan }),
    });
    load();
  };

  if (error) {
    return (
      <div className="p-6 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">Memuat data platform...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            Super Admin Console
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitoring pengguna, sesi permainan, penggunaan AI, dan audit log platform.
          </p>
        </div>
      </div>

      {/* User Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-lg font-bold text-slate-950 mb-4">User Management</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-2 pr-3">Nama / Email</th>
                <th className="py-2 pr-3">Organisasi</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3 text-right">AI Usage</th>
                <th className="py-2">Paket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-slate-900">{u.name}</p>
                    <p className="text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700">{u.organization}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-600">{u.role}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{u.aiUsageThisMonth}</td>
                  <td className="py-2.5">
                    <select
                      value={u.plan}
                      onChange={(e) => changeUserPlan(u.id, e.target.value as PlanTier)}
                      className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded text-xs"
                    >
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="organization">Organization</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Game Monitoring */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-950 mb-3">Game Monitoring</h2>
          <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
            {data.activeGames.map((g) => (
              <div key={g.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-slate-900">PIN {g.pin}</span>
                  <span className="text-slate-600 ml-2">{g.quizTitle}</span>
                </div>
                <span className="font-mono text-slate-600 tabular-nums">
                  {g.connected}/{g.participants} · {g.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Logs */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-950 mb-3">Audit Logs</h2>
          <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
            {data.auditLogs.map((log) => (
              <div key={log.id} className="py-2 flex justify-between gap-3">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{log.action}</span>
                  <p className="text-slate-600">
                    {log.actorEmail} — {log.target}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
