export type UserRole = 'super_admin' | 'host';

export type PlanTier = 'free' | 'pro' | 'organization';

export type LanguageCode = 'id' | 'en';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'expert';

export type QuestionType = 'multiple_choice' | 'true_false';

export type AnswerStyle = 'abcd' | 'color_shape';

export type GameMode = 'individual' | 'team' | 'tournament';

export type TeamAggregation = 'total' | 'average';

export type GameStatus =
  | 'waiting'
  | 'countdown'
  | 'question'
  | 'reveal'
  | 'leaderboard'
  | 'paused'
  | 'finished'
  | 'cancelled';

export type TournamentFormat = 'qualification' | 'knockout';

export interface PlanEntitlements {
  tier: PlanTier;
  name: string;
  tagline: string;
  priceMonthlyUsd: number;
  maxParticipantsPerGame: number;
  aiGenerationsPerMonth: number;
  maxQuestionsPerAiRequest: number;
  documentAiEnabled: boolean;
  advancedTournaments: boolean;
  advancedReports: boolean;
  exportEnabled: boolean;
  customBranding: boolean;
  orgAdmin: boolean;
}

export interface HostUser {
  id: string;
  email: string;
  name: string;
  organization: string;
  role: UserRole;
  plan: PlanTier;
  aiUsageThisMonth: number;
  createdAt: string;
}

export interface QuestionOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface SafeQuestionOption {
  id: string;
  text: string;
}

export interface AiQualityReport {
  sourceRelevance: 'pass' | 'review';
  answerKeyValid: boolean;
  ambiguityCheck: 'clear' | 'possible_ambiguity';
  explanationConsistent: boolean;
  difficultyMatch: boolean;
  notes: string;
}

export type MediaLayout = 'top' | 'left' | 'right' | 'background';
export type MediaSize = 'sm' | 'md' | 'lg';
export type MediaFit = 'contain' | 'cover';

export interface QuestionMediaDisplay {
  layout: MediaLayout;
  size: MediaSize;
  fit: MediaFit;
  caption?: string;
  showOnDisplay?: boolean;
  showOnPlayer?: boolean;
  blurUntilReveal?: boolean;
}

export interface Question {
  id: string;
  text: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  category: string;
  durationSec: number;
  basePoints: number;
  maxSpeedBonus: number;
  explanation: string;
  mediaUrl?: string;
  mediaDisplay?: QuestionMediaDisplay;
  options: QuestionOption[];
  aiQc?: AiQualityReport;
  approved?: boolean;
  source?: 'manual' | 'ai_topic' | 'ai_document' | 'question_bank';
}

export interface SafeQuestion {
  id: string;
  text: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  category: string;
  durationSec: number;
  basePoints: number;
  maxSpeedBonus: number;
  mediaUrl?: string;
  mediaDisplay?: QuestionMediaDisplay;
  options: SafeQuestionOption[];
}

