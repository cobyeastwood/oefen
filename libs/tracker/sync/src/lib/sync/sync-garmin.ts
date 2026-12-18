import type { GarminConnectClient } from '@oefen/garmin';
import { connectForSync } from './connect-garmin';
import { fetchRunningActivities } from './fetch-running-activities';
import { ingestActivities } from './ingest-activities';
import { runDetectors } from '../checkpoints/detectors';
import type { SummaryInvoker } from '../checkpoints/invoke-summary';
import { syncWellness } from './sync-wellness';
import type { SyncUser } from './types';

export type SyncGarminOptions = {
  /** Called right after Garmin auth (token load or password login). */
  onAuthenticated?: (client: GarminConnectClient) => void | Promise<void>;
  /** Called after sync finishes successfully (e.g. persist refreshed tokens). */
  onSyncComplete?: (client: GarminConnectClient) => void | Promise<void>;
  /** App-supplied summary kickoff (e.g. invoke summary Lambda). */
  invokeSummary?: SummaryInvoker;
  /** Watermark override for tests; defaults to now. */
  createdAt?: Date;
};

/**
 * Run the full Garmin sync pipeline for a single user.
 *
 * The user id threads through every DB write/read so one user's activities,
 * sessions and wellness never land in another user's rows.
 */
export async function syncGarmin(
  user: SyncUser,
  options?: SyncGarminOptions,
) {
  const userId = user.id;
  const now = options?.createdAt ?? new Date();

  // Connect using this user's stored encrypted token (falls back to env for the
  // legacy single-user path).
  const client = await connectForSync(userId);
  await options?.onAuthenticated?.(client);

  const { activities, knownActivityIds } = await fetchRunningActivities(
    client,
    now,
    { userId },
  );
  const { ingested, skipped } = await ingestActivities(
    activities,
    knownActivityIds,
    userId,
  );
  const wellness = await syncWellness(client, activities, now, { userId });
  const detectors = await runDetectors(now, {
    invokeSummary: options?.invokeSummary,
    userId,
  });

  await options?.onSyncComplete?.(client);

  console.log('[sync] pipeline complete', {
    user: userId,
    fetched: activities.length,
    ingested,
    skipped,
    wellness: wellness.upserted,
    detectorsCreated: detectors.createdCount,
  });

  return {
    fetched: activities.length,
    ingested,
    skipped,
    wellness,
    detectors,
    lastSyncAt: now.toISOString(),
  };
}
