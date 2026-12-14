import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import type {
  AiGenerationRecord,
  AuditLog,
  DocumentRecord,
  GameSession,
  HostUser,
  PlanEntitlements,
  PlanTier,
  QuestionBankItem,
  Quiz,
  Tournament,
} from '../src/types/quizverse.ts';

export interface StoredHostUser extends HostUser {
  passwordHash: string;
}

export interface StoredParticipantToken {
  participantId: string;
  sessionId: string;
  tokenHash: string;
  revoked: boolean;
  expiresAt: string;
}

export interface DatabaseSchema {
  plans: Record<PlanTier, PlanEntitlements>;
  users: StoredHostUser[];
  quizzes: Quiz[];
  questionBank: QuestionBankItem[];
  gameSessions: GameSession[];
  participantTokens: StoredParticipantToken[];
  tournaments: Tournament[];
  documents: DocumentRecord[];
  aiGenerations: AiGenerationRecord[];
  auditLogs: AuditLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'quizverse-db.json');

export function hashPassword(password: string, salt?: string): string {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return `${usedSalt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export const DEFAULT_PLANS: Record<PlanTier, PlanEntitlements> = {
  free: {
    tier: 'free',
    name: 'Free Starter',
    tagline: 'Untuk edukator & komunitas kecil yang baru memulai.',
    priceMonthlyUsd: 0,
    maxParticipantsPerGame: 50,
    aiGenerationsPerMonth: 8,
    maxQuestionsPerAiRequest: 20,
    documentAiEnabled: true,
    advancedTournaments: false,
    advancedReports: false,
    exportEnabled: true,
    customBranding: false,
    orgAdmin: false,
  },
  pro: {
    tier: 'pro',
    name: 'Pro Studio',
    tagline: 'Untuk pengajar, kreator, dan event hingga 500 peserta.',
    priceMonthlyUsd: 29,
    maxParticipantsPerGame: 500,
    aiGenerationsPerMonth: 60,
    maxQuestionsPerAiRequest: 100,
    documentAiEnabled: true,
    advancedTournaments: true,
    advancedReports: true,
    exportEnabled: true,
    customBranding: true,
    orgAdmin: false,
  },
  organization: {
    tier: 'organization',
    name: 'Organization',
    tagline: 'Untuk institusi, korporasi, dan turnamen skala besar.',
    priceMonthlyUsd: 99,
    maxParticipantsPerGame: 1000,
    aiGenerationsPerMonth: 500,
    maxQuestionsPerAiRequest: 100,
    documentAiEnabled: true,
    advancedTournaments: true,
    advancedReports: true,
    exportEnabled: true,
    customBranding: true,
    orgAdmin: true,
  },
};

function createSeedDatabase(): DatabaseSchema {
  const now = new Date().toISOString();
  const hostId = 'host_demo_01';
  const adminId = 'admin_01';

  const demoQuiz1: Quiz = {
    id: 'quiz_science_id',
    hostId,
    title: 'Kompetisi Sains & Teknologi Nasional',
    description: 'Kuis interaktif seputar fisika modern, komputasi, dan energi terbarukan dengan formula bonus kecepatan.',
    language: 'id',
    category: 'Sains & Teknologi',
    answerStyle: 'abcd',
    status: 'published',
    shuffleQuestions: false,
    shuffleOptions: false,
    createdAt: now,
    updatedAt: now,
    questions: [
      {
        id: 'q_sci_1',
        text: 'Fenomena fisika apakah yang menjadi dasar kerja sel surya (photovoltaic) dalam mengubah cahaya matahari menjadi listrik?',
        type: 'multiple_choice',
        difficulty: 'medium',
        category: 'Fisika',
        durationSec: 20,
        basePoints: 1000,
        maxSpeedBonus: 500,
        explanation: 'Efek fotolistrik (photoelectric/photovoltaic effect) membebaskan elektron ketika foton berenergi cukup menumbuk material semikonduktor.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_1a', text: 'Efek Fotolistrik', isCorrect: true },
          { id: 'opt_1b', text: 'Efek Doppler', isCorrect: false },
          { id: 'opt_1c', text: 'Induksi Faraday Murni', isCorrect: false },
          { id: 'opt_1d', text: 'Resonansi Magnetik', isCorrect: false },
        ],
      },
      {
        id: 'q_sci_2',
        text: 'Dalam basis data relasional seperti PostgreSQL, constraint apakah yang mencegah seorang peserta mengirim dua jawaban untuk soal yang sama?',
        type: 'multiple_choice',
        difficulty: 'medium',
        category: 'Komputasi',
        durationSec: 20,
        basePoints: 1000,
        maxSpeedBonus: 500,
        explanation: 'Composite UNIQUE constraint pada (participant_id, question_id) menjamin integritas jawaban dan mencegah skor ganda.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_2a', text: 'CHECK CONSTRAINT pada timestamp', isCorrect: false },
          { id: 'opt_2b', text: 'Composite UNIQUE (participant_id, question_id)', isCorrect: true },
          { id: 'opt_2c', text: 'FOREIGN KEY CASCADE', isCorrect: false },
          { id: 'opt_2d', text: 'DEFAULT VALUE NULL', isCorrect: false },
        ],
      },
      {
        id: 'q_sci_3',
        text: 'Pada komunikasi WebSocket real-time, state permainan dan validasi skor seharusnya dihitung di sisi browser peserta agar lebih cepat.',
        type: 'true_false',
        difficulty: 'easy',
        category: 'Arsitektur Sistem',
        durationSec: 15,
        basePoints: 800,
        maxSpeedBonus: 400,
        explanation: 'Salah. Server harus menjadi otoritas utama (server-authoritative) untuk state, deadline waktu, dan perhitungan skor demi integritas kompetisi.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_3a', text: 'Benar', isCorrect: false },
          { id: 'opt_3b', text: 'Salah', isCorrect: true },
        ],
      },
      {
        id: 'q_sci_4',
        text: 'Jika BasePoint = 1.000, MaxSpeedBonus = 500, TotalTime = 20 detik, dan peserta menjawab benar pada detik ke-5 (RemainingTime = 15 detik), berapakah total skornya?',
        type: 'multiple_choice',
        difficulty: 'hard',
        category: 'Matematika Terapan',
        durationSec: 25,
        basePoints: 1000,
        maxSpeedBonus: 500,
        explanation: 'Score = 1000 + floor(500 * 15 / 20) = 1000 + 375 = 1375 poin.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_4a', text: '1.250 poin', isCorrect: false },
          { id: 'opt_4b', text: '1.375 poin', isCorrect: true },
          { id: 'opt_4c', text: '1.425 poin', isCorrect: false },
          { id: 'opt_4d', text: '1.500 poin', isCorrect: false },
        ],
      },
    ],
  };

  const demoQuiz2: Quiz = {
    id: 'quiz_product_en',
    hostId,
    title: 'Product Architecture & Agile Mastery',
    description: 'Assess engineering and product leadership teams on distributed systems, security, and execution.',
    language: 'en',
    category: 'Product & Engineering',
    answerStyle: 'color_shape',
    status: 'published',
    shuffleQuestions: false,
    shuffleOptions: true,
    createdAt: now,
    updatedAt: now,
    questions: [
      {
        id: 'q_prod_1',
        text: 'Which mechanism ensures a guest player can refresh their browser mid-quiz without losing their score or gaining extra timer seconds?',
        type: 'multiple_choice',
        difficulty: 'medium',
        category: 'Reliability',
        durationSec: 20,
        basePoints: 1000,
        maxSpeedBonus: 500,
        explanation: 'Server-validated session tokens paired with server-authoritative question deadlines allow exact state recovery.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_p1a', text: 'Smart Reconnect with server token hash & fixed deadline', isCorrect: true },
          { id: 'opt_p1b', text: 'Resetting the timer locally in React state', isCorrect: false },
          { id: 'opt_p1c', text: 'Storing raw answer keys in localStorage', isCorrect: false },
          { id: 'opt_p1d', text: 'Using the 6-digit Game PIN as a secret key', isCorrect: false },
        ],
      },
      {
        id: 'q_prod_2',
        text: 'In a team quiz where Team Alpha has 3 members and Team Beta has 6 members, which aggregation prevents larger teams from having an unfair advantage?',
        type: 'multiple_choice',
        difficulty: 'easy',
        category: 'Game Design',
        durationSec: 20,
        basePoints: 1000,
        maxSpeedBonus: 500,
        explanation: 'Average score aggregation normalizes team performance regardless of headcount differences.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_p2a', text: 'Total sum of all member points', isCorrect: false },
          { id: 'opt_p2b', text: 'Average score per team member', isCorrect: true },
          { id: 'opt_p2c', text: 'Highest single member score multiplied by size', isCorrect: false },
          { id: 'opt_p2d', text: 'Random tie-breaker draw', isCorrect: false },
        ],
      },
      {
        id: 'q_prod_3',
        text: 'Answer keys should never be transmitted to guest player clients prior to the question reveal phase.',
        type: 'true_false',
        difficulty: 'easy',
        category: 'Security',
        durationSec: 15,
        basePoints: 800,
        maxSpeedBonus: 400,
        explanation: 'True. Keeping answer keys exclusively on the server until reveal prevents network inspection cheating.',
        source: 'manual',
        approved: true,
        options: [
          { id: 'opt_p3a', text: 'True', isCorrect: true },
          { id: 'opt_p3b', text: 'False', isCorrect: false },
        ],
      },
    ],
  };

  const bankItems: QuestionBankItem[] = [
    {
      ...demoQuiz1.questions[0],
      id: 'qb_1',
      hostId,
      language: 'id',
      usageCount: 4,
      createdAt: now,
    },
    {
      ...demoQuiz1.questions[1],
      id: 'qb_2',
      hostId,
      language: 'id',
      usageCount: 3,
      createdAt: now,
    },
    {
      ...demoQuiz2.questions[0],
      id: 'qb_3',
      hostId,
      language: 'en',
      usageCount: 2,
      createdAt: now,
    },
    {
      id: 'qb_4',
      hostId,
      language: 'id',
      text: 'Dalam format turnamen Knockout dengan 6 peserta, bagaimana sistem menangani jumlah peserta yang bukan kelipatan pangkat dua?',
      type: 'multiple_choice',
      difficulty: 'medium',
      category: 'Turnamen',
      durationSec: 20,
      basePoints: 1000,
      maxSpeedBonus: 500,
      explanation: 'Sistem menggunakan slot BYE sehingga peserta unggulan dapat langsung melaju ke ronde berikutnya tanpa bertanding di ronde pertama.',
      options: [
        { id: 'qb4_a', text: 'Menambahkan slot BYE pada bracket', isCorrect: true },
        { id: 'qb4_b', text: 'Mendiskualifikasi 2 peserta terakhir', isCorrect: false },
        { id: 'qb4_c', text: 'Mengulang registrasi dari awal', isCorrect: false },
        { id: 'qb4_d', text: 'Menggabungkan semua ke satu tim', isCorrect: false },
      ],
      usageCount: 5,
      createdAt: now,
      source: 'question_bank',
      approved: true,
    },
  ];

  // Seed one completed session so Reports & Analytics are immediately rich and inspectable
  const completedSession: GameSession = {
    id: 'sess_seed_report_01',
    pin: '482910',
    quizId: demoQuiz1.id,
    quizTitle: demoQuiz1.title,
    hostId,
    mode: 'individual',
    teamAggregation: 'average',
    answerStyle: 'abcd',
    maxParticipants: 500,
    status: 'finished',
    stateVersion: 14,
    currentQuestionIndex: 3,
    questionOrder: demoQuiz1.questions.map((q) => q.id),
    optionOrders: {},
    leaderboardTopN: 10,
    showLeaderboardOnDisplay: true,
    teams: [],
    createdAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
    finishedAt: new Date(Date.now() - 3600 * 1000 * 4.5).toISOString(),
    participants: [
      {
        id: 'p_seed_1',
        sessionId: 'sess_seed_report_01',
        nickname: 'Nadia Kartika',
        score: 4860,
        correctCount: 4,
        totalResponseMs: 14200,
        streak: 4,
        connected: true,
        reconnectCount: 0,
        joinedAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        lastSeenAt: new Date(Date.now() - 3600 * 1000 * 4.5).toISOString(),
      },
      {
        id: 'p_seed_2',
        sessionId: 'sess_seed_report_01',
        nickname: 'Raka Pratama',
        score: 4120,
        correctCount: 3,
        totalResponseMs: 16800,
        streak: 2,
        connected: true,
        reconnectCount: 1,
        joinedAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        lastSeenAt: new Date(Date.now() - 3600 * 1000 * 4.5).toISOString(),
      },
      {
        id: 'p_seed_3',
        sessionId: 'sess_seed_report_01',
        nickname: 'Siti Aisyah',
        score: 3690,
        correctCount: 3,
        totalResponseMs: 22400,
        streak: 1,
        connected: false,
        reconnectCount: 2,
        joinedAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        lastSeenAt: new Date(Date.now() - 3600 * 1000 * 4.6).toISOString(),
      },
      {
        id: 'p_seed_4',
        sessionId: 'sess_seed_report_01',
        nickname: 'Dimas Wijaya',
        score: 2450,
        correctCount: 2,
        totalResponseMs: 25100,
        streak: 1,
        connected: true,
        reconnectCount: 0,
        joinedAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        lastSeenAt: new Date(Date.now() - 3600 * 1000 * 4.5).toISOString(),
      },
    ],
    answers: [
      { id: 'ans_s1', sessionId: 'sess_seed_report_01', participantId: 'p_seed_1', questionId: 'q_sci_1', optionId: 'opt_1a', isCorrect: true, pointsAwarded: 1400, responseMs: 4000, answeredAt: now },
      { id: 'ans_s2', sessionId: 'sess_seed_report_01', participantId: 'p_seed_1', questionId: 'q_sci_2', optionId: 'opt_2b', isCorrect: true, pointsAwarded: 1380, responseMs: 4800, answeredAt: now },
      { id: 'ans_s3', sessionId: 'sess_seed_report_01', participantId: 'p_seed_1', questionId: 'q_sci_3', optionId: 'opt_3b', isCorrect: true, pointsAwarded: 1120, responseMs: 3000, answeredAt: now },
      { id: 'ans_s4', sessionId: 'sess_seed_report_01', participantId: 'p_seed_1', questionId: 'q_sci_4', optionId: 'opt_4b', isCorrect: true, pointsAwarded: 960, responseMs: 2400, answeredAt: now },
      { id: 'ans_s5', sessionId: 'sess_seed_report_01', participantId: 'p_seed_2', questionId: 'q_sci_1', optionId: 'opt_1a', isCorrect: true, pointsAwarded: 1350, responseMs: 6000, answeredAt: now },
      { id: 'ans_s6', sessionId: 'sess_seed_report_01', participantId: 'p_seed_2', questionId: 'q_sci_2', optionId: 'opt_2b', isCorrect: true, pointsAwarded: 1320, responseMs: 7200, answeredAt: now },
      { id: 'ans_s7', sessionId: 'sess_seed_report_01', participantId: 'p_seed_2', questionId: 'q_sci_3', optionId: 'opt_3b', isCorrect: true, pointsAwarded: 1450, responseMs: 3600, answeredAt: now },
      { id: 'ans_s8', sessionId: 'sess_seed_report_01', participantId: 'p_seed_2', questionId: 'q_sci_4', optionId: 'opt_4a', isCorrect: false, pointsAwarded: 0, responseMs: 8100, answeredAt: now },
      { id: 'ans_s9', sessionId: 'sess_seed_report_01', participantId: 'p_seed_3', questionId: 'q_sci_1', optionId: 'opt_1a', isCorrect: true, pointsAwarded: 1290, responseMs: 8400, answeredAt: now },
      { id: 'ans_s10', sessionId: 'sess_seed_report_01', participantId: 'p_seed_3', questionId: 'q_sci_2', optionId: 'opt_2a', isCorrect: false, pointsAwarded: 0, responseMs: 9200, answeredAt: now },
      { id: 'ans_s11', sessionId: 'sess_seed_report_01', participantId: 'p_seed_3', questionId: 'q_sci_3', optionId: 'opt_3b', isCorrect: true, pointsAwarded: 1180, responseMs: 4800, answeredAt: now },
      { id: 'ans_s12', sessionId: 'sess_seed_report_01', participantId: 'p_seed_3', questionId: 'q_sci_4', optionId: 'opt_4b', isCorrect: true, pointsAwarded: 1220, responseMs: 9500, answeredAt: now },
      { id: 'ans_s13', sessionId: 'sess_seed_report_01', participantId: 'p_seed_4', questionId: 'q_sci_1', optionId: 'opt_1b', isCorrect: false, pointsAwarded: 0, responseMs: 11000, answeredAt: now },
      { id: 'ans_s14', sessionId: 'sess_seed_report_01', participantId: 'p_seed_4', questionId: 'q_sci_2', optionId: 'opt_2b', isCorrect: true, pointsAwarded: 1250, responseMs: 9000, answeredAt: now },
      { id: 'ans_s15', sessionId: 'sess_seed_report_01', participantId: 'p_seed_4', questionId: 'q_sci_3', optionId: 'opt_3b', isCorrect: true, pointsAwarded: 1200, responseMs: 5100, answeredAt: now },
      { id: 'ans_s16', sessionId: 'sess_seed_report_01', participantId: 'p_seed_4', questionId: 'q_sci_4', optionId: 'opt_4c', isCorrect: false, pointsAwarded: 0, responseMs: 14000, answeredAt: now },
    ],
    events: [
      { id: 'ev_1', sessionId: 'sess_seed_report_01', type: 'GAME_CREATED', actor: 'host@quizverse.app', detail: 'Sesi dibuat dengan PIN 482910', timestamp: new Date(Date.now() - 3600 * 1000 * 5).toISOString() },
      { id: 'ev_2', sessionId: 'sess_seed_report_01', type: 'PLAYER_RECONNECT', actor: 'Raka Pratama', detail: 'Smart Reconnect berhasil memulihkan sesi', timestamp: new Date(Date.now() - 3600 * 1000 * 4.7).toISOString() },
      { id: 'ev_3', sessionId: 'sess_seed_report_01', type: 'GAME_FINISHED', actor: 'host@quizverse.app', detail: 'Sesi selesai dengan 4 peserta', timestamp: new Date(Date.now() - 3600 * 1000 * 4.5).toISOString() },
    ],
  };

  const seedTournament: Tournament = {
    id: 'tour_nasional_2026',
    hostId,
    title: 'Olimpiade Sains Digital 2026',
    description: 'Turnamen dua tahap: Kualifikasi massal memilih Top 4 menuju Grand Final.',
    format: 'qualification',
    scorePolicy: 'cumulative',
    tieBreakerRule: 'score_correct_time',
    status: 'active',
    roster: [
      { id: 'p_seed_1', nickname: 'Nadia Kartika' },
      { id: 'p_seed_2', nickname: 'Raka Pratama' },
      { id: 'p_seed_3', nickname: 'Siti Aisyah' },
      { id: 'p_seed_4', nickname: 'Dimas Wijaya' },
      { id: 'p_seed_5', nickname: 'Budi Santoso' },
      { id: 'p_seed_6', nickname: 'Clara Gunawan' },
    ],
    rounds: [
      {
        id: 'round_q1',
        roundNumber: 1,
        name: 'Babak Kualifikasi Utama',
        quizId: demoQuiz1.id,
        gameSessionId: completedSession.id,
        advanceCount: 3,
        groupSize: 6,
        status: 'pending',
        groups: [],
        advancements: [],
      },
      {
        id: 'round_final',
        roundNumber: 2,
        name: 'Grand Final Podium',
        quizId: demoQuiz2.id,
        advanceCount: 3,
        groupSize: 3,
        status: 'pending',
        groups: [],
        advancements: [],
      },
    ],
    createdAt: now,
  };

  return {
    plans: DEFAULT_PLANS,
    users: [
      {
        id: hostId,
        email: 'host@quizverse.app',
        name: 'Arif Rahman (Host)',
        organization: 'Quizverse Studio Demo',
        role: 'host',
        plan: 'pro',
        aiUsageThisMonth: 2,
        passwordHash: hashPassword('quizverse2026'),
        createdAt: now,
      },
      {
        id: adminId,
        email: 'admin@quizverse.app',
        name: 'Super Admin',
        organization: 'Quizverse Platform Ops',
        role: 'super_admin',
        plan: 'organization',
        aiUsageThisMonth: 0,
        passwordHash: hashPassword('admin2026'),
        createdAt: now,
      },
    ],
    quizzes: [demoQuiz1, demoQuiz2],
    questionBank: bankItems,
    gameSessions: [completedSession],
    participantTokens: [],
    tournaments: [seedTournament],
    documents: [],
    aiGenerations: [],
    auditLogs: [
      {
        id: 'audit_init',
        actorId: adminId,
        actorEmail: 'admin@quizverse.app',
        action: 'PLATFORM_INITIALIZED',
        target: 'QUIZVERSE Baseline v1.1',
        timestamp: now,
      },
    ],
  };
}

function getSupabaseConfig(): { url: string; serviceKey: string } | null {
  dotenv.config({ override: true, quiet: true });
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!url || !serviceKey || serviceKey.startsWith('PASTE_') || serviceKey.startsWith('MY_')) {
    return null;
  }
  return { url, serviceKey };
}

class JsonStore {
  private data: DatabaseSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  private supabaseSyncTimer: NodeJS.Timeout | null = null;
  private supabaseEnabled = false;

  constructor() {
    if (process.env.VERCEL !== '1') {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        try {
          const raw = fs.readFileSync(DB_FILE, 'utf-8');
          const parsed = JSON.parse(raw) as DatabaseSchema;
          this.data = {
            ...createSeedDatabase(),
            ...parsed,
            plans: parsed.plans || DEFAULT_PLANS,
          };
          return;
        } catch {
          // fall through to seed
        }
      }
    }
    this.data = createSeedDatabase();
    this.flushLocalOnly();
  }

  /** Hydrate persistent state from Supabase Postgres on server startup (if configured) */
  async init(): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg) {
      console.log('Storage mode: Local JSON (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for Supabase Postgres)');
      return;
    }

    try {
      const resp = await fetch(
        `${cfg.url}/rest/v1/quizverse_state?id=eq.main&select=payload`,
        {
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
          },
        }
      );

      if (!resp.ok) {
        console.error(`Supabase init load failed (${resp.status}):`, await resp.text());
        return;
      }

      const rows = (await resp.json()) as Array<{ payload?: Partial<DatabaseSchema> }>;
      this.supabaseEnabled = true;

      if (rows.length > 0 && rows[0]?.payload) {
        const remote = rows[0].payload;
        this.data = {
          ...createSeedDatabase(),
          ...remote,
          plans: remote.plans || DEFAULT_PLANS,
        };
        this.flushLocalOnly();
        console.log(`Storage mode: Supabase Postgres connected (${cfg.url}) — state loaded`);
      } else {
        // First run: seed Supabase with current local/seed state
        await this.pushToSupabaseNow();
        console.log(`Storage mode: Supabase Postgres connected (${cfg.url}) — initial state seeded`);
      }
    } catch (err) {
      console.error('Supabase init error (falling back to local JSON):', err);
    }
  }

  /** Reload latest state from Supabase before handling a serverless request */
  async ensureFreshFromSupabase(): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    try {
      const resp = await fetch(
        `${cfg.url}/rest/v1/quizverse_state?id=eq.main&select=payload`,
        {
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
          },
        }
      );
      if (!resp.ok) return;
      const rows = (await resp.json()) as Array<{ payload?: Partial<DatabaseSchema> }>;
      this.supabaseEnabled = true;
      if (rows.length > 0 && rows[0]?.payload) {
        const remote = rows[0].payload;
        this.data = {
          ...createSeedDatabase(),
          ...remote,
          plans: remote.plans || DEFAULT_PLANS,
        };
      }
    } catch {
      // keep current in-memory state on transient error
    }
  }

  /** Immediately flush current state to Supabase (awaited in serverless environments) */
  async flushSupabaseNow(): Promise<void> {
    if (this.supabaseSyncTimer) {
      clearTimeout(this.supabaseSyncTimer);
      this.supabaseSyncTimer = null;
    }
    await this.pushToSupabaseNow();
  }

  private async pushToSupabaseNow(): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    try {
      const resp = await fetch(`${cfg.url}/rest/v1/quizverse_state?on_conflict=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: 'main',
          payload: this.data,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!resp.ok) {
        console.error(`Supabase sync failed (${resp.status}):`, await resp.text());
      }
    } catch (err) {
      console.error('Supabase sync network error:', err);
    }
  }

  get db(): DatabaseSchema {
    return this.data;
  }

  isSupabaseConnected(): boolean {
    return this.supabaseEnabled;
  }

  save(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.flushLocalOnly();
    }, 100);

    if (this.supabaseEnabled || getSupabaseConfig()) {
      this.supabaseEnabled = true;
      if (this.supabaseSyncTimer) {
        clearTimeout(this.supabaseSyncTimer);
      }
      this.supabaseSyncTimer = setTimeout(() => {
        void this.pushToSupabaseNow();
      }, 450);
    }
  }

  flushSync(): void {
    this.flushLocalOnly();
    if (this.supabaseEnabled) {
      void this.pushToSupabaseNow();
    }
  }

  private flushLocalOnly(): void {
    if (process.env.VERCEL === '1') return;
    try {
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  sanitizeUser(u: StoredHostUser): HostUser {
    const { passwordHash: _omit, ...rest } = u;
    return rest;
  }

  addAuditLog(actorId: string, actorEmail: string, action: string, target: string): void {
    this.data.auditLogs.unshift({
      id: `audit_${crypto.randomBytes(6).toString('hex')}`,
      actorId,
      actorEmail,
      action,
      target,
      timestamp: new Date().toISOString(),
    });
    if (this.data.auditLogs.length > 200) {
      this.data.auditLogs.length = 200;
    }
    this.save();
  }
}

export const store = new JsonStore();
