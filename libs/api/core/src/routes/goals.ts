import { Hono } from 'hono';

import { getActiveGoalTip } from '@oefen/shared/database';
import { parseSetGoalInput, setGoal } from '@oefen/tracker/core';

import { requireAuth } from '../lib/auth-middleware';
import type { AuthMiddlewareOptions } from '../lib/auth-middleware';

/**
 * Build the goals routes for a single authenticated user. The `requireAuth`
 * middleware resolves `userId` from the bearer token and scopes every query to
 * that user.
 */
export function goalsRoutes(options: AuthMiddlewareOptions) {
  const routes = new Hono();

  routes.use('*', requireAuth(options));

  routes.get('/', async (c) => {
    const userId = c.get('userId');
    const tip = await getActiveGoalTip(userId);
    return c.json({
      goals: tip
        ? [
            {
              ...tip,
              createdAt: tip.createdAt.toISOString(),
              effectiveFrom: tip.effectiveFrom.toISOString(),
              deadline: tip.deadline?.toISOString() ?? null,
            },
          ]
        : [],
    });
  });

  routes.post('/', async (c) => {
    const userId = c.get('userId');
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
    const parsed = parseSetGoalInput(body);
    if (parsed.ok === false) {
      return c.json({ error: parsed.error }, 400);
    }

    return c.json(await setGoal(parsed.input, userId), 201);
  });

  return routes;
}
