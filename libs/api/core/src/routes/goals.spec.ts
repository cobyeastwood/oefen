import { describe, expect, it, vi } from 'vitest';

vi.mock('@oefen/shared/database', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@oefen/shared/database')>();
  return {
    ...actual,
    getActiveGoalTip: vi.fn(async (userId: string) =>
      userId === 'u-1'
        ? {
            id: 'g1',
            tipType: 'weekly_distance',
            userId,
            createdAt: new Date(),
            effectiveFrom: new Date(),
            deadline: null,
          }
        : null,
    ),
  };
});

import { createSessionToken } from '@oefen/shared/database';
import { goalsRoutes } from './goals';

const SECRET = 'test-session-secret';

describe('goalsRoutes', () => {
  it('scopes the active goal to the authenticated user', async () => {
    const app = goalsRoutes({
      getSessionSecret: () => SECRET,
    });
    const token = createSessionToken({ userId: 'u-1', secret: SECRET });

    const res = await app.request('/', {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { goals: unknown[] };
    expect(body.goals).toHaveLength(1);
  });

  it('returns 401 when unauthenticated', async () => {
    const app = goalsRoutes({
      getSessionSecret: () => SECRET,
    });
    const res = await app.request('/');
    expect(res.status).toBe(401);
  });
});
