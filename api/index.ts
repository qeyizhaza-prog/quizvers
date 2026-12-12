import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server.ts';
import { store } from '../server/store.ts';

const app = createApiApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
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
        // Persist changes to Supabase Postgres BEFORE finalizing the serverless response
        store
          .flushSupabaseNow()
          .catch(() => {})
          .finally(() => {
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
