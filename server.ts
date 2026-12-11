import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import type {
  DifficultyLevel,
  GameMode,
  LanguageCode,
  PlanTier,
  Question,
  QuestionBankItem,
  QuestionType,
  Quiz,
  TeamAggregation,
} from './src/types/quizverse.ts';
import { gameEngine, signHostToken, verifyHostToken } from './server/gameEngine.ts';
import {
  generateQuizFromDocument,
  generateQuizFromTopic,
  generateVariationsFromBank,
} from './server/gemini.ts';
import { hashPassword, store, verifyPassword, type StoredHostUser } from './server/store.ts';
import { advanceTournamentRound, createTournament } from './server/tournamentEngine.ts';

const PORT = 3000;

interface AuthedRequest extends Request {
  user?: StoredHostUser;
}

// Simple in-memory sliding-window rate limiter per IP + route bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(bucket: string, maxReq: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${bucket}:${req.ip || 'local'}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || entry.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxReq) {
      res.status(429).json({ error: 'Terlalu banyak permintaan. Coba beberapa detik lagi.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const verified = verifyHostToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const user = store.db.users.find((u) => u.id === verified.userId);
  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin access required.' });
    return;
  }
  next();
}

function validateQuizPublishable(quiz: Quiz): string | null {
  if (!quiz.title.trim()) return 'Judul kuis tidak boleh kosong.';
  if (quiz.questions.length === 0) return 'Kuis harus memiliki minimal 1 pertanyaan untuk dipublikasikan.';
  for (let i = 0; i < quiz.questions.length; i++) {
    const q = quiz.questions[i];
    if (!q.text.trim()) return `Pertanyaan #${i + 1} teksnya kosong.`;
    if (q.options.length < 2) return `Pertanyaan #${i + 1} minimal harus memiliki 2 opsi jawaban.`;
    const correctCount = q.options.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      return `Pertanyaan #${i + 1} harus memiliki tepat 1 jawaban benar (saat ini ${correctCount}).`;
    }
    if (q.options.some((o) => !o.text.trim())) {
      return `Pertanyaan #${i + 1} memiliki opsi jawaban yang kosong.`;
    }
  }
  return null;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function bootstrapServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  const server = http.createServer(app);
  gameEngine.attach(server);

  // ==========================================
  // AUTH & ACCOUNT ROUTES
  // ==========================================
  app.post('/api/auth/register', rateLimit('auth', 20, 60_000), (req: Request, res: Response) => {
    const { email, password, name, organization } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      res.status(400).json({ error: 'Nama, email, dan password wajib diisi.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || password.length < 6) {
      res.status(400).json({ error: 'Email tidak valid atau password minimal 6 karakter.' });
      return;
    }
    if (store.db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Email sudah terdaftar.' });
      return;
    }

    const user: StoredHostUser = {
      id: `host_${crypto.randomBytes(6).toString('hex')}`,
      email: cleanEmail,
      name: name.trim().slice(0, 60),
      organization: typeof organization === 'string' && organization.trim() ? organization.trim().slice(0, 80) : 'Independent Host',
      role: 'host',
      plan: 'free',
      aiUsageThisMonth: 0,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.db.users.push(user);
    store.addAuditLog(user.id, user.email, 'HOST_REGISTERED', user.organization);
    store.save();

    const token = signHostToken(user.id);
    res.json({
      token,
      user: store.sanitizeUser(user),
      entitlements: store.db.plans[user.plan],
    });
  });

  app.post('/api/auth/login', rateLimit('auth', 30, 60_000), (req: Request, res: Response) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email dan password wajib diisi.' });
      return;
    }
    const user = store.db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }
    const token = signHostToken(user.id);
    res.json({
      token,
      user: store.sanitizeUser(user),
      entitlements: store.db.plans[user.plan],
    });
  });

  // One-click demo host sign-in (only works for the seeded demo accounts)
  app.post('/api/auth/demo', rateLimit('auth', 30, 60_000), (req: Request, res: Response) => {
    const role = req.body?.role === 'super_admin' ? 'super_admin' : 'host';
    const user = store.db.users.find((u) =>
      role === 'super_admin' ? u.email === 'admin@quizverse.app' : u.email === 'host@quizverse.app'
    );
    if (!user) {
      res.status(404).json({ error: 'Demo account not found.' });
      return;
    }
    const token = signHostToken(user.id);
    res.json({
      token,
      user: store.sanitizeUser(user),
      entitlements: store.db.plans[user.plan],
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    res.json({
      user: store.sanitizeUser(user),
      entitlements: store.db.plans[user.plan],
    });
  });

  app.get('/api/plans', (_req: Request, res: Response) => {
    res.json({ plans: Object.values(store.db.plans) });
  });

  app.post('/api/subscription/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const tier = req.body?.plan as PlanTier;
    if (!tier || !store.db.plans[tier]) {
      res.status(400).json({ error: 'Paket langganan tidak valid.' });
      return;
    }
    user.plan = tier;
    store.addAuditLog(user.id, user.email, 'PLAN_UPDATED', tier);
    store.save();
    res.json({
      user: store.sanitizeUser(user),
      entitlements: store.db.plans[user.plan],
    });
  });

  // ==========================================
  // DASHBOARD SUMMARY
  // ==========================================
  app.get('/api/dashboard/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const myQuizzes = store.db.quizzes.filter(
      (q) => user.role === 'super_admin' || q.hostId === user.id
    );
    const mySessions = store.db.gameSessions.filter(
      (s) => user.role === 'super_admin' || s.hostId === user.id
    );
    const myTournaments = store.db.tournaments.filter(
      (t) => user.role === 'super_admin' || t.hostId === user.id
    );
    const totalParticipants = mySessions.reduce((acc, s) => acc + s.participants.length, 0);

    res.json({
      stats: {
        totalQuizzes: myQuizzes.length,
        publishedQuizzes: myQuizzes.filter((q) => q.status === 'published').length,
        totalGames: mySessions.length,
        activeGames: mySessions.filter((s) => s.status !== 'finished' && s.status !== 'cancelled').length,
        totalParticipants,
        activeTournaments: myTournaments.filter((t) => t.status === 'active').length,
        aiUsageThisMonth: user.aiUsageThisMonth,
        aiLimit: store.db.plans[user.plan].aiGenerationsPerMonth,
      },
      recentSessions: mySessions.slice(0, 6).map((s) => ({
        id: s.id,
        pin: s.pin,
        quizTitle: s.quizTitle,
        mode: s.mode,
        status: s.status,
        participantCount: s.participants.length,
        createdAt: s.createdAt,
        finishedAt: s.finishedAt,
      })),
    });
  });

  // ==========================================
  // QUIZ CRUD & BUILDER
  // ==========================================
  app.get('/api/quizzes', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const quizzes = store.db.quizzes.filter(
      (q) => user.role === 'super_admin' || q.hostId === user.id
    );
    res.json({ quizzes });
  });

  app.post('/api/quizzes', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const now = new Date().toISOString();
    const quiz: Quiz = {
      id: `quiz_${crypto.randomBytes(6).toString('hex')}`,
      hostId: user.id,
      title: String(body.title || 'Kuis Baru').trim().slice(0, 140),
      description: String(body.description || '').trim().slice(0, 500),
      language: body.language === 'en' ? 'en' : 'id',
      category: String(body.category || 'Umum').trim().slice(0, 60),
      answerStyle: body.answerStyle === 'color_shape' ? 'color_shape' : 'abcd',
      status: body.status === 'published' ? 'published' : 'draft',
      shuffleQuestions: Boolean(body.shuffleQuestions),
      shuffleOptions: Boolean(body.shuffleOptions),
      questions: Array.isArray(body.questions) ? body.questions : [],
      createdAt: now,
      updatedAt: now,
    };

    if (quiz.status === 'published') {
      const err = validateQuizPublishable(quiz);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
    }

    store.db.quizzes.unshift(quiz);
    store.addAuditLog(user.id, user.email, 'QUIZ_CREATED', quiz.title);
    store.save();
    res.status(201).json({ quiz });
  });

  app.put('/api/quizzes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const quiz = store.db.quizzes.find((q) => q.id === req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
      return;
    }
    if (quiz.hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const body = req.body || {};
    const updated: Quiz = {
      ...quiz,
      title: body.title !== undefined ? String(body.title).trim().slice(0, 140) : quiz.title,
      description: body.description !== undefined ? String(body.description).trim().slice(0, 500) : quiz.description,
      language: body.language === 'en' || body.language === 'id' ? body.language : quiz.language,
      category: body.category !== undefined ? String(body.category).trim().slice(0, 60) : quiz.category,
      answerStyle: body.answerStyle === 'color_shape' || body.answerStyle === 'abcd' ? body.answerStyle : quiz.answerStyle,
      status: body.status === 'published' || body.status === 'archived' || body.status === 'draft' ? body.status : quiz.status,
      shuffleQuestions: body.shuffleQuestions !== undefined ? Boolean(body.shuffleQuestions) : quiz.shuffleQuestions,
      shuffleOptions: body.shuffleOptions !== undefined ? Boolean(body.shuffleOptions) : quiz.shuffleOptions,
      questions: Array.isArray(body.questions) ? body.questions : quiz.questions,
      updatedAt: new Date().toISOString(),
    };

    if (updated.status === 'published') {
      const err = validateQuizPublishable(updated);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
    }

    const idx = store.db.quizzes.findIndex((q) => q.id === quiz.id);
    store.db.quizzes[idx] = updated;
    store.save();
    res.json({ quiz: updated });
  });

  app.post('/api/quizzes/:id/duplicate', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const source = store.db.quizzes.find((q) => q.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
      return;
    }
    if (source.hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const now = new Date().toISOString();
    const copy: Quiz = {
      ...JSON.parse(JSON.stringify(source)),
      id: `quiz_${crypto.randomBytes(6).toString('hex')}`,
      hostId: user.id,
      title: `${source.title} (Salinan)`,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    store.db.quizzes.unshift(copy);
    store.save();
    res.status(201).json({ quiz: copy });
  });

  app.delete('/api/quizzes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const idx = store.db.quizzes.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
      return;
    }
    if (store.db.quizzes[idx].hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    store.db.quizzes.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  // ==========================================
  // QUESTION BANK & DOCUMENTS
  // ==========================================
  app.get('/api/question-bank', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const items = store.db.questionBank.filter(
      (item) => user.role === 'super_admin' || item.hostId === user.id
    );
    res.json({ items });
  });

  app.post('/api/question-bank', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    const questionsInput = Array.isArray(body.questions) ? body.questions : [body];
    const added: QuestionBankItem[] = [];

    for (const q of questionsInput) {
      if (!q?.text || !Array.isArray(q.options) || q.options.length < 2) continue;
      const item: QuestionBankItem = {
        id: `qb_${crypto.randomBytes(5).toString('hex')}`,
        hostId: user.id,
        language: body.language === 'en' ? 'en' : 'id',
        text: String(q.text).trim(),
        type: q.type === 'true_false' ? 'true_false' : 'multiple_choice',
        difficulty: (['easy', 'medium', 'hard', 'expert'].includes(q.difficulty) ? q.difficulty : 'medium') as DifficultyLevel,
        category: String(q.category || 'Umum').trim(),
        durationSec: Number(q.durationSec) || 20,
        basePoints: Number(q.basePoints) || 1000,
        maxSpeedBonus: Number(q.maxSpeedBonus) || 500,
        explanation: String(q.explanation || ''),
        options: q.options,
        aiQc: q.aiQc,
        approved: true,
        source: q.source || 'question_bank',
        usageCount: 0,
        createdAt: new Date().toISOString(),
      };
      store.db.questionBank.unshift(item);
      added.push(item);
    }

    store.save();
    res.status(201).json({ added });
  });

  app.delete('/api/question-bank/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const idx = store.db.questionBank.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item tidak ditemukan.' });
      return;
    }
    if (store.db.questionBank[idx].hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    store.db.questionBank.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/documents', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const documents = store.db.documents.filter(
      (d) => user.role === 'super_admin' || d.hostId === user.id
    );
    res.json({ documents });
  });

  // ==========================================
  // AI QUIZ STUDIO (GEMINI 4 HYDROGEN)
  // ==========================================
  app.post('/api/ai/generate-topic', requireAuth, rateLimit('ai', 15, 60_000), async (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({
        error: `Kuota AI bulan ini (${entitlements.aiGenerationsPerMonth}) telah tercapai. Upgrade paket untuk kuota lebih besar.`,
      });
      return;
    }

    const {
      topic,
      language = 'id',
      count = 5,
      difficulty = 'medium',
      questionType = 'multiple_choice',
      optionCount = 4,
      durationSec = 20,
      basePoints = 1000,
      maxSpeedBonus = 500,
    } = req.body || {};

    if (typeof topic !== 'string' || topic.trim().length < 3) {
      res.status(400).json({ error: 'Topik minimal 3 karakter.' });
      return;
    }
    const clampedCount = Math.max(1, Math.min(entitlements.maxQuestionsPerAiRequest, Number(count) || 5));

    try {
      const questions = await generateQuizFromTopic({
        topic: topic.trim(),
        language: language === 'en' ? 'en' : 'id',
        count: clampedCount,
        difficulty: difficulty as DifficultyLevel,
        questionType: questionType as QuestionType | 'mixed',
        optionCount: Math.max(2, Math.min(5, Number(optionCount) || 4)),
        durationSec: Math.max(5, Math.min(120, Number(durationSec) || 20)),
        basePoints: Math.max(100, Number(basePoints) || 1000),
        maxSpeedBonus: Math.max(0, Number(maxSpeedBonus) || 500),
      });

      user.aiUsageThisMonth += 1;
      store.db.aiGenerations.unshift({
        id: `aigen_${crypto.randomBytes(5).toString('hex')}`,
        hostId: user.id,
        mode: 'topic',
        promptSummary: topic.trim().slice(0, 120),
        language: language === 'en' ? 'en' : 'id',
        difficulty: difficulty as DifficultyLevel,
        requestedCount: clampedCount,
        generatedCount: questions.length,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();

      res.json({ questions, aiUsageThisMonth: user.aiUsageThisMonth });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memproses AI Topic Generator.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/generate-document', requireAuth, rateLimit('ai', 10, 60_000), async (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    if (!entitlements.documentAiEnabled) {
      res.status(403).json({ error: 'Document AI tidak tersedia di paket Anda.' });
      return;
    }
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({
        error: `Kuota AI bulan ini (${entitlements.aiGenerationsPerMonth}) telah tercapai.`,
      });
      return;
    }

    const {
      filename = 'material.txt',
      mimeType = 'text/plain',
      base64Data,
      rawText,
      language = 'id',
      count = 5,
      difficulty = 'medium',
      questionType = 'multiple_choice',
      optionCount = 4,
      durationSec = 20,
      basePoints = 1000,
      maxSpeedBonus = 500,
    } = req.body || {};

    const clampedCount = Math.max(1, Math.min(entitlements.maxQuestionsPerAiRequest, Number(count) || 5));

    try {
      const result = await generateQuizFromDocument({
        filename: String(filename),
        mimeType: String(mimeType),
        base64Data: typeof base64Data === 'string' ? base64Data : undefined,
        rawText: typeof rawText === 'string' ? rawText : undefined,
        language: language === 'en' ? 'en' : 'id',
        count: clampedCount,
        difficulty: difficulty as DifficultyLevel,
        questionType: questionType as QuestionType | 'mixed',
        optionCount: Math.max(2, Math.min(5, Number(optionCount) || 4)),
        durationSec: Math.max(5, Math.min(120, Number(durationSec) || 20)),
        basePoints: Math.max(100, Number(basePoints) || 1000),
        maxSpeedBonus: Math.max(0, Number(maxSpeedBonus) || 500),
      });

      user.aiUsageThisMonth += 1;
      store.db.documents.unshift({
        id: `doc_${crypto.randomBytes(5).toString('hex')}`,
        hostId: user.id,
        filename: String(filename).slice(0, 120),
        mimeType: String(mimeType),
        sizeBytes: base64Data ? Math.round(base64Data.length * 0.75) : (rawText?.length || 0),
        extractedPreview: result.extractedPreview,
        wordCount: result.wordCount,
        generatedQuestionCount: result.questions.length,
        createdAt: new Date().toISOString(),
      });
      store.db.aiGenerations.unshift({
        id: `aigen_${crypto.randomBytes(5).toString('hex')}`,
        hostId: user.id,
        mode: 'document',
        promptSummary: String(filename).slice(0, 120),
        language: language === 'en' ? 'en' : 'id',
        difficulty: difficulty as DifficultyLevel,
        requestedCount: clampedCount,
        generatedCount: result.questions.length,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();

      res.json({
        questions: result.questions,
        extractedPreview: result.extractedPreview,
        aiUsageThisMonth: user.aiUsageThisMonth,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memproses dokumen AI.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/generate-bank-variations', requireAuth, rateLimit('ai', 15, 60_000), async (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({ error: 'Kuota AI bulan ini telah tercapai.' });
      return;
    }

    const {
      itemIds,
      language = 'id',
      count = 5,
      difficulty = 'medium',
      optionCount = 4,
      durationSec = 20,
      basePoints = 1000,
      maxSpeedBonus = 500,
    } = req.body || {};

    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 soal dari Question Bank.' });
      return;
    }

    const sourceItems = store.db.questionBank.filter(
      (i) => itemIds.includes(i.id) && (user.role === 'super_admin' || i.hostId === user.id)
    );
    if (sourceItems.length === 0) {
      res.status(404).json({ error: 'Soal bank tidak ditemukan.' });
      return;
    }

    const clampedCount = Math.max(1, Math.min(entitlements.maxQuestionsPerAiRequest, Number(count) || 5));

    try {
      const questions = await generateVariationsFromBank({
        sourceItems,
        language: language === 'en' ? 'en' : 'id',
        count: clampedCount,
        difficulty: difficulty as DifficultyLevel,
        optionCount: Math.max(2, Math.min(5, Number(optionCount) || 4)),
        durationSec: Math.max(5, Math.min(120, Number(durationSec) || 20)),
        basePoints: Math.max(100, Number(basePoints) || 1000),
        maxSpeedBonus: Math.max(0, Number(maxSpeedBonus) || 500),
      });

      user.aiUsageThisMonth += 1;
      store.db.aiGenerations.unshift({
        id: `aigen_${crypto.randomBytes(5).toString('hex')}`,
        hostId: user.id,
        mode: 'question_bank',
        promptSummary: `${sourceItems.length} bank seeds`,
        language: language === 'en' ? 'en' : 'id',
        difficulty: difficulty as DifficultyLevel,
        requestedCount: clampedCount,
        generatedCount: questions.length,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();
      res.json({ questions, aiUsageThisMonth: user.aiUsageThisMonth });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membuat variasi dari Question Bank.';
      res.status(502).json({ error: message });
    }
  });

  // ==========================================
  // LIVE GAME ENGINE (HOST CONTROLS + QR)
  // ==========================================
  app.get('/api/games', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const sessions = store.db.gameSessions
      .filter((s) => user.role === 'super_admin' || s.hostId === user.id)
      .map((s) => ({
        id: s.id,
        pin: s.pin,
        quizId: s.quizId,
        quizTitle: s.quizTitle,
        mode: s.mode,
        answerStyle: s.answerStyle,
        status: s.status,
        participantCount: s.participants.length,
        connectedCount: s.participants.filter((p) => p.connected).length,
        currentQuestionIndex: s.currentQuestionIndex,
        totalQuestions: s.questionOrder.length,
        createdAt: s.createdAt,
        finishedAt: s.finishedAt,
      }));
    res.json({ sessions });
  });

  app.post('/api/games', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    const body = req.body || {};
    const quiz = store.db.quizzes.find((q) => q.id === body.quizId);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
      return;
    }
    if (quiz.hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    if (quiz.questions.length === 0) {
      res.status(400).json({ error: 'Quiz belum memiliki pertanyaan.' });
      return;
    }

    const mode: GameMode =
      body.mode === 'team' || body.mode === 'tournament' ? body.mode : 'individual';
    const teamAggregation: TeamAggregation =
      body.teamAggregation === 'total' ? 'total' : 'average';

    const session = gameEngine.createGame({
      hostId: user.id,
      quizId: quiz.id,
      mode,
      teamAggregation,
      answerStyle: body.answerStyle === 'color_shape' ? 'color_shape' : body.answerStyle === 'abcd' ? 'abcd' : quiz.answerStyle,
      leaderboardTopN: Number(body.leaderboardTopN) || 10,
      maxParticipants: entitlements.maxParticipantsPerGame,
      teamNames: Array.isArray(body.teamNames) ? body.teamNames : undefined,
      tournamentId: typeof body.tournamentId === 'string' ? body.tournamentId : undefined,
      tournamentRoundId: typeof body.tournamentRoundId === 'string' ? body.tournamentRoundId : undefined,
    });

    // If linked to a tournament round, bind session ID
    if (session.tournamentId && session.tournamentRoundId) {
      const t = store.db.tournaments.find((item) => item.id === session.tournamentId);
      const r = t?.rounds.find((rnd) => rnd.id === session.tournamentRoundId);
      if (r) {
        r.gameSessionId = session.id;
        r.status = 'active';
        store.save();
      }
    }

    store.addAuditLog(user.id, user.email, 'GAME_CREATED', `PIN ${session.pin} (${quiz.title})`);
    res.status(201).json({
      session: gameEngine.buildSafeStatePayload(session, 'host'),
    });
  });

  app.get('/api/games/:id/host-state', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const session = store.db.gameSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (session.hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
  });

  app.get('/api/games/qr/:pin', async (req: Request, res: Response) => {
    const pin = String(req.params.pin || '').trim();
    const origin =
      (req.headers.origin as string) ||
      `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const joinUrl = `${origin}/?pin=${encodeURIComponent(pin)}`;
    try {
      const svg = await QRCode.toString(joinUrl, {
        type: 'svg',
        margin: 1,
        width: 240,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      res.json({ joinUrl, svg });
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  app.post('/api/games/:id/start', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.startGame(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memulai game.' });
    }
  });

  app.post('/api/games/:id/reveal', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.revealQuestion(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membuka jawaban.' });
    }
  });

  app.post('/api/games/:id/leaderboard', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.showLeaderboardPhase(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menampilkan leaderboard.' });
    }
  });

  app.post('/api/games/:id/next', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.nextQuestion(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal lanjut soal.' });
    }
  });

  app.post('/api/games/:id/pause', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.pauseGame(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal pause.' });
    }
  });

  app.post('/api/games/:id/resume', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.resumeGame(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal resume.' });
    }
  });

  app.post('/api/games/:id/finish', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.finishGame(req.params.id, req.user!.id);
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyelesaikan game.' });
    }
  });

  app.patch('/api/games/:id/display-settings', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.updateDisplaySettings(req.params.id, req.user!.id, req.body || {});
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal update tampilan.' });
    }
  });

  // Host-controlled Presentation Display snapshot endpoint (no answer key leaked before reveal)
  app.get('/api/display/:pin', (req: Request, res: Response) => {
    const session = store.db.gameSessions.find((s) => s.pin === String(req.params.pin || '').trim());
    if (!session) {
      res.status(404).json({ error: 'PIN sesi tidak ditemukan.' });
      return;
    }
    res.json({ state: gameEngine.buildSafeStatePayload(session, 'display') });
  });

  // ==========================================
  // GUEST PLAYER JOIN, RECONNECT, STATE, SUBMIT
  // ==========================================
  app.post('/api/games/join', rateLimit('join', 40, 60_000), (req: Request, res: Response) => {
    const { pin, nickname, teamId } = req.body || {};
    if (typeof pin !== 'string' || typeof nickname !== 'string') {
      res.status(400).json({ error: 'PIN dan nickname wajib diisi.' });
      return;
    }
    try {
      const result = gameEngine.joinGame(pin, nickname, typeof teamId === 'string' ? teamId : undefined);
      res.json({
        sessionToken: result.sessionToken,
        participantId: result.participant.id,
        state: gameEngine.buildSafeStatePayload(result.session, 'player', result.participant.id),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal bergabung ke sesi.' });
    }
  });

  app.post('/api/games/reconnect', rateLimit('reconnect', 60, 60_000), (req: Request, res: Response) => {
    const { pin, sessionToken } = req.body || {};
    if (typeof pin !== 'string' || typeof sessionToken !== 'string') {
      res.status(400).json({ error: 'PIN dan sessionToken dibutuhkan untuk Smart Reconnect.' });
      return;
    }
    try {
      const result = gameEngine.reconnectPlayer(pin, sessionToken);
      res.json({
        participantId: result.participant.id,
        state: result.state,
      });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Reconnect gagal.' });
    }
  });

  app.post('/api/games/answer', rateLimit('answer', 120, 60_000), (req: Request, res: Response) => {
    const { pin, sessionToken, questionId, optionId } = req.body || {};
    if (
      typeof pin !== 'string' ||
      typeof sessionToken !== 'string' ||
      typeof questionId !== 'string' ||
      typeof optionId !== 'string'
    ) {
      res.status(400).json({ error: 'Payload jawaban tidak lengkap.' });
      return;
    }
    try {
      const result = gameEngine.submitAnswer({
        pin,
        rawToken: sessionToken,
        questionId,
        optionId,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan jawaban.' });
    }
  });

  // ==========================================
  // TOURNAMENT ENGINE
  // ==========================================
  app.get('/api/tournaments', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const tournaments = store.db.tournaments.filter(
      (t) => user.role === 'super_admin' || t.hostId === user.id
    );
    res.json({ tournaments });
  });

  app.post('/api/tournaments', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const body = req.body || {};
    if (!body.title || !Array.isArray(body.rounds) || body.rounds.length === 0) {
      res.status(400).json({ error: 'Judul turnamen dan minimal 1 ronde wajib diisi.' });
      return;
    }
    const tournament = createTournament({
      hostId: user.id,
      title: String(body.title),
      description: String(body.description || ''),
      format: body.format === 'knockout' ? 'knockout' : 'qualification',
      scorePolicy: body.scorePolicy === 'reset' ? 'reset' : 'cumulative',
      tieBreakerRule: body.tieBreakerRule === 'shared_rank' ? 'shared_rank' : 'score_correct_time',
      rosterNicknames: Array.isArray(body.rosterNicknames) ? body.rosterNicknames : [],
      rounds: body.rounds,
    });
    store.addAuditLog(user.id, user.email, 'TOURNAMENT_CREATED', tournament.title);
    res.status(201).json({ tournament });
  });

  app.post('/api/tournaments/:id/rounds/:roundId/advance', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const tournament = advanceTournamentRound({
        tournamentId: req.params.id,
        roundId: req.params.roundId,
        hostId: req.user!.id,
      });
      res.json({ tournament });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memproses advancement.' });
    }
  });

  // ==========================================
  // ANALYTICS & REPORTS + EXPORT
  // ==========================================
  app.get('/api/reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const sessions = store.db.gameSessions.filter(
      (s) => user.role === 'super_admin' || s.hostId === user.id
    );
    const reports = sessions.map((s) => gameEngine.buildAnalyticsReport(s.id));
    res.json({ reports });
  });

  app.get('/api/reports/:sessionId/export', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    if (!entitlements.exportEnabled) {
      res.status(403).json({ error: 'Export tidak aktif di paket Anda.' });
      return;
    }
    const session = store.db.gameSessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (session.hostId !== user.id && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const report = gameEngine.buildAnalyticsReport(session.id);
    const format = req.query.format === 'json' ? 'json' : 'csv';
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="quizverse-report-${session.pin}.json"`);
      res.send(JSON.stringify(report, null, 2));
      return;
    }

    const rows: string[] = [];
    rows.push(['Rank', 'Nickname', 'Team', 'Score', 'Correct Answers', 'Total Response (ms)', 'Streak'].map(escapeCsvCell).join(','));
    for (const entry of report.leaderboard) {
      rows.push(
        [
          entry.rank,
          entry.nickname,
          entry.teamName || '-',
          entry.score,
          entry.correctCount,
          entry.totalResponseMs,
          entry.streak,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    rows.push('');
    rows.push(['Question', 'Category', 'Difficulty', 'Answered', 'Accuracy %', 'Error Rate %', 'Avg Response (ms)'].map(escapeCsvCell).join(','));
    for (const qs of report.questionStats) {
      rows.push(
        [
          qs.questionText,
          qs.category,
          qs.difficulty,
          qs.totalAnswered,
          `${qs.accuracyPct}%`,
          `${qs.errorRatePct}%`,
          qs.avgResponseMs,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="quizverse-report-${session.pin}.csv"`);
    res.send(rows.join('\n'));
  });

  // ==========================================
  // SUPER ADMIN CONSOLE
  // ==========================================
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({
      users: store.db.users.map((u) => store.sanitizeUser(u)),
      activeGames: store.db.gameSessions.map((s) => ({
        id: s.id,
        pin: s.pin,
        quizTitle: s.quizTitle,
        status: s.status,
        participants: s.participants.length,
        connected: s.participants.filter((p) => p.connected).length,
        createdAt: s.createdAt,
      })),
      aiGenerations: store.db.aiGenerations.slice(0, 40),
      plans: Object.values(store.db.plans),
      auditLogs: store.db.auditLogs.slice(0, 50),
    });
  });

  app.patch('/api/admin/users/:id/plan', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const target = store.db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User tidak ditemukan.' });
      return;
    }
    const tier = req.body?.plan as PlanTier;
    if (!store.db.plans[tier]) {
      res.status(400).json({ error: 'Tier tidak valid.' });
      return;
    }
    target.plan = tier;
    store.addAuditLog(req.user!.id, req.user!.email, 'ADMIN_CHANGED_USER_PLAN', `${target.email} -> ${tier}`);
    store.save();
    res.json({ user: store.sanitizeUser(target) });
  });

  // ==========================================
  // VITE / STATIC SERVING ON PORT 3000
  // ==========================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`QUIZVERSE server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrapServer();
