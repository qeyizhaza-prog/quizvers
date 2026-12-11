import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Crown, Medal, Sparkles, Star, Trophy, Volume2, VolumeX } from 'lucide-react';
import { FullBodyChampionAvatar, getDeterministicAvatarId } from './CuteAvatars';
import { soundEngine, useSoundMute } from '../lib/soundEngine';

// ==========================================
// AUDIO MUTE / UNMUTE BUTTON
// ==========================================
interface AudioToggleButtonProps {
  variant?: 'dark' | 'light';
  className?: string;
}

export const AudioToggleButton: React.FC<AudioToggleButtonProps> = ({
  variant = 'dark',
  className = '',
}) => {
  const [muted, toggleMute] = useSoundMute();

  const styles =
    variant === 'light'
      ? muted
        ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-500'
        : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
      : muted
        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-400'
        : 'bg-blue-950/70 hover:bg-blue-900/70 border-blue-500/60 text-blue-300';

  return (
    <button
      type="button"
      onClick={() => {
        toggleMute();
        if (muted) {
          // Was muted, now unmuted -> play soft confirmation pop
          setTimeout(() => soundEngine.playPop(), 30);
        }
      }}
      title={muted ? 'Nyalakan Audio Game' : 'Matikan Audio (Mute)'}
      className={`px-3 py-2 border rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${styles} ${className}`}
    >
      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      <span className="hidden sm:inline">{muted ? 'Muted' : 'Audio On'}</span>
    </button>
  );
};

// ==========================================
// CONFETTI SHOWER OVERLAY
// ==========================================
const CONFETTI_COLORS = [
  '#FACC15',
  '#FB7185',
  '#38BDF8',
  '#4ADE80',
  '#C084FC',
  '#FB923C',
  '#F472B6',
];

export const ConfettiShower: React.FC<{ count?: number }> = ({ count = 42 }) => {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: `${(i * 97) % 100}%`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: 7 + (i % 5) * 2.5,
        duration: 3.4 + (i % 6) * 0.55,
        delay: (i % 10) * 0.28,
        drift: ((i % 7) - 3) * 26,
        rotate: (i % 2 === 0 ? 1 : -1) * (180 + (i % 4) * 90),
        isCircle: i % 4 === 0,
      })),
    [count]
  );

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-20" aria-hidden="true">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ y: -30, x: 0, opacity: 0, rotate: 0 }}
          animate={{
            y: ['0vh', '108vh'],
            x: [0, p.drift, -p.drift * 0.5],
            opacity: [0, 1, 1, 0],
            rotate: [0, p.rotate],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'linear',
          }}
          style={{
            position: 'absolute',
            top: -24,
            left: p.left,
            width: p.size,
            height: p.isCircle ? p.size : p.size * 0.55,
            borderRadius: p.isCircle ? '9999px' : '2px',
            backgroundColor: p.color,
          }}
        />
      ))}
    </div>
  );
};

// ==========================================
// FESTIVE 3, 2, 1, MULAI! COUNTDOWN
// ==========================================
interface FestiveCountdownProps {
  countdownEndsAt?: number;
  countdownDurationMs?: number;
  serverNow?: number;
  questionNumber: number;
  totalQuestions: number;
  isOpening?: boolean;
  playAudio?: boolean;
  compact?: boolean;
}

type CountdownStep = '3' | '2' | '1' | 'GO';

const STEP_THEMES: Record<
  CountdownStep,
  {
    label: string;
    subtitle: string;
    gradient: string;
    ring: string;
    glow: string;
  }
> = {
  '3': {
    label: '3',
    subtitle: 'Siapkan Jarimu!',
    gradient: 'from-rose-500 via-pink-500 to-amber-400',
    ring: 'border-rose-400/60',
    glow: 'shadow-[0_0_90px_rgba(244,63,94,0.65)]',
  },
  '2': {
    label: '2',
    subtitle: 'Fokus ke Layar!',
    gradient: 'from-amber-400 via-orange-500 to-yellow-300',
    ring: 'border-amber-400/60',
    glow: 'shadow-[0_0_90px_rgba(245,158,11,0.65)]',
  },
  '1': {
    label: '1',
    subtitle: 'Hampir Mulai...',
    gradient: 'from-cyan-400 via-blue-500 to-indigo-500',
    ring: 'border-cyan-400/60',
    glow: 'shadow-[0_0_90px_rgba(56,189,248,0.65)]',
  },
  GO: {
    label: 'MULAI!',
    subtitle: 'Ayo Jawab Cepat & Tepat!',
    gradient: 'from-emerald-400 via-teal-400 to-yellow-300',
    ring: 'border-emerald-400/70',
    glow: 'shadow-[0_0_110px_rgba(52,211,153,0.75)]',
  },
};

