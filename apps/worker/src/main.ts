import type { Handler } from 'aws-lambda';

import { syncAllUsers } from './lib/sync-all-users';
import { invokeSummary } from './lib/invoke-summary';
import {
  assertTokensLoaded,
  loadWorkerConfig,
  logWorkerConfigReady,
} from './lib/load-config';
import {
  captureAndPersistTokens,
  persistPendingTokens,
} from './lib/persist-garmin-tokens';
import { disconnectPrisma } from './lib/prisma';

type OkBody = Record<string, unknown>;

function okResponse(body: OkBody) {
  return {
    statusCode: 200,
    body: JSON.stringify({ ok: true, ...body }),
  };
}

async function prepareWorker(): Promise<void> {
  await loadWorkerConfig();
  logWorkerConfigReady();
  assertTokensLoaded();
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
    await prepareWorker();

    // Fan out the sync across every syncable user. Each user is independent:
    // one user's failure (including an auth failure that marks them
    // needs_reauth) never aborts the others.
    const summary = await syncAllUsers({
      onAuthenticated: captureAndPersistTokens,
      onSyncComplete: captureAndPersistTokens,
      invokeSummary,
    });

    console.log('[worker] Fan-out complete', {
      durationMs: Date.now() - startedAt,
      synced: summary.synced,
      needsReauth: summary.needsReauth,
      errors: summary.errors,
    });

    return okResponse(summary);
  } catch (error) {
    console.error('[worker] Invoke failed', {
      durationMs: Date.now() - startedAt,
      error,
    });
    // Rethrow so EventBridge Scheduler retries later (returning 500 still
    // counts as a successful invoke and skips the schedule retry policy).
    throw error;
  } finally {
    await cleanupWorker();
  }
};
