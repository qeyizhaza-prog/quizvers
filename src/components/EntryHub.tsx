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
    <div className="qv-hud-card-glow text-white rounded-3xl p-6 sm:p-8 relative overflow-hidden">
      {/* Subtle HUD corner accents */}
      <span className="pointer-events-none absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-cyan-400/80 rounded-tl-md" />
      <span className="pointer-events-none absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-fuchsia-400/80 rounded-tr-md" />
      <span className="pointer-events-none absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-fuchsia-400/80 rounded-bl-md" />
      <span className="pointer-events-none absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-cyan-400/80 rounded-br-md" />

      <div className="space-y-1.5 mb-6">
        <p className="font-mono text-[11px] font-bold tracking-[0.22em] uppercase text-cyan-300 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          QUIZVERSE · PLAYER PORTAL
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-100 to-fuchsia-200 bg-clip-text text-transparent">
          Gabung ke Sesi Kuis
        </h2>
        <p className="text-sm text-slate-400">
          Pilih karakter unikmu & masuk arena tanpa registrasi akun.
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
          className="qv-gamer-btn w-full py-3.5 px-5 disabled:opacity-50 text-white font-bold text-sm tracking-wide rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? 'Menghubungkan ke Arena...' : 'Masuk Waiting Room'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <p className="text-xs text-slate-400 mt-5 leading-relaxed">
        Koneksi terputus atau halaman ter-refresh? Smart Reconnect memulihkan progres, skor, dan sisa waktu resmi dari server.
      </p>
    </div>
  );

  // Focused Join-Only view when client scans QR code (?pin=...) or opens /join
  if (isQrFocusedJoin) {
    return (
      <div className="qv-gamer-bg min-h-screen flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <div className="qv-aurora-orb pointer-events-none fixed -top-24 -left-24 w-80 h-80 rounded-full bg-fuchsia-600/20 blur-3xl" />
        <div className="qv-aurora-orb pointer-events-none fixed -bottom-24 -right-24 w-96 h-96 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="relative z-10 w-full max-w-md">{joinCard}</div>
      </div>
    );
  }

  return (
    <div className="qv-gamer-bg min-h-screen text-slate-100 relative overflow-x-hidden">
      {/* Ambient Gamer Aurora Orbs */}
      <div className="qv-aurora-orb pointer-events-none fixed top-20 -left-32 w-96 h-96 rounded-full bg-violet-600/20 blur-3xl" aria-hidden="true" />
      <div className="qv-aurora-orb pointer-events-none fixed top-40 -right-32 w-96 h-96 rounded-full bg-cyan-500/20 blur-3xl" aria-hidden="true" />

      {/* Top HUD Bar */}
      <header className="sticky top-0 z-30 bg-[#07091a]/85 backdrop-blur-md border-b border-cyan-500/20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-extrabold tracking-tight bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 bg-clip-text text-transparent whitespace-nowrap shrink-0 qv-neon-text"
          >
            QUIZVERSE
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#join" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Join Arena
            </a>
            <a href="#capabilities" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#presentation" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Broadcast
            </a>
            <a href="#plans" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Plans
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onOpenHostLogin}
              className="qv-gamer-btn px-4 py-2 text-sm font-bold text-white rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              Host Studio
            </button>
          </div>
        </div>
      </header>

      {/* Split Hero Section */}
      <section id="join" className="relative z-10 max-w-7xl mx-auto px-6 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          {/* Editorial Value Proposition */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-400/35 text-xs font-mono font-bold text-cyan-300 tracking-wider uppercase">
                <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" />
                Live Esports Quiz Arena · AI Studio · Real-Time HUD
              </div>
              <h1
                className="font-display font-extrabold tracking-tight text-white leading-[1.06] qv-neon-text"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.85rem)', textWrap: 'balance' }}
              >
                Beyond Quiz.{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-indigo-300 to-fuchsia-400 bg-clip-text text-transparent">
                  Beyond Competition.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                Buat kuis berkualitas dalam hitungan detik dari topik maupun dokumen PDF/DOCX/PPTX,
                jalankan kompetisi real-time bergaya arena esports dengan karakter lucu berjoget, audio polyphonic, dan evaluasi terukur.
              </p>
            </div>

            {/* Quick Workspace Entry */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={() => onDemoHostEnter('host')}
                className="qv-gamer-btn px-6 py-3.5 text-sm font-bold text-white rounded-xl inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                Masuk Studio Demo (Host)
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onDemoHostEnter('super_admin')}
                className="px-5 py-3.5 text-sm font-semibold text-cyan-200 bg-slate-900/80 border border-cyan-500/35 hover:border-fuchsia-400/60 hover:bg-slate-800/80 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                Super Admin Console
              </button>
            </div>

            {/* 4-column Key Differentiators HUD Pods */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-cyan-500/20">
              <div className="qv-hud-card rounded-xl p-3.5">
                <p className="font-mono text-2xl font-extrabold text-cyan-300 tabular-nums">500</p>
                <p className="text-xs text-slate-400 mt-1">Target peserta / sesi</p>
              </div>
              <div className="qv-hud-card rounded-xl p-3.5">
                <p className="font-mono text-2xl font-extrabold text-fuchsia-300 tabular-nums">12 Hero</p>
                <p className="text-xs text-slate-400 mt-1">Karakter lucu berjoget</p>
              </div>
              <div className="qv-hud-card rounded-xl p-3.5">
                <p className="font-mono text-2xl font-extrabold text-emerald-300 tabular-nums">0 Duplikat</p>
                <p className="text-xs text-slate-400 mt-1">Server-authoritative</p>
              </div>
              <div className="qv-hud-card rounded-xl p-3.5">
                <p className="font-mono text-2xl font-extrabold text-amber-300 tabular-nums">Poly Audio</p>
                <p className="text-xs text-slate-400 mt-1">Musik & SFX penuh</p>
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
      <section id="capabilities" className="relative z-10 border-y border-cyan-500/15 bg-[#080a1c]/75 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Empat Pilar Arena <span className="text-cyan-300">QUIZVERSE</span>
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-2">
              Dirancang untuk edukasi, kompetisi perusahaan, komunitas, dan penyelenggara acara dengan sensasi panggung esports.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="qv-hud-card p-6 rounded-2xl space-y-3 hover:border-cyan-400/50 transition-colors">
              <Sparkles className="w-6 h-6 text-cyan-400" />
              <h3 className="font-display text-lg font-bold text-white">AI Quiz Studio</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Ekstraksi soal dari topik, PDF/DOCX/PPTX, dan variasi Question Bank lengkap dengan QC relevansi dan ambiguitas.
              </p>
            </div>
            <div className="qv-hud-card p-6 rounded-2xl space-y-3 hover:border-fuchsia-400/50 transition-colors">
              <ShieldCheck className="w-6 h-6 text-fuchsia-400" />
              <h3 className="font-display text-lg font-bold text-white">Smart Reconnect</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Token ter-hash di server dan unique constraint per soal memastikan nol jawaban ganda dan pemulihan otomatis.
              </p>
            </div>
            <div className="qv-hud-card p-6 rounded-2xl space-y-3 hover:border-amber-400/50 transition-colors">
              <Trophy className="w-6 h-6 text-amber-400" />
              <h3 className="font-display text-lg font-bold text-white">Flexible Tournament</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Mode Individual, Team Battle (total/rata-rata), Qualification Top N, dan Knockout Bracket dengan dukungan BYE.
              </p>
            </div>
            <div className="qv-hud-card p-6 rounded-2xl space-y-3 hover:border-emerald-400/50 transition-colors">
              <BarChart3 className="w-6 h-6 text-emerald-400" />
              <h3 className="font-display text-lg font-bold text-white">Learning Analytics</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Identifikasi soal tersulit, akurasi per kategori materi, statistik reconnect, serta ekspor laporan CSV dan JSON.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Host-Controlled Presentation Display Launcher */}
      <section id="presentation" className="relative z-10 max-w-7xl mx-auto px-6 py-14">
        <div className="qv-hud-card-glow rounded-3xl p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
              <Monitor className="w-4 h-4 text-fuchsia-400" />
              <span>Host-Controlled Broadcast Stage</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold text-white">
              Layar Presentasi Proyektor & Panggung
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Tampilan besar bergaya broadcast esports yang dikendalikan Host untuk PIN & QR Waiting Room zoomable,
              pertanyaan aktif, distribusi jawaban, Top N Leaderboard, dan Podium Juara berjoget.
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
              onChange={(e) => setDisplayPin(e.target.value.toUpperCase())}
              placeholder="PIN Sesi Aktif"
              className="px-4 py-2.5 bg-slate-950/90 border border-cyan-500/40 rounded-xl font-mono text-sm text-white w-44 focus:border-fuchsia-400 focus:outline-none tabular-nums uppercase"
            />
            <button
              type="submit"
              className="qv-gamer-btn px-5 py-2.5 text-white text-sm font-bold rounded-xl whitespace-nowrap cursor-pointer"
            >
              Buka Layar Presentasi
            </button>
          </form>
        </div>
      </section>

      {/* Freemium & Entitlements Matrix */}
      <section id="plans" className="relative z-10 max-w-7xl mx-auto px-6 pb-20">
        <div className="mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Paket & Entitlement Backend
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Seluruh kuota peserta dan generasi AI divalidasi langsung di sisi server.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((p) => (
            <div
              key={p.tier}
              className={`rounded-2xl p-7 flex flex-col justify-between ${
                p.tier === 'pro' ? 'qv-hud-card-glow' : 'qv-hud-card'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-xl font-bold text-white">{p.name}</h3>
                  <span className="font-mono text-xl font-extrabold text-cyan-300 tabular-nums">
                    ${p.priceMonthlyUsd}/bln
                  </span>
                </div>
                <p className="text-sm text-slate-400 mt-2">{p.tagline}</p>

                <ul className="mt-6 space-y-2.5 text-sm text-slate-300 border-t border-white/10 pt-5">
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-cyan-400" /> Maks. peserta/sesi
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">{p.maxParticipantsPerGame}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-fuchsia-400" /> Kuota AI / bulan
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">{p.aiGenerationsPerMonth}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400" /> Maks. soal / AI request
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">{p.maxQuestionsPerAiRequest}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Turnamen Lanjutan</span>
                    <span className="font-semibold text-white">{p.advancedTournaments ? 'Tersedia' : 'Dasar'}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Branding & Admin Org</span>
                    <span className="font-semibold text-white">
                      {p.orgAdmin ? 'Org Admin' : p.customBranding ? 'Custom' : 'Quizverse'}
                    </span>
                  </li>
                </ul>
              </div>

              <button
                onClick={onOpenHostLogin}
                className={`mt-7 w-full py-2.5 px-4 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                  p.tier === 'pro'
                    ? 'qv-gamer-btn text-white'
                    : 'bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-white'
                }`}
              >
                Mulai dengan {p.name}
              </button>
            </div>
          ))}
        </div>
      </section>

      <footer className="relative z-10 border-t border-cyan-500/15 bg-[#060714]/90 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <span className="font-mono">QUIZVERSE · Beyond Quiz. Beyond Competition.</span>
          <span className="font-mono">Esports Live Engine · Supabase Cloud</span>
        </div>
      </footer>
    </div>
  );
};
