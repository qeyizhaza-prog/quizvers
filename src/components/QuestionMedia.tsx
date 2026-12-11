import React, { useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  MediaFit,
  MediaLayout,
  MediaSize,
  QuestionMediaDisplay,
} from '../types/quizverse';
import { apiFetch } from '../lib/api';

export const DEFAULT_MEDIA_DISPLAY: QuestionMediaDisplay = {
  layout: 'top',
  size: 'md',
  fit: 'contain',
  caption: '',
  showOnDisplay: true,
  showOnPlayer: true,
  blurUntilReveal: false,
};

export function normalizeMediaDisplay(cfg?: Partial<QuestionMediaDisplay>): QuestionMediaDisplay {
  return {
    layout: cfg?.layout || 'top',
    size: cfg?.size || 'md',
    fit: cfg?.fit || 'contain',
    caption: cfg?.caption || '',
    showOnDisplay: cfg?.showOnDisplay ?? true,
    showOnPlayer: cfg?.showOnPlayer ?? true,
    blurUntilReveal: cfg?.blurUntilReveal ?? false,
  };
}

// ==========================================
// REUSABLE QUESTION + PHOTO STAGE RENDERER
// ==========================================
interface QuestionWithMediaProps {
  text: string;
  mediaUrl?: string;
  mediaDisplay?: QuestionMediaDisplay;
  surface: 'display' | 'player' | 'host';
  isRevealed?: boolean;
}

