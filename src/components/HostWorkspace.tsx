import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CreditCard,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  Shield,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  DocumentRecord,
  HostUser,
  PlanEntitlements,
  QuestionBankItem,
  Quiz,
  Tournament,
} from '../types/quizverse';
import { apiFetch } from '../lib/api';
import { AiQuizStudio } from './AiQuizStudio';
import { AnalyticsReports } from './AnalyticsReports';
import { LiveHostConsole } from './LiveHostConsole';
import { QuestionBankView } from './QuestionBankView';
import { QuizBuilder } from './QuizBuilder';
import { AdminConsoleView, SubscriptionView } from './SubscriptionAndAdmin';
import { TournamentManager } from './TournamentManager';

type WorkspaceSection =
  | 'dashboard'
  | 'quizzes'
  | 'ai_studio'
  | 'bank'
  | 'live_games'
  | 'tournaments'
  | 'reports'
  | 'subscription'
  | 'admin';

interface DashboardSummaryResponse {
  stats: {
    totalQuizzes: number;
    publishedQuizzes: number;
    totalGames: number;
    activeGames: number;
    totalParticipants: number;
    activeTournaments: number;
    aiUsageThisMonth: number;
    aiLimit: number;
  };
  recentSessions: Array<{
    id: string;
    pin: string;
    quizTitle: string;
    mode: string;
    status: string;
    participantCount: number;
    createdAt: string;
  }>;
}

interface HostWorkspaceProps {
  user: HostUser;
  entitlements: PlanEntitlements;
  onUserUpdated: (user: HostUser, entitlements: PlanEntitlements) => void;
  onOpenPresentation: (pin: string) => void;
  onLogout: () => void;
}