export const FestiveCountdown: React.FC<FestiveCountdownProps> = ({
  countdownEndsAt,
  countdownDurationMs = 3600,
  serverNow,
  questionNumber,
  totalQuestions,
  isOpening = false,
  playAudio = true,
  compact = false,
}) => {
  const [step, setStep] = useState<CountdownStep>('3');
  const initializedKeyRef = useRef<string>('');

  // Deterministic 3 -> 2 -> 1 -> GO schedule anchored once per question transition.
  // Immune to clock skew, WebSocket re-renders, and AnimatePresence exit stalls!
  useEffect(() => {
    const runKey = `${questionNumber}_${countdownEndsAt ?? 'local'}`;
    if (initializedKeyRef.current === runKey) return;
    initializedKeyRef.current = runKey;

    const total = Math.max(2000, countdownDurationMs);
    const remainingFromServer =
      typeof countdownEndsAt === 'number' && typeof serverNow === 'number'
        ? Math.max(400, Math.min(total, countdownEndsAt - serverNow))
        : total;

    const elapsedAlready = Math.max(0, total - remainingFromServer);
    const goWindow = Math.min(720, Math.round(total * 0.2));
    const stepMs = Math.max(450, Math.round((total - goWindow) / 3));

    const schedule: Array<{ s: CountdownStep; atMs: number }> = [
      { s: '3', atMs: 0 },
      { s: '2', atMs: stepMs },
      { s: '1', atMs: stepMs * 2 },
      { s: 'GO', atMs: stepMs * 3 },
    ];

    const triggerStep = (s: CountdownStep) => {
      setStep(s);
      if (playAudio) {
        if (s === '3') soundEngine.playCountdownTick(3);
        else if (s === '2') soundEngine.playCountdownTick(2);
        else if (s === '1') soundEngine.playCountdownTick(1);
        else soundEngine.playCountdownGo();
      }
    };

    // Determine initial step if player joined/reconnected mid-countdown
    let currentInitial: CountdownStep = '3';
    for (const item of schedule) {
      if (elapsedAlready >= item.atMs) {
        currentInitial = item.s;
      }
    }
    triggerStep(currentInitial);

    const timers: number[] = [];
    for (const item of schedule) {
      const delay = item.atMs - elapsedAlready;
      if (delay > 30) {
        const id = window.setTimeout(() => {
          triggerStep(item.s);
        }, delay);
        timers.push(id);
      }
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      initializedKeyRef.current = '';
    };
  }, [questionNumber, countdownEndsAt, countdownDurationMs, playAudio]);

  const theme = STEP_THEMES[step];
  const burstParticles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const angle = (i / 16) * Math.PI * 2;
        return {
          id: i,
          x: Math.cos(angle) * (compact ? 110 : 185),
          y: Math.sin(angle) * (compact ? 110 : 185),
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        };
      }),
    [compact]
  );

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-950 via-indigo-950/90 to-slate-950 text-center flex flex-col items-center justify-center ${
        compact ? 'py-12 px-6' : 'py-20 px-8 min-h-[460px]'
      }`}
    >
      {/* Animated Sunburst Rays */}
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          background:
            'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.35) 0deg 12deg, transparent 12deg 24deg)',
        }}
        aria-hidden="true"
      />

      {/* Ambient Floating Sparkles */}
      <div className="relative z-10 space-y-3 mb-6">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-bold tracking-wider uppercase text-amber-300">
          <Sparkles className="w-3.5 h-3.5" />
          {isOpening
            ? 'Acara Segera Dimulai!'
            : `Pertanyaan ${questionNumber} dari ${totalQuestions}`}
        </div>
      </div>

      {/* Explosive Number Stage — direct key swap with CSS pop (never stalls!) */}
      <div className={`relative z-10 flex items-center justify-center ${compact ? 'h-40 w-40' : 'h-60 w-60'}`}>
        {/* Expanding pulse ring */}
        <div
          key={`ring-${step}`}
          className={`qv-countdown-ring absolute inset-0 rounded-full border-4 pointer-events-none ${theme.ring}`}
        />

        {/* Burst sparkles on each step */}
        {burstParticles.map((p) => (
          <motion.span
            key={`burst-${step}-${p.id}`}
            initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
            animate={{ x: p.x, y: p.y, scale: [0, 1.3, 0], opacity: [1, 1, 0] }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
            className="pointer-events-none absolute w-3 h-3 rounded-full"
            style={{ backgroundColor: p.color }}
          />
        ))}

        {/* Main 3, 2, 1, MULAI! Badge */}
        <div
          key={`badge-${step}`}
          className={`qv-countdown-pop relative rounded-full flex items-center justify-center bg-gradient-to-br ${theme.gradient} ${theme.glow} ${
            compact ? 'w-32 h-32' : 'w-52 h-52'
          } border-4 border-white/80`}
        >
          <span
            className={`font-display font-black text-slate-950 drop-shadow-sm select-none ${
              step === 'GO'
                ? compact
                  ? 'text-2xl tracking-wider'
                  : 'text-4xl tracking-wider'
                : compact
                  ? 'text-6xl'
                  : 'text-8xl'
            }`}
          >
            {theme.label}
          </span>
        </div>
      </div>

      {/* Dynamic Subtitle */}
      <p
        key={`sub-${step}`}
        className="qv-countdown-pop relative z-10 mt-6 font-display text-xl sm:text-2xl font-bold text-white"
      >
        {theme.subtitle}
      </p>

      {/* Progress dots */}
      <div className="relative z-10 flex items-center gap-2.5 mt-5">
        {(['3', '2', '1', 'GO'] as CountdownStep[]).map((s) => (
          <span
            key={s}
            className={`h-2.5 rounded-full transition-all duration-200 ${
              s === step ? 'w-9 bg-amber-400' : 'w-2.5 bg-white/25'
            }`}
          />
        ))}
      </div>
    </div>
  );
};

// ==========================================
// FESTIVE FINALIST PODIUM WITH CUTE AVATARS
// ==========================================
export interface PodiumEntry {
  rank: number;
  participantId: string;
  nickname: string;
  avatarId?: string;
  teamName?: string;
  score: number;
  correctCount: number;
}

interface FinalistPodiumProps {
  leaderboard: PodiumEntry[];
  quizTitle: string;
  myParticipantId?: string;
  winnerCount?: number;
  compact?: boolean;
}

export const FinalistPodium: React.FC<FinalistPodiumProps> = ({
  leaderboard,
  quizTitle,
  myParticipantId,
  winnerCount = 3,
  compact = false,
}) => {
  const safeCount = Math.max(1, Math.min(20, Math.floor(winnerCount || 3)));
  const selectedWinners = leaderboard.slice(0, safeCount);
  const top3 = selectedWinners.slice(0, Math.min(3, safeCount));
  const extraWinners = safeCount > 3 ? selectedWinners.slice(3, safeCount) : [];

  // Visual podium order: Left = 2nd (index 1), Center = 1st (index 0), Right = 3rd (index 2)
  const slots = [
    {
      index: 1,
      place: 2 as const,
      label: 'JUARA 2',
      delay: 0.75,
      blockHeight: compact ? 'h-24' : 'h-36',
      avatarSize: compact ? 84 : 122,
      podiumGrad: 'from-slate-300 via-slate-200 to-slate-400',
      podiumBorder: 'border-slate-200/80',
      badgeBg: 'bg-slate-200 text-slate-900',
      glow: 'shadow-[0_0_45px_rgba(203,213,225,0.3)]',
    },
    {
      index: 0,
      place: 1 as const,
      label: 'JUARA 1',
      delay: 1.35,
      blockHeight: compact ? 'h-32' : 'h-48',
      avatarSize: compact ? 104 : 148,
      podiumGrad: 'from-amber-300 via-yellow-400 to-amber-500',
      podiumBorder: 'border-yellow-200',
      badgeBg: 'bg-amber-400 text-slate-950',
      glow: 'shadow-[0_0_70px_rgba(250,204,21,0.5)]',
    },
    {
      index: 2,
      place: 3 as const,
      label: 'JUARA 3',
      delay: 0.25,
      blockHeight: compact ? 'h-20' : 'h-28',
      avatarSize: compact ? 78 : 112,
      podiumGrad: 'from-orange-300 via-amber-600 to-orange-700',
      podiumBorder: 'border-orange-300/70',
      badgeBg: 'bg-orange-400 text-slate-950',
      glow: 'shadow-[0_0_40px_rgba(251,146,60,0.3)]',
    },
  ];

  return (
    <div className="relative space-y-8 text-center">
      {!compact && <ConfettiShower count={48} />}

      {/* Festive Stage Header */}
      <motion.div
        initial={{ y: -24, opacity: 0, scale: 0.9 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, type: 'spring' }}
        className="relative z-10 space-y-2"
      >
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-bold uppercase tracking-widest">
          <Trophy className="w-4 h-4" />
          Pengumuman Top {safeCount} Juara
          <Sparkles className="w-4 h-4" />
        </div>
        <h1
          className={`font-display font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-400 to-pink-300 bg-clip-text text-transparent ${
            compact ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-5xl'
          }`}
        >
          Podium Para Juara!
        </h1>
        <p className="text-slate-300 text-sm sm:text-base">{quizTitle}</p>
      </motion.div>

      {/* Main Podium Stage */}
      {top3.length === 0 ? (
        <div className="py-12 text-slate-400 text-sm">Belum ada peserta pada sesi ini.</div>
      ) : (
        <div className="relative z-10 rounded-3xl bg-gradient-to-b from-indigo-950/80 via-slate-900/90 to-slate-950 border border-indigo-500/30 px-4 sm:px-10 pt-14 pb-8 overflow-hidden">
          {/* Stage Spotlights */}
          <div
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[520px] h-[260px] rounded-full blur-3xl opacity-30 bg-gradient-to-b from-amber-400 via-pink-500 to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 grid grid-cols-3 gap-3 sm:gap-6 items-end max-w-4xl mx-auto">
            {slots.map((slot) => {
              const winner = top3[slot.index];
              if (!winner) {
                return <div key={slot.place} />;
              }
              const isFirst = slot.place === 1;
              const isMe = myParticipantId && winner.participantId === myParticipantId;
              const avatarId = winner.avatarId || getDeterministicAvatarId(winner.nickname);

              return (
                <div key={winner.participantId} className="flex flex-col items-center">
                  {/* Character standing on top of the podium! */}
                  <motion.div
                    initial={{ y: 50, opacity: 0, scale: 0.4 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    transition={{
                      delay: slot.delay + 0.25,
                      type: 'spring',
                      stiffness: 260,
                      damping: 15,
                    }}
                    className="relative flex flex-col items-center mb-3"
                  >
                    {/* Floating sparkles around Champion */}
                    {isFirst && (
                      <>
                        <motion.span
                          animate={{ y: [-4, 4, -4], opacity: [0.6, 1, 0.6], rotate: [0, 15, 0] }}
                          transition={{ duration: 2.2, repeat: Infinity }}
                          className="absolute -left-7 top-1 text-amber-300"
                        >
                          <Star className="w-5 h-5 fill-amber-300" />
                        </motion.span>
                        <motion.span
                          animate={{ y: [4, -4, 4], opacity: [0.6, 1, 0.6], rotate: [0, -15, 0] }}
                          transition={{ duration: 2.5, repeat: Infinity }}
                          className="absolute -right-7 top-3 text-pink-300"
                        >
                          <Sparkles className="w-5 h-5" />
                        </motion.span>
                      </>
                    )}

                    {/* Winner Nameplate floating cleanly above dancing character */}
                    <div className="mb-1.5 space-y-0.5 max-w-[140px] sm:max-w-[190px]">
                      <div className="flex items-center justify-center gap-1">
                        {isFirst && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                        <h2
                          className={`font-display font-extrabold text-white truncate ${
                            isFirst ? 'text-base sm:text-2xl' : 'text-sm sm:text-lg'
                          }`}
                        >
                          {winner.nickname}
                        </h2>
                      </div>
                      {isMe && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-blue-500/30 border border-blue-400 text-[10px] font-bold text-blue-200">
                          KAMU!
                        </span>
                      )}
                      {winner.teamName && (
                        <p className="text-[11px] text-slate-400 truncate">{winner.teamName}</p>
                      )}
                    </div>

                    {/* Full-Body Dancing Cute Champion standing directly on podium */}
                    <div className="-mb-4">
                      <FullBodyChampionAvatar
                        avatarId={avatarId}
                        rank={slot.place}
                        size={slot.avatarSize}
                        className={isFirst ? 'drop-shadow-[0_12px_28px_rgba(250,204,21,0.5)]' : ''}
                      />
                    </div>
                  </motion.div>

                  {/* Rising 3D Podium Block */}
                  <motion.div
                    initial={{ scaleY: 0, opacity: 0 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    transition={{ delay: slot.delay, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    style={{ originY: 1 }}
                    className={`w-full ${slot.blockHeight} rounded-t-2xl bg-gradient-to-b ${slot.podiumGrad} border-t-4 ${slot.podiumBorder} ${slot.glow} flex flex-col items-center justify-between py-3 px-2 text-slate-950`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black tracking-wider bg-slate-950/15`}
                    >
                      <Medal className="w-3 h-3" />
                      {slot.label}
                    </span>

                    <div className="leading-tight">
                      <p className="font-mono text-lg sm:text-3xl font-black tabular-nums">
                        {winner.score.toLocaleString()}
                      </p>
                      <p className="font-mono text-[10px] sm:text-xs font-bold opacity-80 tabular-nums">
                        {winner.correctCount} benar
                      </p>
                    </div>
                  </motion.div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Extra Custom Winners (Juara 4 .. N) — ONLY shown when winnerCount > 3 */}
      {extraWinners.length > 0 && (
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 1.75, duration: 0.45 }}
          className="relative z-10 max-w-4xl mx-auto space-y-3"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
            Juara Peringkat 4 – {Math.min(safeCount, selectedWinners.length)}
          </p>
          <div
            className={`grid gap-4 justify-center ${
              extraWinners.length === 1
                ? 'grid-cols-1 max-w-xs mx-auto'
                : extraWinners.length === 2
                  ? 'grid-cols-2 max-w-xl mx-auto'
                  : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {extraWinners.map((entry, idx) => {
              const avatarId = entry.avatarId || getDeterministicAvatarId(entry.nickname);
              const isMe = myParticipantId && entry.participantId === myParticipantId;
              const placeNum = idx + 4;
              return (
                <motion.div
                  key={entry.participantId}
                  initial={{ scale: 0.85, opacity: 0, y: 16 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  transition={{ delay: 1.85 + idx * 0.12, type: 'spring' }}
                  className={`rounded-2xl border p-4 flex flex-col items-center text-center bg-gradient-to-b from-slate-900 to-indigo-950/80 ${
                    isMe ? 'border-blue-400 ring-2 ring-blue-400/40' : 'border-indigo-500/35'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[11px] font-black tracking-wider mb-1">
                    <Medal className="w-3 h-3" />
                    JUARA {entry.rank}
                  </span>
                  <FullBodyChampionAvatar
                    avatarId={avatarId}
                    rank={placeNum}
                    size={compact ? 74 : 94}
                  />
                  <h3 className="font-display text-base font-bold text-white truncate max-w-full mt-1">
                    {entry.nickname}
                  </h3>
                  {isMe && (
                    <span className="mt-0.5 inline-block px-2 py-0.5 rounded-full bg-blue-500/30 border border-blue-400 text-[10px] font-bold text-blue-200">
                      KAMU!
                    </span>
                  )}
                  <p className="font-mono text-lg font-black text-blue-300 tabular-nums mt-1">
                    {entry.score.toLocaleString()}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {entry.correctCount} benar
                  </p>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}
    </div>
  );
};
