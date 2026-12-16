import 'dotenv/config';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import QRCode from 'qrcode';
import type {
  AiQuotaSummary,
  AiTokenUsage,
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

const PORT = Number(process.env.PORT) || 3000;
const DAILY_AI_GENERATE_LIMIT = Math.max(1, Number(process.env.DAILY_AI_LIMIT) || 5);

function getLocalDateKey(input: Date | string = new Date()): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildAiQuotaSummary(
  user: StoredHostUser,
  lastGenerationTokens?: AiTokenUsage
): AiQuotaSummary {
  const todayKey = getLocalDateKey();
  const entitlements = store.db.plans[user.plan];
  const userRecords = store.db.aiGenerations.filter(
    (g) => g.hostId === user.id && g.status === 'success'
  );
  const todayRecords = userRecords.filter((g) => getLocalDateKey(g.createdAt) === todayKey);

  const sumTokens = (rows: typeof userRecords): AiTokenUsage =>
    rows.reduce<AiTokenUsage>(
      (acc, r) => ({
        promptTokens: acc.promptTokens + (r.promptTokens || 0),
        outputTokens: acc.outputTokens + (r.outputTokens || 0),
        totalTokens: acc.totalTokens + (r.totalTokens || 0),
      }),
      { promptTokens: 0, outputTokens: 0, totalTokens: 0 }
    );

  const usedToday = todayRecords.length;
  const latestRecord = userRecords[0];
  const resolvedLast =
    lastGenerationTokens ||
    (latestRecord && (latestRecord.totalTokens || 0) > 0
      ? {
          promptTokens: latestRecord.promptTokens || 0,
          outputTokens: latestRecord.outputTokens || 0,
          totalTokens: latestRecord.totalTokens || 0,
        }
      : undefined);

  return {
    dailyLimit: DAILY_AI_GENERATE_LIMIT,
    usedToday,
    remainingToday: Math.max(0, DAILY_AI_GENERATE_LIMIT - usedToday),
    monthlyLimit: entitlements.aiGenerationsPerMonth,
    usedThisMonth: user.aiUsageThisMonth,
    remainingThisMonth: Math.max(0, entitlements.aiGenerationsPerMonth - user.aiUsageThisMonth),
    tokensToday: sumTokens(todayRecords),
    tokensTotal: sumTokens(userRecords),
    lastGenerationTokens: resolvedLast,
    resetDate: todayKey,
  };
}

function getLanIpAddress(): string | null {
  const nets = os.networkInterfaces();
  const candidates: { address: string; priority: number }[] = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('virtual') ||
      lowerName.includes('vmware') ||
      lowerName.includes('docker') ||
      lowerName.includes('loopback');
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      let priority = isVirtual ? 10 : 1;
      if (!isVirtual && (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan'))) {
        priority = 0;
      }
      candidates.push({ address: addr.address, priority });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address ?? null;
}

function resolvePublicOrigin(req: Request): string {
  const envUrl = process.env.PUBLIC_URL?.trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;

  const rawOrigin =
    (req.headers.origin as string) ||
    `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
  try {
    const parsed = new URL(rawOrigin);
    const host = parsed.hostname.toLowerCase();
    const isLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.localhost');
    if (isLocal) {
      const lanIp = getLanIpAddress();
      if (lanIp) {
        return `http://${lanIp}:${PORT}`;
      }
    }
    return parsed.origin;
  } catch {
    const lanIp = getLanIpAddress();
    return lanIp ? `http://${lanIp}:${PORT}` : `http://localhost:${PORT}`;
  }
}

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

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: 'healthy',
      storage: store.isSupabaseConnected() ? 'supabase' : 'local',
      hasSupabaseUrl: Boolean(process.env.SUPABASE_URL),
      hasSupabaseKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY),
      quizzesCount: store.db.quizzes.length,
      usersCount: store.db.users.length,
      timestamp: new Date().toISOString(),
    });
  });

  // Serve uploaded question illustration images (local mode)
  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  if (process.env.VERCEL !== '1') {
    fs.mkdirSync(uploadsDir, { recursive: true });
    app.use('/uploads', express.static(uploadsDir));
  }

  // Upload question illustration image (uploads to Supabase Storage if configured, else local /uploads)
  app.post('/api/uploads/image', requireAuth, rateLimit('upload', 40, 60_000), async (req: AuthedRequest, res: Response) => {
    const { dataUrl } = req.body || {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Format gambar tidak valid. Gunakan PNG, JPG, WEBP, atau GIF.' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Tipe file gambar tidak didukung.' });
      return;
    }
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const contentType = `image/${rawExt === 'jpg' ? 'jpeg' : rawExt}`;
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 6 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran gambar maksimal 6 MB.' });
      return;
    }
    const fileName = `qimg_${Date.now()}_${crypto.randomBytes(5).toString('hex')}.${ext}`;

    dotenv.config({ override: true, quiet: true });
    const sbUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const sbKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      ''
    ).trim();

    if (sbUrl && sbKey && !sbKey.startsWith('PASTE_') && !sbKey.startsWith('MY_')) {
      try {
        const upResp = await fetch(`${sbUrl}/storage/v1/object/quizverse-media/${fileName}`, {
          method: 'POST',
          headers: {
            'Content-Type': contentType,
            apikey: sbKey,
            Authorization: `Bearer ${sbKey}`,
            'x-upsert': 'true',
          },
          body: buf,
        });
        if (upResp.ok) {
          res.status(201).json({
            url: `${sbUrl}/storage/v1/object/public/quizverse-media/${fileName}`,
            storage: 'supabase',
          });
          return;
        }
        console.error('Supabase Storage upload failed, falling back to local:', await upResp.text());
      } catch (err) {
        console.error('Supabase Storage network error, falling back to local:', err);
      }
    }

    if (process.env.VERCEL === '1') {
      res.status(503).json({
        error: 'Upload foto di Vercel membutuhkan SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY di Environment Variables.',
      });
      return;
    }

    const filePath = path.join(uploadsDir, fileName);
    fs.writeFileSync(filePath, buf);
    res.status(201).json({ url: `/uploads/${fileName}`, storage: 'local' });
  });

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

  app.get('/api/auth/config', (_req: Request, res: Response) => {
    dotenv.config({ override: true, quiet: true });
    const rawId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const googleClientId =
      rawId && rawId !== 'PASTE_GOOGLE_CLIENT_ID_DISINI' ? rawId : '';
    const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    // Only expose the public publishable key (never service_role!)
    const supabasePublishableKey = supabaseUrl
      ? (
          process.env.SUPABASE_PUBLISHABLE_KEY ||
          process.env.SUPABASE_ANON_KEY ||
          'sb_publishable_pifJkEkBRHGVsc1M9l7a2w_M5bcai5L'
        ).trim()
      : '';
    res.json({ googleClientId, supabaseUrl, supabasePublishableKey });
  });

  // 1-Step Google / Gmail Sign-In (verifies Google Identity Services ID token)
  app.post('/api/auth/google', rateLimit('auth', 30, 60_000), async (req: Request, res: Response) => {
    dotenv.config({ override: true, quiet: true });
    const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';

    if (!googleClientId || googleClientId === 'PASTE_GOOGLE_CLIENT_ID_DISINI') {
      res.status(503).json({
        error: 'GOOGLE_CLIENT_ID belum dikonfigurasi di file .env.',
      });
      return;
    }
    if (!credential) {
      res.status(400).json({ error: 'Token Google tidak ditemukan.' });
      return;
    }

    try {
      const verifyResp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyResp.ok) {
        res.status(401).json({ error: 'Token Google tidak valid atau kedaluwarsa.' });
        return;
      }
      const payload = (await verifyResp.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        hd?: string;
      };

      if (payload.aud !== googleClientId) {
        res.status(401).json({ error: 'Client ID Google tidak cocok.' });
        return;
      }
      const isVerified = payload.email_verified === true || payload.email_verified === 'true';
      if (!payload.email || !isVerified) {
        res.status(401).json({ error: 'Email Google belum terverifikasi.' });
        return;
      }

      const cleanEmail = payload.email.trim().toLowerCase();
      let user = store.db.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user) {
        const displayName = (payload.name || cleanEmail.split('@')[0] || 'Host').trim().slice(0, 60);
        user = {
          id: `host_${crypto.randomBytes(6).toString('hex')}`,
          email: cleanEmail,
          name: displayName,
          organization: payload.hd || 'Google Account',
          role: 'host',
          plan: 'free',
          aiUsageThisMonth: 0,
          passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
          createdAt: new Date().toISOString(),
        };
        store.db.users.push(user);
        store.addAuditLog(user.id, user.email, 'HOST_REGISTERED_GOOGLE', user.organization);
        store.save();
      } else {
        store.addAuditLog(user.id, user.email, 'HOST_LOGIN_GOOGLE', user.organization);
        store.save();
      }

      const token = signHostToken(user.id);
      res.json({
        token,
        user: store.sanitizeUser(user),
        entitlements: store.db.plans[user.plan],
      });
    } catch {
      res.status(502).json({ error: 'Gagal memverifikasi akun Google. Periksa koneksi internet server.' });
    }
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
    // All quizzes are shared/public across all authenticated hosts
    const myQuizzes = store.db.quizzes;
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
  app.get('/api/quizzes', requireAuth, (_req: AuthedRequest, res: Response) => {
    // Public/shared quiz library for all authenticated hosts
    res.json({ quizzes: store.db.quizzes });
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
    const quiz = store.db.quizzes.find((q) => q.id === req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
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
    const idx = store.db.quizzes.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Quiz tidak ditemukan.' });
      return;
    }
    store.db.quizzes.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  // ==========================================
  // QUESTION BANK & DOCUMENTS
  // ==========================================
  app.get('/api/question-bank', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ items: store.db.questionBank });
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
  app.get('/api/ai/quota', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ quota: buildAiQuotaSummary(req.user!) });
  });

  app.post('/api/ai/generate-topic', requireAuth, rateLimit('ai', 15, 60_000), async (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    const currentQuota = buildAiQuotaSummary(user);
    if (currentQuota.remainingToday <= 0) {
      res.status(429).json({
        error: `Batas generate soal harian (${currentQuota.dailyLimit}x/hari) telah tercapai. Kuota akan direset besok.`,
        quota: currentQuota,
      });
      return;
    }
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({
        error: `Kuota AI bulan ini (${entitlements.aiGenerationsPerMonth}) telah tercapai. Upgrade paket untuk kuota lebih besar.`,
        quota: currentQuota,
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
      const { questions, tokenUsage } = await generateQuizFromTopic({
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
        promptTokens: tokenUsage.promptTokens,
        outputTokens: tokenUsage.outputTokens,
        totalTokens: tokenUsage.totalTokens,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();

      const quota = buildAiQuotaSummary(user, tokenUsage);
      res.json({ questions, aiUsageThisMonth: user.aiUsageThisMonth, tokenUsage, quota });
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
    const currentQuota = buildAiQuotaSummary(user);
    if (currentQuota.remainingToday <= 0) {
      res.status(429).json({
        error: `Batas generate soal harian (${currentQuota.dailyLimit}x/hari) telah tercapai. Kuota akan direset besok.`,
        quota: currentQuota,
      });
      return;
    }
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({
        error: `Kuota AI bulan ini (${entitlements.aiGenerationsPerMonth}) telah tercapai.`,
        quota: currentQuota,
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
        promptTokens: result.tokenUsage.promptTokens,
        outputTokens: result.tokenUsage.outputTokens,
        totalTokens: result.tokenUsage.totalTokens,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();

      const quota = buildAiQuotaSummary(user, result.tokenUsage);
      res.json({
        questions: result.questions,
        extractedPreview: result.extractedPreview,
        aiUsageThisMonth: user.aiUsageThisMonth,
        tokenUsage: result.tokenUsage,
        quota,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memproses dokumen AI.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/generate-bank-variations', requireAuth, rateLimit('ai', 15, 60_000), async (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const entitlements = store.db.plans[user.plan];
    const currentQuota = buildAiQuotaSummary(user);
    if (currentQuota.remainingToday <= 0) {
      res.status(429).json({
        error: `Batas generate soal harian (${currentQuota.dailyLimit}x/hari) telah tercapai. Kuota akan direset besok.`,
        quota: currentQuota,
      });
      return;
    }
    if (user.aiUsageThisMonth >= entitlements.aiGenerationsPerMonth) {
      res.status(403).json({
        error: 'Kuota AI bulan ini telah tercapai.',
        quota: currentQuota,
      });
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

    const sourceItems = store.db.questionBank.filter((i) => itemIds.includes(i.id));
    if (sourceItems.length === 0) {
      res.status(404).json({ error: 'Soal bank tidak ditemukan.' });
      return;
    }

    const clampedCount = Math.max(1, Math.min(entitlements.maxQuestionsPerAiRequest, Number(count) || 5));

    try {
      const { questions, tokenUsage } = await generateVariationsFromBank({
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
        promptTokens: tokenUsage.promptTokens,
        outputTokens: tokenUsage.outputTokens,
        totalTokens: tokenUsage.totalTokens,
        status: 'success',
        createdAt: new Date().toISOString(),
      });
      store.save();
      const quota = buildAiQuotaSummary(user, tokenUsage);
      res.json({ questions, aiUsageThisMonth: user.aiUsageThisMonth, tokenUsage, quota });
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
        isBookedPin: Boolean(s.isBookedPin),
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
      podiumWinnerCount: Number(body.podiumWinnerCount) || 3,
      bookedPin: typeof body.bookedPin === 'string' ? body.bookedPin : undefined,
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
    const origin = resolvePublicOrigin(req);
    const joinUrl = `${origin}/join?pin=${encodeURIComponent(pin)}`;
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

  app.post('/api/games/:id/reset', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const keepParticipants = Boolean(req.body?.keepParticipants);
      const session = gameEngine.resetSession(req.params.id, req.user!.id, { keepParticipants });
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mereset/replay sesi.' });
    }
  });

  app.delete('/api/games/:id/participants/:participantId', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const session = gameEngine.kickParticipant(
        req.params.id,
        req.user!.id,
        req.params.participantId
      );
      res.json({ state: gameEngine.buildSafeStatePayload(session, 'host') });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengeluarkan peserta.' });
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
    const cleanPin = String(req.params.pin || '').trim().toUpperCase();
    const session = store.db.gameSessions.find((s) => s.pin.toUpperCase() === cleanPin);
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
    const { pin, nickname, teamId, avatarId } = req.body || {};
    if (typeof pin !== 'string' || typeof nickname !== 'string') {
      res.status(400).json({ error: 'PIN dan nickname wajib diisi.' });
      return;
    }
    try {
      const result = gameEngine.joinGame(
        pin,
        nickname,
        typeof teamId === 'string' ? teamId : undefined,
        typeof avatarId === 'string' ? avatarId : undefined
      );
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

  // Lightweight read-only player state endpoint for live polling fallback (e.g. on Vercel)
  app.post('/api/games/player-state', rateLimit('player_state', 240, 60_000), (req: Request, res: Response) => {
    const { pin, sessionToken } = req.body || {};
    if (typeof pin !== 'string' || typeof sessionToken !== 'string') {
      res.status(400).json({ error: 'PIN dan sessionToken dibutuhkan.' });
      return;
    }
    try {
      const result = gameEngine.getPlayerState(pin, sessionToken);
      res.json(result);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Gagal memuat status pemain.' });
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

  return app;
}

async function bootstrapServer() {
  await store.init();
  const app = createApiApp();
  const server = http.createServer(app);
  gameEngine.attach(server);

  // ==========================================
  // VITE / STATIC SERVING ON PORT 3000
  // ==========================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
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
    const lanIp = getLanIpAddress();
    console.log(`QUIZVERSE server listening on:`);
    console.log(`  Local:   http://localhost:${PORT}`);
    if (lanIp) {
      console.log(`  Network: http://${lanIp}:${PORT} (digunakan otomatis untuk QR HP)`);
    }
  });
}

if (process.env.VERCEL !== '1') {
  bootstrapServer();
}
