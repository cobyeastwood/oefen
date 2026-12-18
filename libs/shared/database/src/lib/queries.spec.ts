import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  getPrisma: vi.fn(),
}));

import { getPrisma } from './client';
import {
  getDeviceCredential,
  getGarminSyncState,
  listSyncableUsers,
  markSyncNeedsReauth,
  markSyncOk,
  upsertDeviceCredential,
  upsertGarminSyncState,
} from './queries';

/**
 * Phase 1: per-user credential + sync-state helpers.
 *
 * These use the getPrisma() singleton (not an injected client), so we mock the
 * client module to exercise them without a live database.
 */

function makeClient() {
  const deviceCredential = {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  };
  const garminSyncState = {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  };
  const user = {
    findMany: vi.fn(),
  };
  const client = { deviceCredential, garminSyncState, user };
  vi.mocked(getPrisma).mockResolvedValue(client as never);
  return { deviceCredential, garminSyncState, user };
}

beforeEach(() => {
  vi.mocked(getPrisma).mockReset();
});

describe('getDeviceCredential', () => {
  it('reads the credential for a user', async () => {
    const { deviceCredential } = makeClient();
    const row = { id: 'c1', userId: 'u-1' } as never;
    deviceCredential.findUnique.mockResolvedValue(row);

    const result = await getDeviceCredential('u-1');

    expect(result).toBe(row);
    expect(deviceCredential.findUnique).toHaveBeenCalledWith({
      where: { userId: 'u-1' },
    });
  });
});

describe('upsertDeviceCredential', () => {
  it('creates a credential when none exists and stamps a token update time', async () => {
    const { deviceCredential } = makeClient();
    deviceCredential.upsert.mockResolvedValue({
      id: 'c1',
      userId: 'u-1',
      garminTokenEnc: 'ENC',
      garminUsername: 'me@garmin.com',
    });

    await upsertDeviceCredential('u-1', {
      garminTokenEnc: 'ENC',
      garminUsername: 'me@garmin.com',
    });

    const call = deviceCredential.upsert.mock.calls[0]?.[0];
    expect(call.where).toEqual({ userId: 'u-1' });
    expect(call.create).toMatchObject({
      userId: 'u-1',
      garminTokenEnc: 'ENC',
      garminUsername: 'me@garmin.com',
    });
    expect(call.create.tokenUpdatedAt).toBeInstanceOf(Date);
  });

  it('omits optional fields that are not supplied on update', async () => {
    const { deviceCredential } = makeClient();
    deviceCredential.upsert.mockResolvedValue({ id: 'c1' });

    await upsertDeviceCredential('u-1', { garminTokenEnc: 'ENC' });

    const update = deviceCredential.upsert.mock.calls[0]?.[0].update;
    expect(update).toEqual({ garminTokenEnc: 'ENC' });
    expect(update).not.toHaveProperty('garminUsername');
    expect(update).not.toHaveProperty('tokenUpdatedAt');
  });
});

describe('listSyncableUsers', () => {
  it('returns only active users that have a credential', async () => {
    const { deviceCredential, user } = makeClient();

    user.findMany.mockResolvedValue([
      { id: 'u-1', status: 'active' },
      { id: 'u-2', status: 'active' },
      { id: 'u-3', status: 'paused' },
    ] as never);

    deviceCredential.findUnique
      .mockResolvedValueOnce({ id: 'c1' } as never) // u-1 has cred
      .mockResolvedValueOnce(null); // u-2 no cred

    const users = await listSyncableUsers();

    expect(users).toEqual(['u-1']);
    expect(user.findMany).toHaveBeenCalledWith({
      where: { status: 'active' },
    });
  });
});

describe('markSyncNeedsReauth / markSyncOk', () => {
  it('marks a user for re-auth after a refresh failure', async () => {
    const { garminSyncState } = makeClient();
    garminSyncState.upsert.mockResolvedValue({ id: 's1' });

    await markSyncNeedsReauth('u-1');

    const call = garminSyncState.upsert.mock.calls[0]?.[0];
    expect(call.where).toEqual({ userId: 'u-1' });
    expect(call.create).toMatchObject({
      userId: 'u-1',
      needsReauth: true,
      lastSyncStatus: 'needs_reauth',
    });
    expect(call.update).toEqual({
      needsReauth: true,
      lastSyncStatus: 'needs_reauth',
    });
  });

  it('clears the re-auth flag and records a successful sync time', async () => {
    const { garminSyncState } = makeClient();
    garminSyncState.upsert.mockResolvedValue({ id: 's1' });
    const when = new Date('2024-06-01T00:00:00.000Z');

    await markSyncOk('u-1', when);

    const call = garminSyncState.upsert.mock.calls[0]?.[0];
    expect(call.create).toMatchObject({
      userId: 'u-1',
      lastSyncAt: when,
      lastSyncStatus: 'ok',
      needsReauth: false,
    });
    expect(call.update).toEqual({
      lastSyncAt: when,
      lastSyncStatus: 'ok',
      needsReauth: false,
    });
  });

  it('upsertGarminSyncState omits fields not supplied in the patch', async () => {
    const { garminSyncState } = makeClient();
    garminSyncState.upsert.mockResolvedValue({ id: 's1' });

    await upsertGarminSyncState('u-1', { needsReauth: true });

    const update = garminSyncState.upsert.mock.calls[0]?.[0].update;
    expect(update).toEqual({ needsReauth: true });
    expect(update).not.toHaveProperty('lastSyncAt');
    expect(update).not.toHaveProperty('lastSyncStatus');
  });
});

describe('getGarminSyncState', () => {
  it('reads the sync state for a user', async () => {
    const { garminSyncState } = makeClient();
    garminSyncState.findUnique.mockResolvedValue(null);

    const state = await getGarminSyncState('u-1');

    expect(state).toBeNull();
    expect(garminSyncState.findUnique).toHaveBeenCalledWith({
      where: { userId: 'u-1' },
    });
  });
});
