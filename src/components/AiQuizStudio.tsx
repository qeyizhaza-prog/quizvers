import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DifficultyLevel,
  DocumentRecord,
  LanguageCode,
  PlanEntitlements,
  Question,
  QuestionBankItem,
  QuestionType,
  Quiz,
} from '../types/quizverse';
import { apiFetch } from '../lib/api';

interface AiQuizStudioProps {
  entitlements: PlanEntitlements;
  aiUsageThisMonth: number;
  quizzes: Quiz[];
  questionBank: QuestionBankItem[];
  documents: DocumentRecord[];
  onUsageUpdated: (newCount: number) => void;
  onQuizCreated: (quiz: Quiz) => void;
  onQuizUpdated: (quiz: Quiz) => void;
  onBankUpdated: () => void;
  onDocumentsUpdated: () => void;
}

export const AiQuizStudio: React.FC<AiQuizStudioProps> = ({
  entitlements,
  aiUsageThisMonth,
  quizzes,
  questionBank,
  documents,
  onUsageUpdated,
  onQuizCreated,
  onQuizUpdated,
  onBankUpdated,
  onDocumentsUpdated,
}) => {
  const [sourceTab, setSourceTab] = useState<'topic' | 'document' | 'bank'>('topic');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<LanguageCode>('id');
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [questionType, setQuestionType] = useState<QuestionType | 'mixed'>('multiple_choice');
  const [optionCount, setOptionCount] = useState(4);
  const [durationSec, setDurationSec] = useState(20);
  const [basePoints, setBasePoints] = useState(1000);
  const [maxSpeedBonus, setMaxSpeedBonus] = useState(500);

  // Document inputs
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
  } | null>(null);
  const [rawText, setRawText] = useState('');

  // Bank inputs
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);

  // Staging & review
  const [draftTitle, setDraftTitle] = useState('');
  const [stagedQuestions, setStagedQuestions] = useState<Question[]>([]);
  const [targetQuizId, setTargetQuizId] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError('Ukuran dokumen maksimal 8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : '';
      setSelectedFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data: base64,
      });
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setGenerating(true);

    try {
      if (sourceTab === 'topic') {
        const res = await apiFetch<{ questions: Question[]; aiUsageThisMonth: number }>(
          '/api/ai/generate-topic',
          {
            method: 'POST',
            body: JSON.stringify({
              topic,
              language,
              count,
              difficulty,
              questionType,
              optionCount,
              durationSec,
              basePoints,
              maxSpeedBonus,
            }),
          }
        );
        setStagedQuestions(res.questions);
        if (!draftTitle) setDraftTitle(`Kuis AI: ${topic.slice(0, 60)}`);
        onUsageUpdated(res.aiUsageThisMonth);
      } else if (sourceTab === 'document') {
        if (!selectedFile && !rawText.trim()) {
          throw new Error('Unggah file PDF/DOCX/PPTX/TXT atau tempelkan teks materi.');
        }
        const res = await apiFetch<{
          questions: Question[];
          extractedPreview: string;
          aiUsageThisMonth: number;
        }>('/api/ai/generate-document', {
          method: 'POST',
          body: JSON.stringify({
            filename: selectedFile?.name || 'materi-teks.txt',
            mimeType: selectedFile?.mimeType || 'text/plain',
            base64Data: selectedFile?.base64Data,
            rawText: rawText.trim() || undefined,
            language,
            count,
            difficulty,
            questionType,
            optionCount,
            durationSec,
            basePoints,
            maxSpeedBonus,
          }),
        });
        setStagedQuestions(res.questions);
        if (!draftTitle) {
          setDraftTitle(`Kuis Dokumen: ${(selectedFile?.name || 'Materi').replace(/\.[^.]+$/, '')}`);
        }
        onUsageUpdated(res.aiUsageThisMonth);
        onDocumentsUpdated();
      } else {
        if (selectedBankIds.length === 0) {
          throw new Error('Pilih minimal 1 soal dari Question Bank.');
        }
        const res = await apiFetch<{ questions: Question[]; aiUsageThisMonth: number }>(
          '/api/ai/generate-bank-variations',
          {
            method: 'POST',
            body: JSON.stringify({
              itemIds: selectedBankIds,
              language,
              count,
              difficulty,
              optionCount,
              durationSec,
              basePoints,
              maxSpeedBonus,
            }),
          }
        );
        setStagedQuestions(res.questions);
        if (!draftTitle) setDraftTitle('Kuis Variasi Question Bank');
        onUsageUpdated(res.aiUsageThisMonth);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghasilkan soal AI.');
    } finally {
      setGenerating(false);
    }
  };

  const toggleApproveQuestion = (id: string) => {
    setStagedQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, approved: !q.approved } : q))
    );
  };

  const approveAll = () => {
    setStagedQuestions((prev) => prev.map((q) => ({ ...q, approved: true })));
  };

  const removeStaged = (id: string) => {
    setStagedQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const updateStagedText = (id: string, text: string) => {
    setStagedQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, text } : q)));
  };

  const approvedQuestions = stagedQuestions.filter((q) => q.approved);

  const handleCreateQuizFromApproved = async (publishNow: boolean) => {
    if (approvedQuestions.length === 0) {
      setError('Setujui (Approve) minimal 1 draft soal sebelum menyimpan ke kuis.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ quiz: Quiz }>('/api/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          title: draftTitle.trim() || 'Kuis AI Baru',
          description: 'Dibuat melalui AI Quiz Studio dan telah ditinjau oleh Host.',
          language,
          category: approvedQuestions[0]?.category || 'Umum',
          answerStyle: 'abcd',
          status: publishNow ? 'published' : 'draft',
          questions: approvedQuestions,
        }),
      });
      onQuizCreated(res.quiz);
      setNotice(
        `Kuis "${res.quiz.title}" berhasil disimpan (${approvedQuestions.length} soal disetujui).`
      );
      setStagedQuestions([]);
      setDraftTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kuis.');
    } finally {
      setSaving(false);
    }
  };

  const handleAppendToExistingQuiz = async () => {
    if (!targetQuizId || approvedQuestions.length === 0) {
      setError('Pilih kuis tujuan dan setujui minimal 1 soal.');
      return;
    }
    const existing = quizzes.find((q) => q.id === targetQuizId);
    if (!existing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ quiz: Quiz }>(`/api/quizzes/${existing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          questions: [...existing.questions, ...approvedQuestions],
        }),
      });
      onQuizUpdated(res.quiz);
      setNotice(`${approvedQuestions.length} soal ditambahkan ke "${res.quiz.title}".`);
      setStagedQuestions([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan ke kuis.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveToBank = async () => {
    if (approvedQuestions.length === 0) {
      setError('Setujui minimal 1 soal terlebih dahulu.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/question-bank', {
        method: 'POST',
        body: JSON.stringify({ language, questions: approvedQuestions }),
      });
      onBankUpdated();
      setNotice(`${approvedQuestions.length} soal disimpan ke Question Bank.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan ke Question Bank.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">AI Quiz Studio</h1>
          <p className="text-sm text-slate-600 mt-1">
            Hasilkan draft soal dari topik, dokumen PDF/DOCX/PPTX, atau Question Bank dengan Quality Control otomatis.
          </p>
        </div>
        <div className="text-right font-mono text-xs text-slate-600 tabular-nums">
          Kuota AI Bulan Ini:{' '}
          <span className="font-bold text-slate-950">
            {aiUsageThisMonth} / {entitlements.aiGenerationsPerMonth}
          </span>
        </div>
      </div>

      {/* Mode Selector */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
        <button
          type="button"
          onClick={() => setSourceTab('topic')}
          className={`px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            sourceTab === 'topic' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Topic Generator
        </button>
        <button
          type="button"
          onClick={() => setSourceTab('document')}
          className={`px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            sourceTab === 'document' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Document Generator
        </button>
        <button
          type="button"
          onClick={() => setSourceTab('bank')}
          className={`px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            sourceTab === 'bank' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          Question Bank
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          {sourceTab === 'topic' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Topik / Materi Kuis
              </label>
              <textarea
                rows={3}
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Misal: Sistem Basis Data Terdistribusi, Energi Terbarukan, atau Manajemen Produk Agile..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          {sourceTab === 'document' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Unggah Dokumen (PDF, DOCX, PPTX, TXT, MD)
                </label>
                <label className="flex flex-col items-center justify-center p-5 border border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer text-center">
                  <Upload className="w-5 h-5 text-blue-600 mb-2" />
                  <span className="text-xs font-semibold text-slate-800">
                    {selectedFile ? selectedFile.name : 'Pilih file dokumen dari perangkat'}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1">
                    Ekstraksi otomatis PDF, Word (.docx), PowerPoint (.pptx), atau teks
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,.txt,.md"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Atau Tempel Teks Materi Langsung
                </label>
                <textarea
                  rows={4}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Tempelkan ringkasan bab, artikel, atau catatan kuliah di sini..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              {documents.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Riwayat Dokumen Diproses ({documents.length})
                  </p>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {documents.slice(0, 4).map((doc) => (
                      <div key={doc.id} className="text-xs text-slate-600 flex justify-between">
                        <span className="truncate">{doc.filename}</span>
                        <span className="font-mono text-slate-500 shrink-0 ml-2">
                          {doc.generatedQuestionCount} soal
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {sourceTab === 'bank' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Pilih Soal Seed dari Question Bank ({selectedBankIds.length} dipilih)
              </label>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {questionBank.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">Belum ada soal di Question Bank.</p>
                ) : (
                  questionBank.map((item) => {
                    const checked = selectedBankIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="flex items-start gap-3 p-3 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedBankIds((prev) =>
                              checked ? prev.filter((i) => i !== item.id) : [...prev, item.id]
                            )
                          }
                          className="mt-1"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 line-clamp-2">{item.text}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {item.category} · {item.difficulty}
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bahasa</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
              >
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jumlah Soal (Maks {entitlements.maxQuestionsPerAiRequest})
              </label>
              <input
                type="number"
                min={1}
                max={entitlements.maxQuestionsPerAiRequest}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kesulitan</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="expert">Expert</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe Soal</label>
              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value as QuestionType | 'mixed')}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm"
              >
                <option value="multiple_choice">Multiple Choice</option>
                <option value="true_false">True / False</option>
                <option value="mixed">Campuran</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Opsi (2–5)</label>
              <select
                value={optionCount}
                onChange={(e) => setOptionCount(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono"
              >
                <option value={2}>2 Opsi</option>
                <option value={3}>3 Opsi</option>
                <option value={4}>4 Opsi</option>
                <option value={5}>5 Opsi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Durasi / Soal (dtk)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Base Points</label>
              <input
                type="number"
                min={100}
                step={100}
                value={basePoints}
                onChange={(e) => setBasePoints(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Speed Bonus</label>
              <input
                type="number"
                min={0}
                step={50}
                value={maxSpeedBonus}
                onChange={(e) => setMaxSpeedBonus(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={generating}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menghasilkan Draft & AI QC...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate Draft Soal
              </>
            )}
          </button>
        </form>

        {/* Host Review & Approval Staging */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950">
                  Review & Persetujuan Host
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  AI menghasilkan draft. Host wajib meninjau hasil Quality Control dan menyetujui sebelum digunakan.
                </p>
              </div>
              {stagedQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={approveAll}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Setujui Semua ({stagedQuestions.length})
                </button>
              )}
            </div>

            {stagedQuestions.length === 0 ? (
              <div className="py-14 text-center space-y-2">
                <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Belum ada draft soal yang dihasilkan</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Konfigurasikan parameter di panel kiri lalu klik Generate Draft Soal untuk meninjau hasil AI beserta indikator Quality Control.
                </p>
              </div>
            ) : (
              <div className="space-y-5 mt-5">
                {stagedQuestions.map((q, idx) => {
                  const qcOk =
                    q.aiQc?.answerKeyValid &&
                    q.aiQc?.explanationConsistent &&
                    q.aiQc?.ambiguityCheck === 'clear';
                  return (
                    <div
                      key={q.id}
                      className={`p-5 rounded-xl border transition-colors ${
                        q.approved ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div className="text-xs text-slate-500 font-medium">
                          Draft #{idx + 1} · {q.category} · {q.difficulty} · {q.durationSec}s
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleApproveQuestion(q.id)}
                            className={`px-3 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer ${
                              q.approved
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {q.approved ? 'Disetujui' : 'Setujui'}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStaged(q.id)}
                            aria-label="Hapus draft soal"
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={q.text}
                        onChange={(e) => updateStagedText(q.id, e.target.value)}
                        className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={opt.id}
                            className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                              opt.isCorrect
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>
                              {String.fromCharCode(65 + oIdx)}. {opt.text}
                            </span>
                            {opt.isCorrect && <span className="text-[11px] text-emerald-700">Benar</span>}
                          </div>
                        ))}
                      </div>

                      <p className="text-xs text-slate-600 mt-3">
                        <span className="font-semibold text-slate-800">Penjelasan:</span> {q.explanation}
                      </p>

                      {q.aiQc && (
                        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 text-slate-600">
                            {qcOk ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            )}
                            <span>
                              AI QC: Relevansi {q.aiQc.sourceRelevance} · Kunci{' '}
                              {q.aiQc.answerKeyValid ? 'Valid' : 'Periksa'} ·{' '}
                              {q.aiQc.ambiguityCheck === 'clear' ? 'Tidak Ambigu' : 'Perlu Tinjau'}
                            </span>
                          </div>
                          <span className="text-slate-500">{q.aiQc.notes}</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Save / Publish Actions */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder="Judul Kuis Baru"
                      className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving || approvedQuestions.length === 0}
                        onClick={() => handleCreateQuizFromApproved(true)}
                        className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Simpan & Publish ({approvedQuestions.length})
                      </button>
                      <button
                        type="button"
                        disabled={saving || approvedQuestions.length === 0}
                        onClick={handleSaveToBank}
                        className="py-2 px-3 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        + Bank Soal
                      </button>
                    </div>
                  </div>

                  {quizzes.length > 0 && (
                    <div className="flex items-center gap-2 pt-2">
                      <select
                        value={targetQuizId}
                        onChange={(e) => setTargetQuizId(e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                      >
                        <option value="">Atau tambahkan soal disetujui ke kuis yang ada...</option>
                        {quizzes.map((qz) => (
                          <option key={qz.id} value={qz.id}>
                            {qz.title} ({qz.questions.length} soal)
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!targetQuizId || approvedQuestions.length === 0 || saving}
                        onClick={handleAppendToExistingQuiz}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambahkan
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
