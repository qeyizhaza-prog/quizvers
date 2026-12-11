import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import type { PlanEntitlements } from '../types/quizverse';
import { apiFetch } from '../lib/api';
import { AvatarPicker, CUTE_AVATARS } from './CuteAvatars';
import { soundEngine } from '../lib/soundEngine';

interface StoredGuestSession {
  pin: string;
  sessionToken: string;
  nickname: string;
}

interface EntryHubProps {
  initialPin?: string;
  focusedJoinOnly?: boolean;
  onGuestJoined: (data: {
    pin: string;
    sessionToken: string;
    participantId: string;
    initialState: unknown;
  }) => void;
  onOpenHostLogin: () => void;
  onOpenPresentation: (pin: string) => void;
  onDemoHostEnter: (role: 'host' | 'super_admin') => void;
}

const GUEST_STORAGE_KEY = 'quizverse_guest_session';

export const EntryHub: React.FC<EntryHubProps> = ({
  initialPin = '',
  focusedJoinOnly = false,
  onGuestJoined,
  onOpenHostLogin,
  onOpenPresentation,
  onDemoHostEnter,
}) => {
  const [pin, setPin] = useState(initialPin);
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<string>(
    () => CUTE_AVATARS[Math.floor(Math.random() * CUTE_AVATARS.length)].id
  );
  const [displayPin, setDisplayPin] = useState(initialPin);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlanEntitlements[]>([]);
  const [savedGuest, setSavedGuest] = useState<StoredGuestSession | null>(null);

  useEffect(() => {
    apiFetch<{ plans: PlanEntitlements[] }>('/api/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});

    try {
      const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredGuestSession;
        if (parsed?.pin && parsed?.sessionToken) {
          setSavedGuest(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!pin.trim() || !nickname.trim()) {
      setError('Masukkan Game PIN dan Nickname untuk bergabung.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        sessionToken: string;
        participantId: string;
        state: unknown;
      }>('/api/games/join', {
        method: 'POST',
        body: JSON.stringify({ pin: pin.trim(), nickname: nickname.trim(), avatarId }),
      });

      soundEngine.playJoin();

      const record: StoredGuestSession = {
        pin: pin.trim(),
        sessionToken: res.sessionToken,
        nickname: nickname.trim(),
      };
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(record));
      onGuestJoined({
        pin: pin.trim(),
        sessionToken: res.sessionToken,
        participantId: res.participantId,
        initialState: res.state,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal bergabung.');
    } finally {
      setLoading(false);
    }
  };

  const handleReconnectSaved = async () => {
    if (!savedGuest) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        participantId: string;
        state: unknown;
      }>('/api/games/reconnect', {
        method: 'POST',
        body: JSON.stringify({
          pin: savedGuest.pin,
          sessionToken: savedGuest.sessionToken,
        }),
      });
      onGuestJoined({
        pin: savedGuest.pin,
        sessionToken: savedGuest.sessionToken,
        participantId: res.participantId,
        initialState: res.state,
      });
    } catch (err) {
      sessionStorage.removeItem(GUEST_STORAGE_KEY);
      setSavedGuest(null);
      setError(err instanceof Error ? err.message : 'Sesi sebelumnya telah berakhir.');
    } finally {
      setLoading(false);
    }
  };

  const isQrFocusedJoin = Boolean(
    focusedJoinOnly || (initialPin && initialPin.trim().length > 0)
  );

  const joinCard = (
    <div className="bg-slate-950 text-white rounded-2xl p-6 sm:p-8 border border-slate-800 shadow-2xl">
      <div className="space-y-1.5 mb-6">
        {isQrFocusedJoin && (
          <p className="font-display text-xs font-bold tracking-widest uppercase text-blue-400">
            QUIZVERSE · LIVE ARENA
          </p>
        )}
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Gabung ke Sesi Kuis
        </h2>
        <p className="text-sm text-slate-400">
          Masuk sebagai Guest Player tanpa registrasi akun.
        </p>
      </div>

      {savedGuest && (
        <div className="mb-6 p-4 rounded-xl bg-blue-950/60 border border-blue-800/80 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-blue-300">Sesi terdeteksi</p>
            <p className="text-sm font-semibold text-white truncate">
              {savedGuest.nickname} · PIN {savedGuest.pin}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReconnectSaved}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reconnect
          </button>
        </div>
      )}

      <form onSubmit={handleJoinSubmit} className="space-y-4">
        <div>
          <label htmlFor="join-pin" className="block text-xs font-medium text-slate-300 mb-1.5">
            Game PIN (4–8 Karakter)
          </label>
          <input
            id="join-pin"
            type="text"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.toUpperCase())}
            placeholder="Contoh: 482910 atau QUIZ01"
            className="w-full px-4 py-3 bg-slate-900 border border-slate-700 focus:border-blue-500 focus:outline-none rounded-lg font-mono text-lg tracking-widest text-white placeholder:text-slate-600 tabular-nums uppercase"
          />
        </div>

        <div>
          <label htmlFor="join-nick" className="block text-xs font-medium text-slate-300 mb-1.5">
            Nickname Peserta
          </label>
          <input
            id="join-nick"
            type="text"
            maxLength={32}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Masukkan nama tampilan Anda"
            className="w-full px-4 py-3 bg-slate-900 border border-slate-700 focus:border-blue-500 focus:outline-none rounded-lg text-sm text-white placeholder:text-slate-600"
          />
        </div>

        <AvatarPicker
          selectedId={avatarId}
          onSelect={(id) => {
            setAvatarId(id);
            soundEngine.playPop();
          }}
        />

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-rose-950/70 border border-rose-800 text-xs text-rose-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 px-5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? 'Menghubungkan...' : 'Masuk Waiting Room'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <p className="text-xs text-slate-400 mt-5 leading-relaxed">
        Koneksi terputus atau halaman ter-refresh? Smart Reconnect memulihkan progres, skor, dan sisa waktu resmi dari server.
      </p>
    </div>
  );

  // Focused Join-Only view when client scans QR code (?pin=...)
  if (isQrFocusedJoin) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-950 via-indigo-950/60 to-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md">{joinCard}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Zone 1 Brand — Zone 2 Nav Links — Zone 3 Primary CTA */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            QUIZVERSE
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#join" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Join Game
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#presentation" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Presentation
            </a>
            <a href="#plans" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Plans
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onOpenHostLogin}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Host Studio
            </button>
          </div>
        </div>
      </header>

      {/* Split Hero Section */}
      <section id="join" className="max-w-7xl mx-auto px-6 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          {/* Editorial Value Proposition */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-sm font-semibold text-blue-600 tracking-wide">
                Interactive Quiz · Real-Time Competition · Learning Analytics
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Beyond Quiz. Beyond Competition.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
                Buat kuis berkualitas dalam hitungan detik dari topik maupun dokumen PDF/DOCX/PPTX,
                jalankan kompetisi real-time hingga 500 peserta dengan Smart Reconnect, dan evaluasi
                pemahaman secara terukur.
              </p>
            </div>

            {/* Quick Workspace Entry */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={() => onDemoHostEnter('host')}
                className="px-5 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                Masuk Studio Demo (Host)
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onDemoHostEnter('super_admin')}
                className="px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Super Admin Console
              </button>
            </div>

            {/* 4-column Key Differentiators */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6 border-t border-slate-200">
              <div>
                <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">500</p>
                <p className="text-xs text-slate-600 mt-1">Target peserta per sesi</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">3 Sumber</p>
                <p className="text-xs text-slate-600 mt-1">Topic, Dokumen & Bank</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">0 Duplikat</p>
                <p className="text-xs text-slate-600 mt-1">Server-authoritative scoring</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">2 Format</p>
                <p className="text-xs text-slate-600 mt-1">Qualification & Knockout</p>
              </div>
            </div>
          </div>

          {/* Guest Join Card (No Account Needed) */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            {joinCard}
          </div>
        </div>
      </section>

      {/* Core Differentiators */}
      <section id="capabilities" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
              Empat Pilar Ekosistem QUIZVERSE
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2">
              Dirancang untuk edukasi, kompetisi perusahaan, komunitas, dan penyelenggara acara tanpa role penonton terpisah.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <Sparkles className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-lg font-semibold text-slate-900">AI Quiz Studio</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ekstraksi soal dari topik, PDF/DOCX/PPTX, dan variasi Question Bank lengkap dengan QC relevansi dan ambiguitas.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-lg font-semibold text-slate-900">Smart Reconnect</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Token ter-hash di server dan unique constraint per soal memastikan nol jawaban ganda dan pemulihan otomatis.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <Trophy className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-lg font-semibold text-slate-900">Flexible Tournament</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Mode Individual, Team Battle (total/rata-rata), Qualification Top N, dan Knockout Bracket dengan dukungan BYE.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <BarChart3 className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-lg font-semibold text-slate-900">Learning Analytics</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Identifikasi soal tersulit, akurasi per kategori materi, statistik reconnect, serta ekspor laporan CSV dan JSON.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Host-Controlled Presentation Display Launcher */}
      <section id="presentation" className="max-w-7xl mx-auto px-6 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Monitor className="w-4 h-4 text-blue-600" />
              <span>Host-Controlled Presentation Display</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-950">
              Layar Presentasi Proyektor & Panggung
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tampilan besar yang dikendalikan sepenuhnya oleh Host untuk menampilkan PIN & QR Waiting Room,
              pertanyaan aktif, distribusi jawaban, Top N Leaderboard, dan pengumuman Podium final.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (displayPin.trim()) onOpenPresentation(displayPin.trim());
            }}
            className="flex items-center gap-3 w-full lg:w-auto"
          >
            <input
              type="text"
              value={displayPin}
              onChange={(e) => setDisplayPin(e.target.value)}
              placeholder="PIN Sesi Aktif"
              className="px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono text-sm text-slate-900 w-44 focus:border-blue-600 focus:outline-none tabular-nums"
            />
            <button
              type="submit"
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              Buka Layar Presentasi
            </button>
          </form>
        </div>
      </section>

      {/* Freemium & Entitlements Matrix */}
      <section id="plans" className="max-w-7xl mx-auto px-6 pb-20">
        <div className="mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
            Paket & Entitlement Backend
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Seluruh kuota peserta dan generasi AI divalidasi langsung di sisi server.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((p) => (
            <div
              key={p.tier}
              className={`rounded-xl border p-7 flex flex-col justify-between bg-white ${
                p.tier === 'pro' ? 'border-blue-600' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-xl font-bold text-slate-950">{p.name}</h3>
                  <span className="font-mono text-xl font-bold text-slate-950 tabular-nums">
                    ${p.priceMonthlyUsd}/bln
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-2">{p.tagline}</p>

                <ul className="mt-6 space-y-2.5 text-sm text-slate-700 border-t border-slate-100 pt-5">
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-slate-400" /> Maks. peserta/sesi
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{p.maxParticipantsPerGame}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-slate-400" /> Kuota AI / bulan
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{p.aiGenerationsPerMonth}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-slate-400" /> Maks. soal / AI request
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{p.maxQuestionsPerAiRequest}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Turnamen Lanjutan</span>
                    <span className="font-medium">{p.advancedTournaments ? 'Tersedia' : 'Dasar'}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Branding & Admin Org</span>
                    <span className="font-medium">
                      {p.orgAdmin ? 'Org Admin' : p.customBranding ? 'Custom' : 'Quizverse'}
                    </span>
                  </li>
                </ul>
              </div>

              <button
                onClick={onOpenHostLogin}
                className={`mt-7 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  p.tier === 'pro'
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                }`}
              >
                Mulai dengan {p.name}
              </button>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>QUIZVERSE · Beyond Quiz. Beyond Competition.</span>
          <span>Baseline PRD v1.1 · Server-Authoritative Live Engine</span>
        </div>
      </footer>
    </div>
  );
};
