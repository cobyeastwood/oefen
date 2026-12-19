import { Hono } from 'hono';

import {
  createSessionToken,
  getUser,
  normalizePhoneE164,
  upsertUser,
  verifySessionToken,
} from '@oefen/shared/database';

import { requireAuth } from '../lib/auth-middleware';
import type { AuthMiddlewareOptions } from '../lib/auth-middleware';

/**
 * Auth routes: issue and verify stateless session tokens.
 *
 * `POST /login` takes a user id and (optionally) phone, ensures the user row
 * exists, and returns a signed session token. `GET /me` requires a valid bearer
 * token. `POST /logout` is a no-op (stateless — the client discards the token).
 * `GET /me-check` is public and reports whether a token validates.
 */
export function createAuthRoutes(getSessionSecret: () => string) {
  const now = () => Math.floor(Date.now() / 1000);
  const routes = new Hono();
  const authOptions: AuthMiddlewareOptions = { getSessionSecret, now };

  routes.post('/login', async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
    const userId = typeof body['userId'] === 'string' ? body['userId'] : undefined;
    const phone =
      typeof body['phone'] === 'string' ? body['phone'] : undefined;

    if (!userId) {
      return c.json({ error: 'userId is required' }, 400);
    }

    const user = await getUser(userId);
    if (phone !== undefined) {
      // Best-effort phone update when supplied; ignore normalization failures.
      const normalized = normalizePhoneE164(phone);
      if (normalized) {
        await upsertUser(userId, { phoneE164: normalized });
      }
    }

    const secret = getSessionSecret();
    const token = createSessionToken({ userId, secret, now: now() });
    return c.json({
      user: {
        id: user.id,
        phoneE164: user.phoneE164,
        status: user.status,
      },
      token,
    });
  });

  routes.post('/logout', requireAuth(authOptions), async (c) => {
    // Stateless: the client discards the token. Respond 200 regardless.
    return c.json({ ok: true });
  });

  routes.get('/me', requireAuth(authOptions), async (c) => {
    const userId = c.get('userId');
    const user = await getUser(userId);
    return c.json({
      user: {
        id: user.id,
        phoneE164: user.phoneE164,
        status: user.status,
      },
    });
  });

  routes.get('/me-check', async (c) => {
    // Public endpoint: does a token validate? (used by the UI to probe session.)
    const secret = getSessionSecret();
    const header = c.req.header('authorization') ?? c.req.header('Authorization');
    const token = header
      ? (/^Bearer\s+(.+)$/i.exec(header.trim())?.[1] ?? header)
      : undefined;
    if (!token) {
      return c.json({ ok: false, reason: 'missing' });
    }
    const verified = verifySessionToken({ token, secret, now: now() });
    if (verified.ok === false) {
      return c.json({ ok: false, reason: verified.reason });
    }
    return c.json({ ok: true, userId: verified.payload.userId });
  });

  return routes;
}

/** Attach the requireAuth guard to an authenticated sub-route set. */
export function withAuth(options: AuthMiddlewareOptions) {
  return requireAuth(options);
}
