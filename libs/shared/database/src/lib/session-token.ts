import { createHmac, timingSafeEqual } from 'node:crypto';

/** Default session lifetime in seconds: 24 hours. */
export const DEFAULT_SESSION_TTL_SECONDS = 86_400;

export type SessionTokenPayload = {
  userId: string;
  iat: number;
  exp: number;
};

export type VerifiedToken =
  | { ok: true; payload: SessionTokenPayload }
  | { ok: false; reason: 'malformed' | 'expired' | 'bad-signature' };

export type CreateSessionTokenOptions = {
  userId: string;
  now?: number;
  ttlSeconds?: number;
  secret: string;
};

export type VerifySessionTokenOptions = {
  token: string;
  now?: number;
  secret: string;
};

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

function sign(payloadSegment: string, secret: string): string {
  return base64url(createHmac('sha256', secret).update(payloadSegment).digest());
}

function segmentsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Create a signed, stateless session token.
 *
 * Format: `base64url(payload).base64url(hmac-sha256(payload, secret))`.
 * The payload carries `{ userId, iat, exp }`; the signature binds the payload
 * to the secret so it cannot be forged without knowing the secret.
 */
export function createSessionToken(
  options: CreateSessionTokenOptions,
): string {
  const { userId, secret } = options;
  if (!secret) {
    throw new Error('Session secret must not be empty');
  }
  if (!userId) {
    throw new Error('Session userId must not be empty');
  }

  const now = options.now ?? Math.floor(Date.now() / 1000);
  const ttlSeconds = options.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const exp = now + ttlSeconds;

  const payload: SessionTokenPayload = { userId, iat: now, exp };
  const payloadSegment = base64url(JSON.stringify(payload));
  const signature = sign(payloadSegment, secret);

  return `${payloadSegment}.${signature}`;
}

/**
 * Verify a session token: signature must match the secret, the token must have a
 * valid structure, and it must not be expired.
 */
export function verifySessionToken(
  options: VerifySessionTokenOptions,
): VerifiedToken {
  const { token, secret } = options;
  if (!secret) {
    throw new Error('Session secret must not be empty');
  }
  if (typeof token !== 'string') {
    return { ok: false, reason: 'malformed' };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: 'malformed' };
  }

  const [payloadSegment, signature] = parts;

  const expectedSignature = sign(payloadSegment, secret);
  if (!segmentsEqual(expectedSignature, signature)) {
    return { ok: false, reason: 'bad-signature' };
  }

  let payload: SessionTokenPayload;
  try {
    const json = Buffer.from(payloadSegment, 'base64url').toString('utf8');
    payload = JSON.parse(json) as SessionTokenPayload;
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (
    typeof payload.userId !== 'string' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    return { ok: false, reason: 'malformed' };
  }

  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (payload.exp < now) {
    return { ok: false, reason: 'expired' };
  }

  return { ok: true, payload };
}
