import {
  GarminConnectClient,
  type GarminTokens,
} from '@oefen/garmin';
import {
  loadMasterKey,
  storeGarminCredential,
  type MasterKey,
} from '@oefen/shared/database';

export type StoreGarminLoginInput = {
  userId: string;
  username: string;
  password: string;
  /**
   * Injected 32-byte master key. Defaults to `loadMasterKey()` (SSM in
   * production). Injected for tests / non-SSM environments.
   */
  key?: MasterKey;
};

export type StoreGarminLoginResult = {
  userId: string;
  username: string;
};

/**
 * Authenticate a user against Garmin via password login and store the resulting
 * OAuth refresh token **encrypted** (A2 — the password is never persisted).
 *
 * This must run on a non-Lambda network: `sso.garmin.com` password login is
 * blocked from Lambda (429). The resulting token is then usable by the Lambda
 * worker via `connectapi` oauth2 refresh.
 */
export async function storeGarminLogin(
  input: StoreGarminLoginInput,
): Promise<StoreGarminLoginResult> {
  const key = input.key ?? loadMasterKey();

  const client = new GarminConnectClient({
    username: input.username,
    password: input.password,
  });
  await client.connect();

  const tokens: GarminTokens = client.exportTokens();
  const tokensJson = JSON.stringify(tokens);

  await storeGarminCredential(input.userId, tokensJson, {
    key,
    username: input.username,
  });

  return { userId: input.userId, username: input.username };
}
