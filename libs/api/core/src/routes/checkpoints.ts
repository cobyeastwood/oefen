import { Hono } from 'hono';

import {
  listProgressCheckpoints,
  listSummaries,
  serializeProgressCheckpoint,
} from '@oefen/shared/database';

export const checkpointsRoutes = new Hono();

checkpointsRoutes.get('/', async (c) => {
  const [checkpoints, summaries] = await Promise.all([
    listProgressCheckpoints(),
    listSummaries(),
  ]);

  const byCheckpointId = new Map(
    summaries.map((summary) => [summary.checkpointId, summary]),
  );

  return c.json({
    checkpoints: checkpoints.map((checkpoint) =>
      serializeProgressCheckpoint(
        checkpoint,
        byCheckpointId.get(checkpoint.id) ?? null,
      ),
    ),
  });
});
