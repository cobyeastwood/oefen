import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  getPrisma: vi.fn(),
}));

import { getPrisma } from './client';
import { generateMasterKey } from './encryption';
import { DEFAULT_USER_ID } from './user';
import {
  createCheckpoint,
  createGoal,
  createSession,
  findCheckpointByPeriod,
  findMergeCandidate,
  getActiveGoalTip,
  getCheckpointById,
  getDeviceCredential,
  getGarminSyncState,
  listActiveGoals,
  listCheckpointsForGoal,
  listKnownActivityIds,
  listSessions,
  listSessionsInPeriod,
  listSyncableUsers,
  loadGarminCredential,
  markSyncNeedsReauth,
  markSyncOk,
  storeGarminCredential,
  upsertActivity,
  upsertDeviceCredential,
  upsertGarminSyncState,
  upsertWellness,
} from './queries';

const masterKey = Buffer.from(generateMasterKey(), 'base64url');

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

describe('storeGarminCredential / loadGarminCredential (encrypted round-trip)', () => {
  type StoredRow = {
    id: string;
    garminTokenEnc: string;
    garminUsername: string | null;
  };

  it('stores encrypted token JSON and decrypts it back, without leaking the plaintext', async () => {
    const tokensJson = JSON.stringify({ oauth1: 'a', oauth2: 'b' });
    let stored: StoredRow | null = null;

    // upsert (store) writes ciphertext; findUnique (load) returns that row.
    const { deviceCredential } = makeClient();
    deviceCredential.upsert.mockImplementation(
      async (args: { create: Omit<StoredRow, 'id'> }) => {
        stored = { id: 'c1', ...args.create };
        return stored;
      },
    );
    deviceCredential.findUnique.mockImplementation(async () => stored);

    await storeGarminCredential('u-1', tokensJson, {
      key: masterKey,
      username: 'me@garmin.com',
    });

    // The plaintext refresh token must NOT be present at rest.
    expect(stored).not.toBeNull();
    if (stored) {
      expect(stored.garminTokenEnc).not.toContain(tokensJson);
      expect(stored.garminUsername).toBe('me@garmin.com');
    }

    const loaded = await loadGarminCredential('u-1', masterKey);
    expect(loaded).toEqual({ tokensJson, username: 'me@garmin.com' });
  });

  it('loadGarminCredential returns null when no credential exists', async () => {
    const { deviceCredential } = makeClient();
    deviceCredential.findUnique.mockResolvedValue(null);

    const loaded = await loadGarminCredential('u-1', masterKey);
    expect(loaded).toBeNull();
  });

  it('loadGarminCredential throws when the key is wrong (GCM auth mismatch)', async () => {
    const tokensJson = JSON.stringify({ oauth1: 'a' });
    const { deviceCredential } = makeClient();
    let stored: StoredRow | null = null;
    deviceCredential.upsert.mockImplementation(
      async (args: { create: Omit<StoredRow, 'id'> }) => {
        stored = { id: 'c1', ...args.create };
        return stored;
      },
    );
    deviceCredential.findUnique.mockImplementation(async () => stored);

    await storeGarminCredential('u-1', tokensJson, {
      key: masterKey,
      username: 'me@garmin.com',
    });

    await expect(
      loadGarminCredential('u-1', Buffer.from(generateMasterKey(), 'base64url')),
    ).rejects.toThrow();
  });
});

/* -------------------------------------------------------------------------- */
/* Phase 3: cross-tenant isolation — every scoped query pins `userId`         */
/* -------------------------------------------------------------------------- */

