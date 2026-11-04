import type { Handler } from 'aws-lambda';

import { generateSummary } from '@oefen/summary/core';
import { errorResponse, okResponse } from '@oefen/shared/utils';

import { loadSummaryConfig } from './lib/load-config';
import { disconnectPrisma } from './lib/prisma';

type SummaryEvent = {
  checkpointId: string;
};

export const handler: Handler = async (event: SummaryEvent) => {
  const startedAt = Date.now();
  console.log('[summary] Invoke started', {
    checkpointId: event?.checkpointId ?? null,
    ssmPrefix: process.env['SSM_PREFIX'] ?? null,
  });

  try {
    await loadSummaryConfig();

    if (!event?.checkpointId) {
      console.error('[summary] Missing checkpointId — rejecting invoke');
      return errorResponse('checkpointId is required', 400);
    }

    const result = await generateSummary(event.checkpointId);

    console.log('[summary] Invoke completed', {
      durationMs: Date.now() - startedAt,
      skipped: result.skipped,
    });

    return okResponse(result);
  } catch (error) {
    console.error('[summary] Invoke failed', {
      durationMs: Date.now() - startedAt,
      checkpointId: event?.checkpointId ?? null,
      error,
    });
    return errorResponse('Summary failed');
  } finally {
    await disconnectPrisma();
  }
};
