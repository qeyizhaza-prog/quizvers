import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  Play,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  AnswerStyle,
  DifficultyLevel,
  LanguageCode,
  Question,
  QuestionBankItem,
  QuestionType,
  Quiz,
} from '../types/quizverse';
import { apiFetch } from '../lib/api';
import { QuestionMediaManager } from './QuestionMedia';

interface QuizBuilderProps {
  quizzes: Quiz[];
  questionBank: QuestionBankItem[];
  onRefresh: () => void;
  onLaunchGameFromQuiz: (quiz: Quiz) => void;
}

function createBlankQuestion(): Question {
  const uid = Math.random().toString(36).slice(2, 8);
  return {
    id: `q_${uid}`,
    text: '',
    type: 'multiple_choice',
    difficulty: 'medium',
    category: 'Umum',
    durationSec: 20,
    basePoints: 1000,
    maxSpeedBonus: 500,
    explanation: '',
    source: 'manual',
    approved: true,
    options: [
      { id: `opt_${uid}_1`, text: '', isCorrect: true },
      { id: `opt_${uid}_2`, text: '', isCorrect: false },
      { id: `opt_${uid}_3`, text: '', isCorrect: false },
      { id: `opt_${uid}_4`, text: '', isCorrect: false },
    ],
  };
}