describe('per-user query isolation (no cross-tenant leakage)', () => {
  it('listSessions scopes by userId', async () => {
    const { session } = makeIsolationClient();
    await listSessions('u-1');
    expect(session.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u-1' } }),
    );
  });
  it('listSessionsInPeriod scopes by userId over the period', async () => {
    const { session } = makeIsolationClient();
    const start = new Date('2024-01-01T00:00:00.000Z');
    const end = new Date('2024-02-01T00:00:00.000Z');
    await listSessionsInPeriod(start, end, 'u-1');
    expect(session.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u-1' }),
      }),
    );
  });

  it('createSession stamps the supplied userId', async () => {
    const { session } = makeIsolationClient();
    session.create.mockResolvedValue({ id: 's1' });
    await createSession(
      { occurredAt: new Date(), durationS: 100, distanceM: 1000 },
      'u-1',
    );
    expect(session.create.mock.calls[0]?.[0].data.userId).toBe('u-1');
  });

  it('createSession defaults to DEFAULT_USER_ID when no userId is given', async () => {
    const { session } = makeIsolationClient();
    session.create.mockResolvedValue({ id: 's1' });
    await createSession({ occurredAt: new Date(), durationS: 100, distanceM: 1000 });
    expect(session.create.mock.calls[0]?.[0].data.userId).toBe(DEFAULT_USER_ID);
  });

  it('listKnownActivityIds only returns ids for the user (no cross-tenant set)', async () => {
    const { activity } = makeIsolationClient();
    activity.findMany.mockResolvedValue([
      { garminActivityId: 101n },
      { garminActivityId: 102n },
    ] as never);
    const ids = await listKnownActivityIds('u-1');
    expect(Array.from(ids)).toEqual([101, 102]);
    expect(activity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u-1' } }),
    );
  });

  it('upsertActivity pins userId on both create and the composite key', async () => {
    const { activity } = makeIsolationClient();
    activity.upsert.mockResolvedValue({ id: 'a1' });
    await upsertActivity(
      {
        garminActivityId: 42,
        typeKey: 'run',
        startTimeGmt: new Date(),
        durationS: 100,
        distanceM: 1000,
      },
      'u-1',
    );
    const call = activity.upsert.mock.calls[0]?.[0];
    expect(call.where).toEqual({ userId_garminActivityId: { userId: 'u-1', garminActivityId: 42n } });
    expect(call.create.userId).toBe('u-1');
  });

  it('upsertWellness pins userId on create and the composite key', async () => {
    const { wellness } = makeIsolationClient();
    wellness.upsert.mockResolvedValue({ id: 'w1' });
    await upsertWellness(
      {
        calendarDate: new Date('2024-01-01T00:00:00.000Z'),
        steps: 1000,
        restingHeartRate: 55,
      },
      'u-1',
    );
    const call = wellness.upsert.mock.calls[0]?.[0];
    expect(call.where).toEqual({
      userId_calendarDate: { userId: 'u-1', calendarDate: expect.any(Date) },
    });
    expect(call.create.userId).toBe('u-1');
  });

  it('listActiveGoals / getActiveGoalTip scope by userId', async () => {
    const { goal } = makeIsolationClient();
    goal.findMany.mockResolvedValue([]);
    await listActiveGoals('u-1');
    await getActiveGoalTip('u-1');
    expect(goal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'active', userId: 'u-1' } }),
    );
  });

  it('createGoal stamps userId', async () => {
    const { goal } = makeIsolationClient();
    goal.create.mockResolvedValue({ id: 'g1' });
    await createGoal({ targetMetric: 'run', targetValue: 1, unit: 'km' }, 'u-1');
    expect(goal.create.mock.calls[0]?.[0].data.userId).toBe('u-1');
  });

  it('findCheckpointByPeriod pins the composite userId key', async () => {
    const { checkpoint } = makeIsolationClient();
    checkpoint.findUnique.mockResolvedValue(null);
    await findCheckpointByPeriod(
      'weekly',
      new Date('2024-01-01T00:00:00.000Z'),
      new Date('2024-01-08T00:00:00.000Z'),
      'u-1',
    );
    const call = checkpoint.findUnique.mock.calls[0]?.[0];
    expect(call.where).toMatchObject({ userId_type_periodStart_periodEnd: { userId: 'u-1' } });
  });

  it('listCheckpointsForGoal scopes by userId', async () => {
    const { checkpoint } = makeIsolationClient();
    checkpoint.findMany.mockResolvedValue([]);
    await listCheckpointsForGoal('goal-1', 'u-1');
    expect(checkpoint.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u-1', goalId: 'goal-1' } }),
    );
  });

  it('createCheckpoint stamps userId', async () => {
    const { checkpoint } = makeIsolationClient();
    checkpoint.create.mockResolvedValue({ id: 'cp1' });
    await createCheckpoint(
      {
        type: 'weekly',
        periodStart: new Date('2024-01-01T00:00:00.000Z'),
        periodEnd: new Date('2024-01-08T00:00:00.000Z'),
        sessionCount: 3,
        durationS: 1000,
        distanceM: 30000,
        metricsJson: {},
        goalId: 'goal-1',
        goalSnapshot: null,
        sessionId: null,
      },
      'u-1',
    );
    expect(checkpoint.create.mock.calls[0]?.[0].data.userId).toBe('u-1');
  });

  it('getCheckpointById reads by id only (id is unique across tenants)', async () => {
    const { checkpoint } = makeIsolationClient();
    checkpoint.findUnique.mockResolvedValue({ id: 'cp1', userId: 'u-1' } as never);
    const cp = await getCheckpointById('cp1');
    expect(cp).toMatchObject({ id: 'cp1', userId: 'u-1' });
    expect(checkpoint.findUnique).toHaveBeenCalledWith({ where: { id: 'cp1' } });
  });
});

/**
 * Minimal multi-model client stub for the isolation tests. Each model is a bag
 * of mock methods; unmocked models are not created and must not be accessed.
 */
function makeIsolationClient() {
  const session = { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() };
  const activity = { findMany: vi.fn(), upsert: vi.fn() };
  const wellness = { upsert: vi.fn(), findMany: vi.fn() };
  const goal = { findMany: vi.fn(), create: vi.fn(), update: vi.fn() };
  const checkpoint = { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() };
  const deviceCredential = { findUnique: vi.fn(), upsert: vi.fn() };
  const garminSyncState = { findUnique: vi.fn(), upsert: vi.fn() };
  const user = { findMany: vi.fn(), upsert: vi.fn(), findUnique: vi.fn() };
  const client = {
    session,
    activity,
    wellness,
    goal,
    checkpoint,
    deviceCredential,
    garminSyncState,
    user,
  };
  vi.mocked(getPrisma).mockResolvedValue(client as never);
  return { session, activity, wellness, goal, checkpoint };
}
