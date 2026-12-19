import { sentry } from '@sentry/hono/node';
import { Hono } from 'hono';

import { createAuthRoutes } from './routes/auth';
import type { AuthMiddlewareOptions } from './lib/auth-middleware';
import { goalsRoutes } from './routes/goals';
import { createGarminConnectRoute } from './routes/garmin-connect';
import { userRoutes } from './routes/user';

/**
 * Build the API app. `getSessionSecret` is injected so the app is testable
 * without env; in production it reads `SESSION_SECRET` lazily so a missing
 * secret fails per-request rather than at module load.
 */
export function createApp(opts?: { getSessionSecret?: () => string }) {
  const app = new Hono();

  app.use(sentry(app));

  const getSessionSecret =
    opts?.getSessionSecret ?? (() => process.env['SESSION_SECRET'] ?? '');

  const authOptions: AuthMiddlewareOptions = { getSessionSecret };

  app.route('/api/goals', goalsRoutes(authOptions));
  app.route('/api/user', userRoutes(authOptions));
  app.route('/api/auth', createAuthRoutes(getSessionSecret));
  app.route('/api/garmin', createGarminConnectRoute(authOptions));

  app.notFound((c) => c.json({ error: 'Not found' }, 404));

  app.onError((error, c) => {
    console.error('API error:', error);
    return c.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      500,
    );
  });

  return app;
}

/**
 * The Hono app instance mounted by the web/server handlers.
 */
export const app = createApp();
