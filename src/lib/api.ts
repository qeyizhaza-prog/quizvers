import type { AnswerStyle } from '../types/quizverse';

let inMemoryHostToken: string | null = null;

export function setHostAuthToken(token: string | null): void {
  inMemoryHostToken = token;
}

export function getHostAuthToken(): string | null {
  return inMemoryHostToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryHostToken) {
    headers.set('Authorization', `Bearer ${inMemoryHostToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => ({}));
      if (data?.error) message = data.error;
    } else {
      const text = await res.text().catch(() => '');
      if (text) message = text;
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export interface OptionVisual {
  letter: string;
  label: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  barHex: string;
  shape: 'triangle' | 'diamond' | 'circle' | 'square' | 'hexagon';
}

export const OPTION_VISUALS: OptionVisual[] = [
  {
    letter: 'A',
    label: 'Crimson',
    bgClass: 'bg-rose-600 hover:bg-rose-500',
    borderClass: 'border-rose-500',
    textClass: 'text-rose-600',
    barHex: '#E11D48',
    shape: 'triangle',
  },
  {
    letter: 'B',
    label: 'Cobalt',
    bgClass: 'bg-blue-600 hover:bg-blue-500',
    borderClass: 'border-blue-500',
    textClass: 'text-blue-600',
    barHex: '#2563EB',
    shape: 'diamond',
  },
  {
    letter: 'C',
    label: 'Amber',
    bgClass: 'bg-amber-600 hover:bg-amber-500',
    borderClass: 'border-amber-500',
    textClass: 'text-amber-600',
    barHex: '#D97706',
    shape: 'circle',
  },
  {
    letter: 'D',
    label: 'Emerald',
    bgClass: 'bg-emerald-600 hover:bg-emerald-500',
    borderClass: 'border-emerald-500',
    textClass: 'text-emerald-600',
    barHex: '#059669',
    shape: 'square',
  },
  {
    letter: 'E',
    label: 'Indigo',
    bgClass: 'bg-indigo-600 hover:bg-indigo-500',
    borderClass: 'border-indigo-500',
    textClass: 'text-indigo-600',
    barHex: '#4F46E5',
    shape: 'hexagon',
  },
];

export function formatOptionPrefix(index: number, style: AnswerStyle): string {
  const v = OPTION_VISUALS[index % OPTION_VISUALS.length];
  return style === 'abcd' ? v.letter : `${v.letter} · ${v.label}`;
}

export function buildWsUrl(params: Record<string, string>): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = new URLSearchParams(params).toString();
  return `${proto}//${window.location.host}/ws?${qs}`;
}
