import React, { useState } from 'react';
import { Database, Plus, Trash2 } from 'lucide-react';
import type { DifficultyLevel, QuestionBankItem } from '../types/quizverse';
import { apiFetch } from '../lib/api';

interface QuestionBankViewProps {
  items: QuestionBankItem[];
  onRefresh: () => void;
}

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({ items, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [diffFilter, setDiffFilter] = useState<string>('all');
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [category, setCategory] = useState('Umum');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [explanation, setExplanation] = useState('');

  const filtered = items.filter((item) => {
    if (diffFilter !== 'all' && item.difficulty !== diffFilter) return false;
    if (
      search.trim() &&
      !item.text.toLowerCase().includes(search.trim().toLowerCase()) &&
      !item.category.toLowerCase().includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = [optA, optB, optC, optD]
      .map((t, i) => ({ id: `opt_${Date.now()}_${i}`, text: t.trim(), isCorrect: i === correctIdx }))
      .filter((o) => o.text.length > 0);
    if (!text.trim() || opts.length < 2) return;
    await apiFetch('/api/question-bank', {
      method: 'POST',
      body: JSON.stringify({
        language: 'id',
        questions: [
          {
            text,
            category,
            difficulty,
            type: 'multiple_choice',
            durationSec: 20,
            basePoints: 1000,
            maxSpeedBonus: 500,
            explanation,
            options: opts,
          },
        ],
      }),
    });
    setText('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setExplanation('');
    setAdding(false);
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/question-bank/${id}`, { method: 'DELETE' });
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Question Bank</h1>
          <p className="text-sm text-slate-600 mt-1">
            Repositori soal terverifikasi yang dapat dipakai ulang di Quiz Builder atau AI Variations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Tambah Soal ke Bank
        </button>
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Kategori"
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
              <option value="expert">Expert</option>
            </select>
            <select
              value={correctIdx}
              onChange={(e) => setCorrectIdx(Number(e.target.value))}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value={0}>Jawaban Benar: Opsi A</option>
              <option value={1}>Jawaban Benar: Opsi B</option>
              <option value={2}>Jawaban Benar: Opsi C</option>
              <option value={3}>Jawaban Benar: Opsi D</option>
            </select>
          </div>
          <textarea
            rows={2}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Pertanyaan..."
            className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Opsi A" className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            <input type="text" required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Opsi B" className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            <input type="text" value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Opsi C (opsional)" className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            <input type="text" value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Opsi D (opsional)" className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <input
            type="text"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Penjelasan jawaban..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Simpan ke Question Bank
          </button>
        </form>
      )}

      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {['all', 'easy', 'medium', 'hard', 'expert'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDiffFilter(d)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                diffFilter === d ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari soal atau kategori..."
          className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm w-full sm:w-64"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Database className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-xs text-slate-500">Tidak ada soal di bank untuk filter ini.</p>
          </div>
        ) : (
          filtered.map((item) => (
            <div key={item.id} className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500">
                  {item.category} · {item.difficulty} · Dipakai {item.usageCount}x
                </div>
                <p className="text-sm font-semibold text-slate-950">{item.text}</p>
                <p className="text-xs text-emerald-700">
                  Kunci: {item.options.find((o) => o.isCorrect)?.text}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(item.id)}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                aria-label="Hapus dari bank"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
