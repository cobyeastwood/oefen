import { Hono } from 'hono';

import { storeGarminLogin } from '@oefen/tracker/sync';

import { requireAuth } from '../lib/auth-middleware';
import type { AuthMiddlewareOptions } from '../lib/auth-middleware';

/**
 * Garmin connect route.
 *
 * `POST /connect` authenticates the user against Garmin via password login and
 * stores the resulting OAuth refresh token **encrypted** (A2 — the password is
 * never persisted). This MUST run on a non-Lambda network: `sso.garmin.com`
 * password login is blocked from Lambda (429). The worker later uses the stored
 * token via `connectapi` oauth2 refresh.
 */
export function createGarminConnectRoute(options: AuthMiddlewareOptions) {
  const routes = new Hono();

  routes.use('*', requireAuth(options));

  routes.post('/connect', async (c) => {
    const userId = c.get('userId');
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));

    const username = typeof body['username'] === 'string' ? body['username'] : undefined;
    const password =
      typeof body['password'] === 'string' ? body['password'] : undefined;

    if (!username || !password) {
      return c.json(
        { error: 'username and password are required' },
        400,
      );
    }

    const result = await storeGarminLogin({
      userId,
      username,
      password,
    });

    return c.json({ ok: true, ...result });
  });

  return routes;
}