export const QuestionWithMedia: React.FC<QuestionWithMediaProps> = ({
  text,
  mediaUrl,
  mediaDisplay,
  surface,
  isRevealed = false,
}) => {
  const cfg = normalizeMediaDisplay(mediaDisplay);
  const hasMedia = Boolean(mediaUrl && mediaUrl.trim().length > 0);
  const shouldShowMedia =
    hasMedia &&
    (surface === 'host' ||
      (surface === 'display' && cfg.showOnDisplay !== false) ||
      (surface === 'player' && cfg.showOnPlayer !== false));

  const isBlurred =
    shouldShowMedia && Boolean(cfg.blurUntilReveal) && !isRevealed && surface !== 'host';

  const heightClass =
    surface === 'player'
      ? cfg.size === 'sm'
        ? 'max-h-36'
        : cfg.size === 'lg'
          ? 'max-h-64'
          : 'max-h-48'
      : surface === 'host'
        ? cfg.size === 'sm'
          ? 'max-h-32'
          : cfg.size === 'lg'
            ? 'max-h-56'
            : 'max-h-44'
        : cfg.size === 'sm'
          ? 'max-h-48'
          : cfg.size === 'lg'
            ? 'max-h-[400px]'
            : 'max-h-72';

  const fitClass = cfg.fit === 'cover' ? 'object-cover' : 'object-contain';

  const headingClass =
    surface === 'display'
      ? 'font-display text-3xl sm:text-4xl font-bold leading-tight text-white'
      : surface === 'player'
        ? 'font-display text-xl sm:text-2xl font-bold leading-snug text-white'
        : 'font-display text-xl font-bold text-slate-950';

  const containerClass =
    surface === 'host'
      ? 'space-y-4'
      : surface === 'display'
        ? 'bg-slate-900 border border-slate-800 rounded-2xl p-8 sm:p-10'
        : 'bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8';

  if (!shouldShowMedia) {
    return (
      <div className={containerClass}>
        <h1 className={headingClass}>{text}</h1>
      </div>
    );
  }

  // Background banner layout
  if (cfg.layout === 'background' && surface !== 'host') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-slate-700 flex flex-col justify-end ${
          surface === 'display' ? 'min-h-[280px] p-10' : 'min-h-[190px] p-6'
        }`}
      >
        <img
          src={mediaUrl}
          alt={cfg.caption || 'Ilustrasi pertanyaan'}
          className={`absolute inset-0 w-full h-full object-cover transition-all duration-500 ${
            isBlurred ? 'blur-xl scale-110' : 'blur-0 scale-100'
          }`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-slate-950/30" />
        <div className="relative z-10 space-y-2">
          {isBlurred && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" />
              Foto Rahasia — Terbuka Saat Reveal
            </span>
          )}
          <h1 className={headingClass}>{text}</h1>
          {cfg.caption && <p className="text-xs text-slate-300">{cfg.caption}</p>}
        </div>
      </div>
    );
  }

  const imageBlock = (
    <figure className="space-y-1.5 flex flex-col items-center">
      <div
        className={`relative w-full overflow-hidden rounded-xl border ${
          surface === 'host'
            ? 'border-slate-200 bg-slate-100'
            : 'border-slate-700/80 bg-slate-950/60'
        } flex items-center justify-center`}
      >
        <img
          src={mediaUrl}
          alt={cfg.caption || 'Ilustrasi pertanyaan'}
          className={`w-full ${heightClass} ${fitClass} transition-all duration-500 ${
            isBlurred ? 'blur-xl scale-105' : ''
          }`}
        />
        {isBlurred && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30">
            <span className="px-3 py-1.5 rounded-full bg-slate-950/85 border border-amber-400/60 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5">
              <EyeOff className="w-3.5 h-3.5" />
              Terbuka saat Reveal
            </span>
          </div>
        )}
      </div>
      {cfg.caption && (
        <figcaption
          className={`text-xs ${surface === 'host' ? 'text-slate-500' : 'text-slate-400'}`}
        >
          {cfg.caption}
        </figcaption>
      )}
    </figure>
  );

  // Side-by-side layout (left or right) on desktop/display
  if ((cfg.layout === 'left' || cfg.layout === 'right') && surface !== 'player') {
    return (
      <div className={containerClass}>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {cfg.layout === 'left' && <div className="md:col-span-5">{imageBlock}</div>}
          <div className="md:col-span-7">
            <h1 className={headingClass}>{text}</h1>
          </div>
          {cfg.layout === 'right' && <div className="md:col-span-5">{imageBlock}</div>}
        </div>
      </div>
    );
  }

  // Default: Top layout (also best for mobile player view)
  return (
    <div className={`${containerClass} space-y-5`}>
      {imageBlock}
      <h1 className={headingClass}>{text}</h1>
    </div>
  );
};

// ==========================================
// QUIZ BUILDER PHOTO UPLOAD & DISPLAY MANAGER
// ==========================================
interface QuestionMediaManagerProps {
  mediaUrl?: string;
  mediaDisplay?: QuestionMediaDisplay;
  onChange: (patch: { mediaUrl?: string; mediaDisplay?: QuestionMediaDisplay }) => void;
}

export const QuestionMediaManager: React.FC<QuestionMediaManagerProps> = ({
  mediaUrl,
  mediaDisplay,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);

  const cfg = normalizeMediaDisplay(mediaDisplay);

  const updateCfg = (patch: Partial<QuestionMediaDisplay>) => {
    onChange({
      mediaUrl,
      mediaDisplay: { ...cfg, ...patch },
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Pilih file gambar (PNG, JPG, WEBP, atau GIF).');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setUploadError('Ukuran gambar maksimal 6 MB.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });

      onChange({
        mediaUrl: res.url,
        mediaDisplay: cfg,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <ImageIcon className="w-4 h-4 text-blue-600" />
          <span>Foto Ilustrasi & Manajemen Display</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {uploading ? 'Mengunggah...' : mediaUrl ? 'Ganti Foto' : 'Upload Foto'}
          </button>

          <button
            type="button"
            onClick={() => setShowUrlInput((v) => !v)}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            URL Gambar
          </button>

          {mediaUrl && (
            <button
              type="button"
              onClick={() => onChange({ mediaUrl: undefined, mediaDisplay: undefined })}
              className="px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 text-xs font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          )}
        </div>
      </div>

      {showUrlInput && (
        <input
          type="url"
          value={mediaUrl || ''}
          onChange={(e) => onChange({ mediaUrl: e.target.value.trim() || undefined, mediaDisplay: cfg })}
          placeholder="Tempel URL gambar (https://... atau /uploads/...)"
          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs focus:border-blue-600 focus:outline-none"
        />
      )}

      {uploadError && (
        <p className="text-xs text-rose-600 font-medium">{uploadError}</p>
      )}

      {mediaUrl && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          {/* Live Thumbnail Preview */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-2.5">
            <img
              src={mediaUrl}
              alt={cfg.caption || 'Preview foto soal'}
              className={`w-full max-h-40 rounded-md ${
                cfg.fit === 'cover' ? 'object-cover' : 'object-contain'
              } ${cfg.blurUntilReveal ? 'blur-xs' : ''}`}
            />
            {cfg.caption && (
              <span className="text-[11px] text-slate-500 mt-1.5 text-center">{cfg.caption}</span>
            )}
          </div>

          {/* Display Management Controls */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Posisi Display
                </label>
                <select
                  value={cfg.layout}
                  onChange={(e) => updateCfg({ layout: e.target.value as MediaLayout })}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                >
                  <option value="top">Atas Soal</option>
                  <option value="left">Samping Kiri</option>
                  <option value="right">Samping Kanan</option>
                  <option value="background">Latar Banner</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ukuran Foto
                </label>
                <select
                  value={cfg.size}
                  onChange={(e) => updateCfg({ size: e.target.value as MediaSize })}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                >
                  <option value="sm">Kecil</option>
                  <option value="md">Sedang</option>
                  <option value="lg">Besar</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mode Tampil
                </label>
                <select
                  value={cfg.fit}
                  onChange={(e) => updateCfg({ fit: e.target.value as MediaFit })}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                >
                  <option value="contain">Utuh (Contain)</option>
                  <option value="cover">Penuh (Cover)</option>
                </select>
              </div>
            </div>

            <input
              type="text"
              value={cfg.caption || ''}
              onChange={(e) => updateCfg({ caption: e.target.value })}
              placeholder="Caption / keterangan foto (opsional)"
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-md text-xs focus:border-blue-600 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showOnDisplay !== false}
                  onChange={(e) => updateCfg({ showOnDisplay: e.target.checked })}
                />
                <Monitor className="w-3.5 h-3.5 text-slate-500" />
                Layar Presentasi
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showOnPlayer !== false}
                  onChange={(e) => updateCfg({ showOnPlayer: e.target.checked })}
                />
                <Smartphone className="w-3.5 h-3.5 text-slate-500" />
                HP Peserta
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.blurUntilReveal)}
                  onChange={(e) => updateCfg({ blurUntilReveal: e.target.checked })}
                />
                {cfg.blurUntilReveal ? (
                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                )}
                Blur sampai Reveal
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
