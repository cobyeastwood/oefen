import {
  createGarminClientFromEnv,
  type GarminConnectClient,
} from '@oefen/garmin';
import { loadGarminCredential, loadMasterKey } from '@oefen/shared/database';

/**
 * Connect Garmin using the user's stored, decrypted OAuth refresh token.
 *
 * The Garmin password is never stored (A2): only the refresh token. We restore
 * it into `GARMIN_TOKENS` so the env-based client picks it up and refreshes
 * oauth2 via `connectapi` (no SSO). Throws when the user has no stored
 * credential — callers fall back to the env / legacy path.
 */
export async function connectGarminForUser(userId: string): Promise<GarminConnectClient> {
  const key = loadMasterKey();
  const stored = await loadGarminCredential(userId, key);
  if (!stored) {
    throw new Error(`No stored Garmin credential for user ${userId}`);
  }

  // Restore this user's tokens into the env the env-based client reads.
  process.env['GARMIN_TOKENS'] = stored.tokensJson;

  const client = createGarminClientFromEnv();
  await client.connect();
  return client;
}

/**
 * Connect Garmin for a sync run. Prefers the user's stored token; falls back to
 * the environment credential (dev / the legacy 'default' single-user path).
 */
export async function connectForSync(userId: string): Promise<GarminConnectClient> {
  try {
    return await connectGarminForUser(userId);
  } catch (error) {
    console.warn(
      '[connect] no stored credential, falling back to env:',
      error instanceof Error ? error.message : error,
      { userId },
    );
    const client = createGarminClientFromEnv();
    await client.connect();
    return client;
  }
}

/**
 * Connect to Garmin Connect using env credentials (SSM tokens when present).
 *
 * Legacy single-user entrypoint. Delegates to the per-user sync connector for
 * the 'default' user so the worker and dev paths share one code path.
 */
export async function connectGarmin(): Promise<GarminConnectClient> {
  return connectForSync('default');
}
