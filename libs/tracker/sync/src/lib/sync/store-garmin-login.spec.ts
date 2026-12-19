import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  storeGarminCredential,
  loadMasterKey,
} from '@oefen/shared/database';

vi.mock('@oefen/garmin', () => ({
  GarminConnectClient: vi.fn(),
}));

vi.mock('@oefen/shared/database', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@oefen/shared/database')>();
  return {
    ...actual,
    storeGarminCredential: vi.fn(),
    loadMasterKey: vi.fn(),
  };
});

import { GarminConnectClient } from '@oefen/garmin';
import { storeGarminLogin } from './store-garmin-login';

const fakeTokens = {
  oauth1: { oauth_token: 'o1', oauth_token_secret: 'o1s' },
  oauth2: { access_token: 'a2', refresh_token: 'r2', token_type: 'bearer' },
};

describe('storeGarminLogin', () => {
  beforeEach(() => {
    vi.mocked(storeGarminCredential).mockReset().mockResolvedValue(undefined as never);
    vi.mocked(loadMasterKey).mockReset().mockReturnValue('KEY' as never);
  });

  it('logs in with the password, exports tokens, and stores them encrypted', async () => {
    const connect = vi.fn().mockResolvedValue(undefined);
    const exportTokens = vi.fn().mockReturnValue(fakeTokens);
    vi.mocked(GarminConnectClient).mockImplementation(
      () => ({ connect, exportTokens }) as never,
    );

    const result = await storeGarminLogin({
      userId: 'u-1',
      username: 'runner@garmin.com',
      password: 's3cret',
    });

    expect(connect).toHaveBeenCalledTimes(1);
    expect(storeGarminCredential).toHaveBeenCalledWith(
      'u-1',
      JSON.stringify(fakeTokens),
      expect.objectContaining({
        key: 'KEY',
        username: 'runner@garmin.com',
      }),
    );
    expect(result).toEqual({ userId: 'u-1', username: 'runner@garmin.com' });
  });

  it('accepts an injected master key (tests / non-SSM env)', async () => {
    vi.mocked(loadMasterKey).mockReset();
    const connect = vi.fn().mockResolvedValue(undefined);
    const exportTokens = vi.fn().mockReturnValue(fakeTokens);
    vi.mocked(GarminConnectClient).mockImplementation(
      () => ({ connect, exportTokens }) as never,
    );

    await storeGarminLogin({
      userId: 'u-2',
      username: 'x@y.com',
      password: 'p',
      key: 'INJECTED' as never,
    });

    expect(loadMasterKey).not.toHaveBeenCalled();
    expect(storeGarminCredential).toHaveBeenCalledWith(
      'u-2',
      expect.any(String),
      expect.objectContaining({ key: 'INJECTED', username: 'x@y.com' }),
    );
  });

  it('does not surface the password in the stored credential', async () => {
    const connect = vi.fn().mockResolvedValue(undefined);
    const exportTokens = vi.fn().mockReturnValue(fakeTokens);
    vi.mocked(GarminConnectClient).mockImplementation(
      () => ({ connect, exportTokens }) as never,
    );

    await storeGarminLogin({
      userId: 'u-3',
      username: 'no-pw@x.com',
      password: 'supersecret',
    });

    const call = vi.mocked(storeGarminCredential).mock.calls[0];
    // Only tokens + username reach storage; the password never does.
    expect(call?.[1]).not.toContain('supersecret');
    expect(call?.[2]).not.toContain('supersecret');
  });
});
