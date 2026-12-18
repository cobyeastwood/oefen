import { describe, expect, it } from 'vitest';

import {
  createSessionToken,
  DEFAULT_SESSION_TTL_SECONDS,
  verifySessionToken,
} from './session-token';

/**
 * Phase 0: a stateless, signed session token so an authenticated identity
 * (userId) can be carried on the request without a server-side session store.
 * Format: base64url(payload).base64url(hmac). Verification is constant-time
 * and time-bounded. The signing secret is supplied by the caller (the API
 * layer resolves it from env), keeping this codec pure and testable.
 */

const SECRET = 'a-test-secret-at-least-32-bytes-long';
const SECRET_B = 'a-different-secret-at-least-32-bytes';

describe('createSessionToken / verifySessionToken', () => {
  it('round-trips the userId and embeds an expiry', () => {
    const token = createSessionToken({
      userId: 'u-1',
      now: 1_000_000,
      ttlSeconds: 3600,
      secret: SECRET,
    });

    const result = verifySessionToken({ token, now: 1_000_000, secret: SECRET });

    expect(result).toEqual({
      ok: true,
      payload: { userId: 'u-1', iat: 1_000_000, exp: 1_003_600 },
    });
  });

  it('is content-addressed: a different user yields a different token', () => {
    const a = createSessionToken({ userId: 'u-1', now: 1, ttlSeconds: 100, secret: SECRET });
    const b = createSessionToken({ userId: 'u-2', now: 1, ttlSeconds: 100, secret: SECRET });
    expect(a).not.toBe(b);
  });

  it('rejects a tampered payload as a bad signature', () => {
    const token = createSessionToken({ userId: 'u-1', now: 1, ttlSeconds: 100, secret: SECRET });
    // Corrupt the payload segment so the signature no longer matches.
    const tampered = token.slice(0, 1) + (token[1] === 'A' ? 'B' : 'A') + token.slice(2);
    const result = verifySessionToken({ token: tampered, now: 1, secret: SECRET });
    expect(result).toEqual({ ok: false, reason: 'bad-signature' });
  });

  it('rejects a token that has no signature segment', () => {
    const result = verifySessionToken({ token: 'not-a-token', now: 1, secret: SECRET });
    expect(result.ok).toBe(false);
    if (result.ok === false) {
      expect(result.reason).toBe('malformed');
    }
  });

  it('treats a token past its expiry as expired', () => {
    const token = createSessionToken({ userId: 'u-1', now: 0, ttlSeconds: 100, secret: SECRET });
    const result = verifySessionToken({ token, now: 101, secret: SECRET });
    expect(result).toEqual({ ok: false, reason: 'expired' });
  });

  it('accepts a token exactly at its expiry boundary', () => {
    const token = createSessionToken({ userId: 'u-1', now: 0, ttlSeconds: 100, secret: SECRET });
    const result = verifySessionToken({ token, now: 100, secret: SECRET });
    expect(result.ok).toBe(true);
  });

  it('applies the default TTL when none is given', () => {
    const token = createSessionToken({ userId: 'u-1', now: 0, secret: SECRET });
    const result = verifySessionToken({ token, now: 0, secret: SECRET });
    expect(result).toEqual({
      ok: true,
      payload: {
        userId: 'u-1',
        iat: 0,
        exp: DEFAULT_SESSION_TTL_SECONDS,
      },
    });
  });

  it('throws when the secret is empty', () => {
    expect(() =>
      createSessionToken({ userId: 'u-1', now: 0, secret: '' }),
    ).toThrow();
    expect(() =>
      verifySessionToken({ token: 'a.b', now: 0, secret: '' }),
    ).toThrow();
  });

  it('rejects a token signed with a different secret', () => {
    const token = createSessionToken({ userId: 'u-1', now: 0, secret: SECRET });
    const result = verifySessionToken({ token, now: 0, secret: SECRET_B });
    expect(result).toEqual({ ok: false, reason: 'bad-signature' });
  });
});
