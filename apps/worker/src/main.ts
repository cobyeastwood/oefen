import type { Handler } from 'aws-lambda';
import { PrismaClientInitializationError } from '@prisma/client/runtime/library';
import { getUser, isUserSyncEnabled } from '@oefen/shared/database';
import { errorResponse, okResponse } from '@oefen/shared/utils';
import { syncGarmin } from '@oefen/tracker/sync';

import { invokeSummary } from './lib/invoke-summary';
import {
  NonRetryableError,
  assertTokensLoaded,
  loadWorkerConfig,
  logWorkerConfigReady,
} from './lib/load-config';
import {
  captureAndPersistTokens,
  persistPendingTokens,
} from './lib/persist-garmin-tokens';
import { disconnectPrisma } from './lib/prisma';

type SyncUser = Awaited<ReturnType<typeof getUser>>;

function isNonRetryable(error: unknown): boolean {
  // Explicit config errors thrown by loadWorkerConfig/assertTokensLoaded.
  if (error instanceof NonRetryableError) return true;
  // Prisma init failures (bad DB URL, DNS) — honour Prisma's own retryable flag
  // if it's ever set; otherwise treat init errors as permanent.
  if (error instanceof PrismaClientInitializationError) return error.retryable !== true;
  return false;
}

async function runGarminSync(user: SyncUser, startedAt: number) {
  const result = await syncGarmin(user, {
    onAuthenticated: captureAndPersistTokens,
    onSyncComplete: captureAndPersistTokens,
    invokeSummary,
  });

  console.log('[worker] Sync completed', {
    durationMs: Date.now() - startedAt,
    fetched: result.fetched,
    ingested: result.ingested,
    skipped: result.skipped,
    wellness: result.wellness,
    detectorsCreated: result.detectors.createdCount,
    lastSyncAt: result.lastSyncAt,
  });

  return result;
}

async function cleanupWorker(): Promise<void> {
  await persistPendingTokens();
  await disconnectPrisma();
}

export const handler: Handler = async (event) => {
  const startedAt = Date.now();
  console.log('[worker] Invoke started', {
    hasEvent: event != null,
    ssmPrefix: process.env['SSM_PREFIX'] ?? null,
    summaryFunction: process.env['SUMMARY_FUNCTION_NAME'] ?? null,
  });

  try {
    await loadWorkerConfig();
    logWorkerConfigReady();
    assertTokensLoaded();

    const user = await getUser();
    if (!isUserSyncEnabled(user.status)) {
      console.log('[worker] Sync skipped — user status not enabled', {
        status: user.status,
      });
      return okResponse({ skipped: true, reason: user.status });
    }

    const result = await runGarminSync(user, startedAt);
    return okResponse(result);
  } catch (error) {
    console.error('[worker] Sync failed', {
      durationMs: Date.now() - startedAt,
      error,
    });
    if (isNonRetryable(error)) {
      // Return instead of throwing — retrying a config/init failure wastes
      // the EventBridge retry budget with no chance of recovery.
      return errorResponse((error as Error).message);
    }
    // Throw so EventBridge Scheduler retries transient failures.
    throw error;
  } finally {
    await cleanupWorker();
  }
};