export const HostWorkspace: React.FC<HostWorkspaceProps> = ({
  user,
  entitlements,
  onUserUpdated,
  onOpenPresentation,
  onLogout,
}) => {
  const [section, setSection] = useState<WorkspaceSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [questionBank, setQuestionBank] = useState<QuestionBankItem[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [preselectedQuizId, setPreselectedQuizId] = useState<string | undefined>(undefined);

  const refreshAll = async () => {
    try {
      const [sumRes, qRes, bankRes, docRes, tourRes] = await Promise.all([
        apiFetch<DashboardSummaryResponse>('/api/dashboard/summary'),
        apiFetch<{ quizzes: Quiz[] }>('/api/quizzes'),
        apiFetch<{ items: QuestionBankItem[] }>('/api/question-bank'),
        apiFetch<{ documents: DocumentRecord[] }>('/api/documents'),
        apiFetch<{ tournaments: Tournament[] }>('/api/tournaments'),
      ]);
      setSummary(sumRes);
      setQuizzes(qRes.quizzes);
      setQuestionBank(bankRes.items);
      setDocuments(docRes.documents);
      setTournaments(tourRes.tournaments);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const navItems: Array<{
    id: WorkspaceSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'quizzes', label: 'My Quizzes', icon: BookOpen },
    { id: 'ai_studio', label: 'AI Quiz Studio', icon: Sparkles },
    { id: 'bank', label: 'Question Bank', icon: Database },
    { id: 'live_games', label: 'Live Games', icon: Play },
    { id: 'tournaments', label: 'Tournaments', icon: Trophy },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    { id: 'admin', label: 'Super Admin', icon: Shield, adminOnly: true },
  ];

  const handleLaunchRoundSession = async (params: {
    quizId: string;
    tournamentId: string;
    tournamentRoundId: string;
  }) => {
    try {
      await apiFetch('/api/games', {
        method: 'POST',
        body: JSON.stringify({
          quizId: params.quizId,
          mode: 'tournament',
          tournamentId: params.tournamentId,
          tournamentRoundId: params.tournamentRoundId,
        }),
      });
      await refreshAll();
      setSection('live_games');
    } catch {
      // ignore
    }
  };

  const sectionLabels: Record<WorkspaceSection, string> = {
    dashboard: 'Dashboard',
    quizzes: 'My Quizzes',
    ai_studio: 'AI Quiz Studio',
    bank: 'Question Bank',
    live_games: 'Live Games',
    tournaments: 'Tournament Engine',
    reports: 'Reports & Analytics',
    subscription: 'Subscription',
    admin: 'Super Admin Console',
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-6 py-5 border-b border-slate-200">
          <span className="font-display text-xl font-bold tracking-tight text-slate-950">
            QUIZVERSE
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => !item.adminOnly || user.role === 'super_admin')
            .map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-slate-500 truncate">
              {entitlements.name} · {user.organization}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Studio
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex">
          <div className="w-64 bg-white h-full p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <span className="font-display text-lg font-bold">QUIZVERSE</span>
                <button onClick={() => setMobileNavOpen(false)} className="p-1 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {navItems
                  .filter((item) => !item.adminOnly || user.role === 'super_admin')
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSection(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 cursor-pointer ${
                          section === item.id ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </button>
                    );
                  })}
              </nav>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2 px-3 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg"
            >
              Keluar Studio
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Breadcrumb Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span>Studio</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900">{sectionLabels[section]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSection('ai_studio')}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Quiz Studio
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
          {section === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-950">
                    Selamat datang, {user.name}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Ringkasan aktivitas kuis, sesi live, turnamen, dan kuota AI Anda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('live_games')}
                  className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Jalankan Game Baru
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Kuis</p>
                  <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
                    {summary?.stats.totalQuizzes ?? quizzes.length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {summary?.stats.publishedQuizzes ?? 0} siap dimainkan
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Sesi Game</p>
                  <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
                    {summary?.stats.totalGames ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {summary?.stats.activeGames ?? 0} sedang berlangsung
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Peserta</p>
                  <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
                    {summary?.stats.totalParticipants ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Kapasitas maks {entitlements.maxParticipantsPerGame}/sesi
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Pemakaian AI</p>
                  <p className="font-mono text-2xl font-bold text-blue-600 tabular-nums mt-2">
                    {user.aiUsageThisMonth} / {entitlements.aiGenerationsPerMonth}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Paket {entitlements.name}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Riwayat Sesi Terbaru
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('reports')}
                      className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Lihat Laporan
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {(summary?.recentSessions || []).map((s) => (
                      <div key={s.id} className="py-3 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{s.quizTitle}</p>
                          <p className="text-slate-500 mt-0.5">
                            PIN {s.pin} · {s.mode} · {s.status}
                          </p>
                        </div>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {s.participantCount} peserta
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold text-slate-950">Aksi Cepat Studio</h2>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setSection('ai_studio')}
                      className="w-full p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Buat Soal dari Topik / Dokumen</p>
                        <p className="text-xs text-slate-500">Ekstraksi PDF/DOCX/PPTX dengan AI QC</p>
                      </div>
                      <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('quizzes')}
                      className="w-full p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Susun Kuis Manual</p>
                        <p className="text-xs text-slate-500">Editor lengkap dengan opsi A/B/C/D atau warna</p>
                      </div>
                      <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('tournaments')}
                      className="w-full p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Kelola Turnamen</p>
                        <p className="text-xs text-slate-500">Qualification Top N & Knockout Bracket</p>
                      </div>
                      <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'quizzes' && (
            <QuizBuilder
              quizzes={quizzes}
              questionBank={questionBank}
              onRefresh={refreshAll}
              onLaunchGameFromQuiz={(quiz) => {
                setPreselectedQuizId(quiz.id);
                setSection('live_games');
              }}
            />
          )}

          {section === 'ai_studio' && (
            <AiQuizStudio
              entitlements={entitlements}
              aiUsageThisMonth={user.aiUsageThisMonth}
              quizzes={quizzes}
              questionBank={questionBank}
              documents={documents}
              onUsageUpdated={(newCount) =>
                onUserUpdated({ ...user, aiUsageThisMonth: newCount }, entitlements)
              }
              onQuizCreated={() => {
                refreshAll();
                setSection('quizzes');
              }}
              onQuizUpdated={() => refreshAll()}
              onBankUpdated={() => refreshAll()}
              onDocumentsUpdated={() => refreshAll()}
            />
          )}

          {section === 'bank' && (
            <QuestionBankView items={questionBank} onRefresh={refreshAll} />
          )}

          {section === 'live_games' && (
            <LiveHostConsole
              quizzes={quizzes}
              entitlements={entitlements}
              preselectedQuizId={preselectedQuizId}
              onOpenPresentation={onOpenPresentation}
            />
          )}

          {section === 'tournaments' && (
            <TournamentManager
              tournaments={tournaments}
              quizzes={quizzes}
              onRefresh={refreshAll}
              onLaunchRoundSession={handleLaunchRoundSession}
            />
          )}

          {section === 'reports' && <AnalyticsReports entitlements={entitlements} />}

          {section === 'subscription' && (
            <SubscriptionView
              user={user}
              entitlements={entitlements}
              onUserUpdated={onUserUpdated}
            />
          )}

          {section === 'admin' && user.role === 'super_admin' && <AdminConsoleView />}
        </main>
      </div>
    </div>
  );
};
