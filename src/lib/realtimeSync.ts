import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { apiFetch } from './api';

let clientPromise: Promise<SupabaseClient | null> | null = null;

async function getSupabaseRealtimeClient(): Promise<SupabaseClient | null> {
  if (!clientPromise) {
    clientPromise = apiFetch<{ supabaseUrl?: string; supabasePublishableKey?: string }>(
      '/api/auth/config'
    )
      .then((cfg) => {
        if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) return null;
        return createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
          realtime: {
            params: {
              eventsPerSecond: 10,
            },
          },
        });
      })
      .catch(() => null);
  }
  return clientPromise;
}

/**
 * Subscribe to instant game state change broadcasts via Supabase Realtime WebSocket.
 * Dramatically cuts Vercel Serverless invocations (>95% reduction vs 1s HTTP polling).
 */
export function subscribePinRealtime(
  pin: string,
  callbacks: {
    onStateChanged: () => void;
    onStatusChange?: (connected: boolean) => void;
  }
): () => void {
  let disposed = false;
  let channel: RealtimeChannel | null = null;
  let supabaseRef: SupabaseClient | null = null;
  let debounceTimer: number | null = null;

  const triggerDebounced = () => {
    if (disposed) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      if (!disposed) callbacks.onStateChanged();
    }, 120);
  };

  void getSupabaseRealtimeClient().then((sb) => {
    if (disposed || !sb) return;
    supabaseRef = sb;
    const topic = `quizverse:pin:${pin.trim().toUpperCase()}`;
    channel = sb
      .channel(topic)
      .on('broadcast', { event: 'state_changed' }, () => {
        triggerDebounced();
      })
      .subscribe((status) => {
        if (disposed) return;
        callbacks.onStatusChange?.(status === 'SUBSCRIBED');
      });
  });

  return () => {
    disposed = true;
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    if (channel && supabaseRef) {
      void supabaseRef.removeChannel(channel);
    }
  };
}
