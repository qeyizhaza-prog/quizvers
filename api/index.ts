import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server.ts';
import { gameEngine } from '../server/gameEngine.ts';
import { store } from '../server/store.ts';

const app = createApiApp();

function restoreOriginalApiUrl(req: IncomingMessage): void {
  const rawUrl = req.url || '/api/health';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      const cleanPath = rewrittenPath.replace(/^\/+/, '');
      req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // keep rawUrl
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  restoreOriginalApiUrl(req);

  // Always load latest state from Supabase Postgres before handling serverless request
  await store.ensureFreshFromSupabase();

  const method = (req.method || 'GET').toUpperCase();
  const isMutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

  await new Promise<void>((resolve) => {
    const originalEnd = res.end.bind(res);
    let ended = false;

    const finishResponse = (...args: Parameters<typeof res.end>) => {
      if (ended) return res;
      ended = true;
      if (isMutating) {
        // Persist changes to Supabase Postgres AND send Realtime broadcast BEFORE finalizing response
        Promise.allSettled([store.flushSupabaseNow(), gameEngine.flushRealtimeBroadcasts()]).finally(() => {
          originalEnd(...args);
          resolve();
        });
        return res;
      }
      originalEnd(...args);
      resolve();
      return res;
    };

    res.end = finishResponse as typeof res.end;
    res.on('close', () => resolve());
    app(req as never, res as never);
  });
}