export const QuizBuilder: React.FC<QuizBuilderProps> = ({
  quizzes,
  questionBank,
  onRefresh,
  onLaunchGameFromQuiz,
}) => {
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBankPicker, setShowBankPicker] = useState(false);

  const filteredQuizzes = quizzes.filter((q) => {
    if (statusFilter !== 'all' && q.status !== statusFilter) return false;
    if (search.trim() && !q.title.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const handleNewQuiz = () => {
    const now = new Date().toISOString();
    setEditingQuiz({
      id: '',
      hostId: '',
      title: 'Kuis Interaktif Baru',
      description: '',
      language: 'id',
      category: 'Umum',
      answerStyle: 'abcd',
      status: 'draft',
      shuffleQuestions: false,
      shuffleOptions: false,
      questions: [createBlankQuestion()],
      createdAt: now,
      updatedAt: now,
    });
    setError(null);
  };

  const handleDuplicate = async (quizId: string) => {
    try {
      await apiFetch(`/api/quizzes/${quizId}/duplicate`, { method: 'POST' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menggandakan kuis.');
    }
  };

  const handleArchiveToggle = async (quiz: Quiz) => {
    const nextStatus = quiz.status === 'archived' ? 'draft' : 'archived';
    try {
      await apiFetch(`/api/quizzes/${quiz.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const handleDelete = async (quizId: string) => {
    try {
      await apiFetch(`/api/quizzes/${quizId}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kuis.');
    }
  };

  const handleSaveQuiz = async (targetStatus: 'draft' | 'published') => {
    if (!editingQuiz) return;
    setSaving(true);
    setError(null);
    try {
      const payload = { ...editingQuiz, status: targetStatus };
      if (!editingQuiz.id) {
        await apiFetch('/api/quizzes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/quizzes/${editingQuiz.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      setEditingQuiz(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kuis.');
    } finally {
      setSaving(false);
    }
  };

  const updateQuestion = (qId: string, patch: Partial<Question>) => {
    if (!editingQuiz) return;
    setEditingQuiz({
      ...editingQuiz,
      questions: editingQuiz.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
    });
  };

  const switchQuestionType = (qId: string, newType: QuestionType) => {
    if (!editingQuiz) return;
    setEditingQuiz({
      ...editingQuiz,
      questions: editingQuiz.questions.map((q) => {
        if (q.id !== qId) return q;
        if (newType === 'true_false') {
          return {
            ...q,
            type: 'true_false',
            options: [
              { id: `${q.id}_t`, text: editingQuiz.language === 'id' ? 'Benar' : 'True', isCorrect: true },
              { id: `${q.id}_f`, text: editingQuiz.language === 'id' ? 'Salah' : 'False', isCorrect: false },
            ],
          };
        }
        return {
          ...q,
          type: 'multiple_choice',
          options:
            q.options.length >= 3
              ? q.options
              : [
                  { id: `${q.id}_1`, text: '', isCorrect: true },
                  { id: `${q.id}_2`, text: '', isCorrect: false },
                  { id: `${q.id}_3`, text: '', isCorrect: false },
                  { id: `${q.id}_4`, text: '', isCorrect: false },
                ],
        };
      }),
    });
  };

  if (editingQuiz) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-950">
              {editingQuiz.id ? 'Edit Kuis' : 'Buat Kuis Baru'}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Validasi publikasi otomatis memastikan minimal 2 opsi dan tepat 1 jawaban benar per soal.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setEditingQuiz(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveQuiz('draft')}
              className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Simpan Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveQuiz('published')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Publish Kuis
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Quiz Metadata */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Kuis</label>
            <input
              type="text"
              value={editingQuiz.title}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, title: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
            <input
              type="text"
              value={editingQuiz.category}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, category: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Gaya Opsi Jawaban</label>
            <select
              value={editingQuiz.answerStyle}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, answerStyle: e.target.value as AnswerStyle })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="abcd">Label A / B / C / D</option>
              <option value="color_shape">Warna & Bentuk</option>
            </select>
          </div>
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
            <input
              type="text"
              value={editingQuiz.description}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, description: e.target.value })}
              placeholder="Ringkasan materi atau instruksi kuis"
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bahasa</label>
            <select
              value={editingQuiz.language}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, language: e.target.value as LanguageCode })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="id">Indonesia</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="md:col-span-4 flex items-end gap-5 pb-1.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editingQuiz.shuffleQuestions}
                onChange={(e) => setEditingQuiz({ ...editingQuiz, shuffleQuestions: e.target.checked })}
              />
              Acak Urutan Soal
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editingQuiz.shuffleOptions}
                onChange={(e) => setEditingQuiz({ ...editingQuiz, shuffleOptions: e.target.checked })}
              />
              Acak Urutan Opsi
            </label>
          </div>
        </div>

        {/* Question List */}
        <div className="space-y-4">
          {editingQuiz.questions.map((q, qIndex) => (
            <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xs font-bold text-slate-500">
                  PERTANYAAN {qIndex + 1}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={q.type}
                    onChange={(e) => switchQuestionType(q.id, e.target.value as QuestionType)}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-md text-xs"
                  >
                    <option value="multiple_choice">Multiple Choice</option>
                    <option value="true_false">True / False</option>
                  </select>
                  <select
                    value={q.difficulty}
                    onChange={(e) => updateQuestion(q.id, { difficulty: e.target.value as DifficultyLevel })}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-md text-xs"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                    <option value="expert">Expert</option>
                  </select>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={q.durationSec}
                    onChange={(e) => updateQuestion(q.id, { durationSec: Number(e.target.value) })}
                    className="w-20 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-md text-xs font-mono tabular-nums"
                    title="Durasi detik"
                  />
                  <span className="text-xs text-slate-500">dtk</span>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={q.basePoints}
                    onChange={(e) => updateQuestion(q.id, { basePoints: Number(e.target.value) })}
                    className="w-24 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-md text-xs font-mono tabular-nums"
                    title="Base Points"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditingQuiz({
                        ...editingQuiz,
                        questions: editingQuiz.questions.filter((item) => item.id !== q.id),
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                    aria-label="Hapus pertanyaan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                value={q.text}
                onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
                placeholder="Tulis teks pertanyaan di sini..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
              />

              <QuestionMediaManager
                mediaUrl={q.mediaUrl}
                mediaDisplay={q.mediaDisplay}
                onChange={(patch) => updateQuestion(q.id, patch)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {q.options.map((opt, oIdx) => (
                  <div
                    key={opt.id}
                    className={`flex items-center gap-2 p-2.5 rounded-lg border ${
                      opt.isCorrect ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`correct_${q.id}`}
                      checked={opt.isCorrect}
                      onChange={() =>
                        updateQuestion(q.id, {
                          options: q.options.map((o) => ({ ...o, isCorrect: o.id === opt.id })),
                        })
                      }
                      title="Tandai sebagai jawaban benar"
                    />
                    <span className="font-mono text-xs font-bold text-slate-500 w-5">
                      {String.fromCharCode(65 + oIdx)}
                    </span>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) =>
                        updateQuestion(q.id, {
                          options: q.options.map((o) =>
                            o.id === opt.id ? { ...o, text: e.target.value } : o
                          ),
                        })
                      }
                      placeholder={`Opsi ${String.fromCharCode(65 + oIdx)}`}
                      className="flex-1 bg-transparent text-sm focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={q.explanation}
                  onChange={(e) => updateQuestion(q.id, { explanation: e.target.value })}
                  placeholder="Penjelasan jawaban (ditampilkan setelah reveal)"
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                />
                <input
                  type="text"
                  value={q.category}
                  onChange={(e) => updateQuestion(q.id, { category: e.target.value })}
                  placeholder="Sub-kategori materi (untuk Learning Analytics)"
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() =>
              setEditingQuiz({
                ...editingQuiz,
                questions: [...editingQuiz.questions, createBlankQuestion()],
              })
            }
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Pertanyaan Manual
          </button>
          <button
            type="button"
            onClick={() => setShowBankPicker((v) => !v)}
            className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-4 h-4" />
            Ambil dari Question Bank
          </button>
        </div>

        {showBankPicker && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Pilih Soal dari Question Bank</h3>
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {questionBank.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{item.text}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.category} · {item.difficulty}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const clone: Question = {
                        ...JSON.parse(JSON.stringify(item)),
                        id: `q_${Math.random().toString(36).slice(2, 8)}`,
                      };
                      setEditingQuiz({
                        ...editingQuiz,
                        questions: [...editingQuiz.questions, clone],
                      });
                    }}
                    className="px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded cursor-pointer shrink-0"
                  >
                    + Sisipkan
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">My Quizzes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Kelola koleksi kuis Anda, gandakan template, atau luncurkan langsung ke Live Game Engine.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNewQuiz}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Buat Kuis Baru
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['all', 'published', 'draft', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari judul kuis..."
          className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm w-full sm:w-64 focus:border-blue-600 focus:outline-none"
        />
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {filteredQuizzes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">Tidak ada kuis yang cocok</p>
          <p className="text-xs text-slate-500">Buat kuis baru secara manual atau gunakan AI Quiz Studio.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {filteredQuizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className={quiz.status === 'published' ? 'text-emerald-700 font-semibold' : 'font-medium'}>
                    {quiz.status === 'published' ? 'Published' : quiz.status === 'archived' ? 'Archived' : 'Draft'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{quiz.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{quiz.questions.length} soal</span>
                  <span aria-hidden="true">·</span>
                  <span>{quiz.answerStyle === 'abcd' ? 'A/B/C/D' : 'Warna & Bentuk'}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-950 truncate">{quiz.title}</h3>
                {quiz.description && (
                  <p className="text-xs text-slate-600 line-clamp-1">{quiz.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onLaunchGameFromQuiz(quiz)}
                  disabled={quiz.questions.length === 0}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Host Live
                </button>
                <button
                  type="button"
                  onClick={() => setEditingQuiz(JSON.parse(JSON.stringify(quiz)))}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicate(quiz.id)}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  title="Duplikasi kuis"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplikasi
                </button>
                <button
                  type="button"
                  onClick={() => handleArchiveToggle(quiz)}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {quiz.status === 'archived' ? 'Aktifkan' : 'Arsipkan'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(quiz.id)}
                  aria-label="Hapus kuis"
                  className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
