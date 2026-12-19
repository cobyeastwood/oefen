import { isAuthError } from '@oefen/garmin';
import {
  listSyncableUsers,
  markSyncNeedsReauth,
  markSyncOk,
} from '@oefen/shared/database';
import { syncGarmin } from '@oefen/tracker/sync';
import type { SyncGarminOptions, SyncUser } from '@oefen/tracker/sync';

/**
 * Result of syncing one user in the fan-out.
 */
export type SyncUserResult =
  | {
      userId: string;
      status: 'ok';
      lastSyncAt: string;
      result: Awaited<ReturnType<typeof syncGarmin>>;
    }
  | {
      userId: string;
      status: 'needs_reauth';
      error: unknown;
    }
  | {
      userId: string;
      status: 'error';
      error: unknown;
    };

export type SyncAllUsersOptions = Omit<SyncGarminOptions, 'createdAt'> & {
  /** Users to sync. Defaults to `listSyncableUsers()`. */
  userIds?: string[];
  /** Watermark per user (defaults to the user's last sync time / now). */
  watermarkFor?: (userId: string) => Date | string | undefined;
};

export type SyncAllUsersSummary = {
  synced: number;
  needsReauth: string[];
  errors: string[];
  results: SyncUserResult[];
};

/**
 * Fan out the Garmin sync across every syncable user.
 *
 * Each user is synced independently with its own try/catch so one user's
 * failure (including an auth failure) never aborts the others. Auth failures
 * mark the user `needs_reauth` (so the UI prompts a reconnect); transient
 * errors are recorded but do not flag re-auth.
 */
export async function syncAllUsers(
  options: SyncAllUsersOptions = {},
): Promise<SyncAllUsersSummary> {
  const userIds =
    options.userIds ?? (await listSyncableUsers());

  const results: SyncUserResult[] = [];
  const needsReauth: string[] = [];
  const errors: string[] = [];
  let synced = 0;

  for (const userId of userIds) {
    const watermark = options.watermarkFor?.(userId);
    const user: SyncUser = {
      id: userId,
      createdAt: watermark ?? new Date(),
    };

    try {
      const result = await syncGarmin(user, {
        onAuthenticated: options.onAuthenticated,
        onSyncComplete: options.onSyncComplete,
        invokeSummary: options.invokeSummary,
      });

      await markSyncOk(userId, new Date());
      synced += 1;
      results.push({
        userId,
        status: 'ok',
        lastSyncAt: result.lastSyncAt,
        result,
      });
    } catch (error) {
      if (isAuthError(error)) {
        await markSyncNeedsReauth(userId);
        needsReauth.push(userId);
        results.push({ userId, status: 'needs_reauth', error });
      } else {
        errors.push(userId);
        results.push({ userId, status: 'error', error });
      }
      // Continue: a single user's failure must not abort the fan-out.
      console.warn('[worker] user sync failed', {
        userId,
        auth: isAuthError(error),
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  return { synced, needsReauth, errors, results };
}
