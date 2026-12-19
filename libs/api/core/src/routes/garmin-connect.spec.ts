import { describe, expect, it, vi } from 'vitest';

vi.mock('@oefen/tracker/sync', () => ({
  storeGarminLogin: vi.fn(),
}));

vi.mock('@oefen/shared/database', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@oefen/shared/database')>();
  return { ...actual };
});

import { storeGarminLogin } from '@oefen/tracker/sync';
import { createSessionToken } from '@oefen/shared/database';

import { createGarminConnectRoute } from './garmin-connect';

const SECRET = 'test-session-secret';
const now = Math.floor(Date.now() / 1000);
const token = createSessionToken({
  userId: 'u-1',
  secret: SECRET,
  now,
});

async function makeApp() {
  return createGarminConnectRoute({ getSessionSecret: () => SECRET });
}

describe('createGarminConnectRoute', () => {
  it('POST /connect stores the token for the authenticated user', async () => {
    vi.mocked(storeGarminLogin).mockResolvedValue({
      userId: 'u-1',
      username: 'runner@garmin.com',
    } as never);

    const app = await makeApp();
    const res = await app.request(
      '/connect',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          username: 'runner@garmin.com',
          password: 'pw',
        }),
      },
    );

    expect(res.status).toBe(200);
    expect((await res.json())).toMatchObject({ ok: true, userId: 'u-1' });
    expect(storeGarminLogin).toHaveBeenCalledWith({
      userId: 'u-1',
      username: 'runner@garmin.com',
      password: 'pw',
    });
  });

  it('POST /connect requires auth', async () => {
    const app = await makeApp();
    const res = await app.request('/connect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'x', password: 'y' }),
    });
    expect(res.status).toBe(401);
  });

  it('POST /connect validates the body', async () => {
    const app = await makeApp();
    const res = await app.request(
      '/connect',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username: 'x' }),
      },
    );
    expect(res.status).toBe(400);
  });
});
