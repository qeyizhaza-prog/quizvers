import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { HostUser, PlanEntitlements } from '../types/quizverse';
import { apiFetch, setHostAuthToken } from '../lib/api';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              locale?: string;
            }
          ) => void;
          prompt: () => void;
          cancel: () => void;
        };
      };
    };
  }
}

interface HostAuthModalProps {
  onClose: () => void;
  onAuthenticated: (data: { user: HostUser; entitlements: PlanEntitlements }) => void;
}

export const HostAuthModal: React.FC<HostAuthModalProps> = ({
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string>('');
  const [googleReady, setGoogleReady] = useState(false);
  const [showGoogleSetupHint, setShowGoogleSetupHint] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = async (credential: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: HostUser;
        entitlements: PlanEntitlements;
      }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential }),
      });
      setHostAuthToken(res.token);
      onAuthenticated({ user: res.user, entitlements: res.entitlements });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Google gagal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ googleClientId: string }>('/api/auth/config')
      .then((res) => {
        if (!cancelled && res.googleClientId) {
          setGoogleClientId(res.googleClientId);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!googleClientId) return;
    let disposed = false;

    const initGsi = () => {
      if (disposed) return false;
      const gsi = window.google?.accounts?.id;
      if (!gsi || !googleBtnRef.current) return false;

      gsi.initialize({
        client_id: googleClientId,
        callback: (resp) => {
          if (resp?.credential) {
            handleGoogleCredential(resp.credential);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 380,
        text: 'continue_with',
        shape: 'rectangular',
        locale: 'id',
      });
      setGoogleReady(true);

      // Show Google One Tap prompt automatically for 1-tap Gmail login on device
      try {
        gsi.prompt();
      } catch {
        // ignore prompt suppression
      }
      return true;
    };

    if (!initGsi()) {
      const timer = window.setInterval(() => {
        if (initGsi()) {
          window.clearInterval(timer);
        }
      }, 250);
      const stopTimer = window.setTimeout(() => window.clearInterval(timer), 8000);
      return () => {
        disposed = true;
        window.clearInterval(timer);
        window.clearTimeout(stopTimer);
        window.google?.accounts?.id?.cancel();
      };
    }

    return () => {
      disposed = true;
      window.google?.accounts?.id?.cancel();
    };
  }, [googleClientId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { email, password, name, organization };
      const res = await apiFetch<{
        token: string;
        user: HostUser;
        entitlements: PlanEntitlements;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setHostAuthToken(res.token);
      onAuthenticated({ user: res.user, entitlements: res.entitlements });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (role: 'host' | 'super_admin') => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: HostUser;
        entitlements: PlanEntitlements;
      }>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setHostAuthToken(res.token);
      onAuthenticated({ user: res.user, entitlements: res.entitlements });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk akun demo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-7 relative">
        <button
          onClick={onClose}
          aria-label="Tutup dialog"
          className="absolute top-5 right-5 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <p className="text-xs font-semibold text-blue-600">QUIZVERSE Host Account</p>
          <h2 className="font-display text-2xl font-bold text-slate-950 mt-1">
            {mode === 'login' ? 'Masuk ke Host Studio' : 'Buat Akun Host Baru'}
          </h2>
        </div>

        {/* 1-Step Direct Gmail / Google Sign-In */}
        <div className="mb-5 space-y-2.5">
          {googleClientId ? (
            <div className="flex flex-col items-center">
              <div ref={googleBtnRef} className="w-full flex justify-center min-h-[44px]" />
              {!googleReady && (
                <div className="w-full py-2.5 px-4 border border-slate-300 rounded-lg text-xs text-slate-500 text-center">
                  Memuat Google Sign-In...
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowGoogleSetupHint((v) => !v)}
              className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2.5 cursor-pointer shadow-2xs"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              Lanjutkan dengan Gmail (1 Langkah)
            </button>
          )}

          {showGoogleSetupHint && !googleClientId && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-900 space-y-1 leading-relaxed">
              <p className="font-semibold">Aktifkan Login 1-Langkah Gmail:</p>
              <p>
                Tambahkan <code className="font-mono bg-white px-1 rounded">GOOGLE_CLIENT_ID</code> (OAuth 2.0 Web Client ID dari Google Cloud Credentials dengan origin{' '}
                <code className="font-mono bg-white px-1 rounded">http://localhost:3000</code>) ke file{' '}
                <code className="font-mono bg-white px-1 rounded">.env</code>, lalu refresh modal ini.
              </p>
            </div>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="px-3 text-[11px] font-medium text-slate-400">atau dengan email</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Host"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Instansi / Organisasi</label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Sekolah / Perusahaan / Komunitas"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@instansi.com"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? 'Memproses...' : mode === 'login' ? 'Masuk Studio' : 'Daftar & Masuk'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 space-y-2">
          <p className="text-xs font-medium text-slate-500">Akses Cepat Demo:</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemo('host')}
              className="py-2 px-3 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Demo Host (Pro)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemo('super_admin')}
              className="py-2 px-3 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Demo Super Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
