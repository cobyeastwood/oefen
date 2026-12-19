import { sentry } from '@sentry/hono/node';
import { Hono } from 'hono';

import { Err } from '@oefen/shared/utils';

import { checkpointsRoutes } from './routes/checkpoints';
import { goalsRoutes } from './routes/goals';
import { userRoutes } from './routes/user';

export const app = new Hono();

app.use(sentry(app));

app.route('/api/checkpoints', checkpointsRoutes);
app.route('/api/goals', goalsRoutes);
app.route('/api/user', userRoutes);

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((error, c) => {
  console.error('API error:', error);

  // Structured errors carry a machine-readable `code` the client can act on;
  // everything else falls back to a generic internal-error message.
  if (error instanceof Err) {
    return c.json({ error: error.message, code: error.code }, 500);
  }

  return c.json(
    {
      error: error instanceof Error ? error.message : 'Internal server error',
    },
    500,
  );
});
