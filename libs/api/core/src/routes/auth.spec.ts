import { describe, expect, it, vi } from 'vitest';

vi.mock('@oefen/shared/database', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@oefen/shared/database')>();
  return {
    ...actual,
    getUser: vi.fn(async (userId: string) => ({
      id: userId,
      phoneE164: '+15551234567',
      status: 'active',
    })),
    upsertUser: vi.fn(async (userId: string, patch: Record<string, unknown>) => ({
      id: userId,
      phoneE164:
        (patch['phoneE164'] as string | null | undefined) ?? null,
      status: (patch['status'] as string | undefined) ?? 'active',
    })),
    normalizePhoneE164: vi.fn((p: string) =>
      p === '+15551234567' ? '+15551234567' : null,
    ),
  };
});

import { createAuthRoutes } from './auth';
import { createSessionToken } from '@oefen/shared/database';

const SECRET = 'test-session-secret';
const now = Math.floor(Date.now() / 1000);

async function makeApp() {
  const app = createAuthRoutes(() => SECRET);
  return app;
}

function tokenFor(userId: string) {
  return createSessionToken({ userId, secret: SECRET, now });
}

describe('createAuthRoutes', () => {
  it('POST /login issues a session token for the user', async () => {
    const app = await makeApp();
    const res = await app.request(
      '/login',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'u-1' }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      token: string;
      user: { id: string };
    };
    expect(body.token).toMatch(/^[^.]+\.[^.]+$/);
    expect(body.user.id).toBe('u-1');
  });

  it('POST /login requires userId', async () => {
    const app = await makeApp();
    const res = await app.request(
      '/login',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) },
    );
    expect(res.status).toBe(400);
  });

  it('GET /me-check validates a good token', async () => {
    const app = await makeApp();
    const token = tokenFor('u-2');
    const res = await app.request(
      '/me-check',
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(res.status).toBe(200);
    expect((await res.json())).toEqual({ ok: true, userId: 'u-2' });
  });

  it('GET /me-check rejects a bad token', async () => {
    const app = await makeApp();
    const res = await app.request(
      '/me-check',
      { headers: { authorization: 'Bearer not-a-token' } },
    );
    expect((await res.json())).toMatchObject({ ok: false });
  });
});
