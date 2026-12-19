import {
  createSessionToken,
  verifySessionToken,
  type CreateSessionTokenOptions,
  type VerifySessionTokenOptions,
} from '@oefen/shared/database';
import { Context, type Next } from 'hono';

declare module 'hono' {
  interface ContextVariableMap {
    userId: string;
  }
}

/** Read the `Authorization: Bearer <token>` header and return the user id. */
function tokenFromHeader(c: Context): string | undefined {
  const header = c.req.header('authorization') ?? c.req.header('Authorization');
  if (!header) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : header;
}

export type AuthMiddlewareOptions = {
  getSessionSecret: () => string;
  now?: () => number;
};

/**
 * Hono middleware: verify a bearer session token and put `userId` on the
 * context. 401 when missing/invalid/expired.
 */
export function requireAuth(options: AuthMiddlewareOptions) {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  return async (c: Context, next: Next) => {
    const secret = options.getSessionSecret();
    if (!secret) {
      return c.json(
        { error: 'Auth is not configured (SESSION_SECRET missing).' },
        503,
      );
    }

    const token = tokenFromHeader(c);
    if (!token) {
      return c.json({ error: 'Authentication required.' }, 401);
    }

    const verified = verifySessionToken({
      token,
      secret,
      now: now(),
    });

    if (verified.ok === false) {
      return c.json(
        { error: `Invalid session: ${verified.reason}` },
        401,
      );
    }

    c.set('userId', verified.payload.userId);
    await next();
  };
}

/** Re-export the session-token helpers for callers that build sessions. */
export {
  createSessionToken,
  verifySessionToken,
  type CreateSessionTokenOptions,
  type VerifySessionTokenOptions,
};
