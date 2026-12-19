import { describe, expect, it, vi } from 'vitest';

// Mock the collaborator modules so the loop is deterministic and hermetic.
vi.mock('@oefen/tracker/sync', () => ({
  syncGarmin: vi.fn(),
}));

vi.mock('@oefen/garmin', () => ({
  isAuthError: vi.fn(),
}));

vi.mock('@oefen/shared/database', () => ({
  listSyncableUsers: vi.fn(),
  markSyncNeedsReauth: vi.fn(async () => ({})),
  markSyncOk: vi.fn(async () => ({})),
}));

import { syncGarmin } from '@oefen/tracker/sync';
import { isAuthError } from '@oefen/garmin';
import {
  listSyncableUsers,
  markSyncNeedsReauth,
  markSyncOk,
} from '@oefen/shared/database';
import { syncAllUsers } from './sync-all-users';

const okResult = {
  fetched: 1,
  ingested: 1,
  skipped: 0,
  wellness: { upserted: 1 },
  detectors: { createdCount: 0 },
  lastSyncAt: new Date().toISOString(),
} as never;

function authError() {
  return Object.assign(new Error('unauthorized'), {
    response: { status: 401 },
  });
}

describe('syncAllUsers', () => {
  beforeEach(() => {
    vi.mocked(syncGarmin).mockReset();
    vi.mocked(isAuthError).mockReset().mockReturnValue(false);
    vi.mocked(listSyncableUsers).mockReset().mockResolvedValue([]);
    vi.mocked(markSyncNeedsReauth).mockReset().mockResolvedValue({} as never);
    vi.mocked(markSyncOk).mockReset().mockResolvedValue({} as never);
  });

  it('syncs each syncable user and records ok for successes', async () => {
    vi.mocked(listSyncableUsers).mockResolvedValue(['u-1', 'u-2']);
    vi.mocked(syncGarmin).mockResolvedValue(okResult);

    const summary = await syncAllUsers();

    expect(summary.synced).toBe(2);
    expect(summary.needsReauth).toEqual([]);
    expect(syncGarmin).toHaveBeenCalledTimes(2);
    expect(markSyncOk).toHaveBeenCalledTimes(2);
    expect(markSyncOk).toHaveBeenCalledWith('u-1', expect.any(Date));
    expect(markSyncOk).toHaveBeenCalledWith('u-2', expect.any(Date));
  });

  it('isolates one user’s auth failure: marks needs_reauth and continues', async () => {
    vi.mocked(listSyncableUsers).mockResolvedValue(['u-1', 'u-2']);
    vi.mocked(syncGarmin).mockImplementation(async (user: { id: string }) => {
      if (user.id === 'u-1') throw authError();
      return okResult;
    });
    vi.mocked(isAuthError).mockImplementation((e: unknown) =>
      (e as { response?: { status?: number } }).response?.status === 401,
    );

    const summary = await syncAllUsers();

    // Both users were attempted; u-1 failed but u-2 still ran.
    expect(summary.synced).toBe(1);
    expect(summary.needsReauth).toEqual(['u-1']);
    expect(syncGarmin).toHaveBeenCalledTimes(2);
    expect(markSyncNeedsReauth).toHaveBeenCalledWith('u-1');
    expect(markSyncOk).toHaveBeenCalledWith('u-2', expect.any(Date));
  });

  it('does not flag needs_reauth for non-auth (transient) errors', async () => {
    vi.mocked(listSyncableUsers).mockResolvedValue(['u-1']);
    vi.mocked(syncGarmin).mockRejectedValue(new Error('network boom'));
    vi.mocked(isAuthError).mockReturnValue(false);

    const summary = await syncAllUsers();

    expect(summary.synced).toBe(0);
    expect(summary.needsReauth).toEqual([]);
    expect(summary.errors).toEqual(['u-1']);
    expect(markSyncNeedsReauth).not.toHaveBeenCalled();
  });

  it('records per-user errors and does not throw', async () => {
    vi.mocked(listSyncableUsers).mockResolvedValue(['u-1', 'u-2']);
    vi.mocked(syncGarmin).mockRejectedValue(new Error('boom'));
    vi.mocked(isAuthError).mockReturnValue(false);

    let thrown: unknown;
    try {
      await syncAllUsers();
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeUndefined();
    // No single user's failure rethrows and aborts the whole fan-out.
    expect(syncGarmin).toHaveBeenCalledTimes(2);
  });
});