export interface Quiz {
  id: string;
  hostId: string;
  title: string;
  description: string;
  language: LanguageCode;
  category: string;
  answerStyle: AnswerStyle;
  status: 'draft' | 'published' | 'archived';
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questions: Question[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankItem extends Question {
  hostId: string;
  language: LanguageCode;
  usageCount: number;
  createdAt: string;
}

export interface Team {
  id: string;
  name: string;
  color: string;
}

export interface Participant {
  id: string;
  sessionId: string;
  nickname: string;
  avatarId?: string;
  teamId?: string;
  score: number;
  correctCount: number;
  totalResponseMs: number;
  streak: number;
  connected: boolean;
  reconnectCount: number;
  joinedAt: string;
  lastSeenAt: string;
}

export interface GameAnswer {
  id: string;
  sessionId: string;
  participantId: string;
  questionId: string;
  optionId: string;
  isCorrect: boolean;
  pointsAwarded: number;
  responseMs: number;
  answeredAt: string;
}

export interface GameEventLog {
  id: string;
  sessionId: string;
  type: string;
  actor: string;
  detail: string;
  timestamp: string;
}

export interface GameSession {
  id: string;
  pin: string;
  isBookedPin?: boolean;
  quizId: string;
  quizTitle: string;
  hostId: string;
  mode: GameMode;
  teamAggregation: TeamAggregation;
  answerStyle: AnswerStyle;
  maxParticipants: number;
  status: GameStatus;
  previousStatusBeforePause?: GameStatus;
  stateVersion: number;
  currentQuestionIndex: number;
  questionOrder: string[];
  optionOrders: Record<string, string[]>;
  questionStartedAt?: number;
  questionDeadlineAt?: number;
  countdownEndsAt?: number;
  countdownDurationMs?: number;
  pausedRemainingMs?: number;
  leaderboardTopN: number;
  podiumWinnerCount?: number;
  showLeaderboardOnDisplay: boolean;
  tournamentId?: string;
  tournamentRoundId?: string;
  teams: Team[];
  participants: Participant[];
  answers: GameAnswer[];
  events: GameEventLog[];
  createdAt: string;
  finishedAt?: string;
}

export interface LeaderboardEntry {
  rank: number;
  participantId: string;
  nickname: string;
  avatarId?: string;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  score: number;
  correctCount: number;
  totalResponseMs: number;
  streak: number;
  connected: boolean;
  sharedRank?: boolean;
}

export interface TeamLeaderboardEntry {
  rank: number;
  teamId: string;
  name: string;
  color: string;
  memberCount: number;
  totalScore: number;
  averageScore: number;
  displayScore: number;
  correctCount: number;
}

export interface TournamentAdvancement {
  participantId: string;
  nickname: string;
  rank: number;
  score: number;
  correctCount: number;
  totalResponseMs: number;
  groupIndex?: number;
  advanced: boolean;
  isBye?: boolean;
  sharedRank?: boolean;
}

export interface KnockoutMatchGroup {
  groupIndex: number;
  name: string;
  participantIds: string[];
  hasBye: boolean;
  winnerIds: string[];
}

export interface TournamentRound {
  id: string;
  roundNumber: number;
  name: string;
  quizId: string;
  gameSessionId?: string;
  advanceCount: number;
  groupSize: number;
  status: 'pending' | 'active' | 'completed';
  groups: KnockoutMatchGroup[];
  advancements: TournamentAdvancement[];
}

export interface Tournament {
  id: string;
  hostId: string;
  title: string;
  description: string;
  format: TournamentFormat;
  scorePolicy: 'reset' | 'cumulative';
  tieBreakerRule: 'score_correct_time' | 'shared_rank';
  status: 'draft' | 'active' | 'completed';
  roster: Array<{ id: string; nickname: string }>;
  rounds: TournamentRound[];
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  hostId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  extractedPreview: string;
  wordCount: number;
  generatedQuestionCount: number;
  createdAt: string;
}

export interface AiTokenUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiQuotaSummary {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  monthlyLimit: number;
  usedThisMonth: number;
  remainingThisMonth: number;
  tokensToday: AiTokenUsage;
  tokensTotal: AiTokenUsage;
  lastGenerationTokens?: AiTokenUsage;
  resetDate: string;
}

export interface AiGenerationRecord {
  id: string;
  hostId: string;
  mode: 'topic' | 'document' | 'question_bank';
  promptSummary: string;
  language: LanguageCode;
  difficulty: DifficultyLevel;
  requestedCount: number;
  generatedCount: number;
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status: 'success' | 'error';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface SessionAnalyticsReport {
  sessionId: string;
  pin: string;
  quizTitle: string;
  mode: GameMode;
  createdAt: string;
  finishedAt?: string;
  totalParticipants: number;
  activeParticipants: number;
  disconnectedCount: number;
  totalReconnects: number;
  overallAccuracyPct: number;
  avgResponseMs: number;
  questionStats: Array<{
    questionId: string;
    questionText: string;
    category: string;
    difficulty: DifficultyLevel;
    totalAnswered: number;
    correctCount: number;
    accuracyPct: number;
    errorRatePct: number;
    avgResponseMs: number;
  }>;
  categoryStats: Array<{
    category: string;
    totalAnswered: number;
    accuracyPct: number;
  }>;
  leaderboard: LeaderboardEntry[];
  teamLeaderboard: TeamLeaderboardEntry[];
}
