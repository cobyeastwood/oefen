import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createUser,
  DEFAULT_USER_ID,
  getUser,
  upsertUser,
} from './user';

/**
 * Phase 0: per-user identity layer.
 *
 * Every function accepts an injected Prisma client so they can be unit-tested
 * without a real database. When `client` is omitted they fall back to the
 * process-wide singleton (getPrisma()).
 */

interface UserRow {
  id: string;
  phoneE164: string | null;
  status: 'active' | 'paused' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

interface MockUserModel {
  upsert: ReturnType<typeof vi.fn>;
}

import type { UserClient } from './user';

function clientWithUserModel(model: MockUserModel): UserClient {
  return { user: model } as unknown as UserClient;
}

function makeModel() {
  return {
    upsert: vi.fn(),
  };
}

describe('DEFAULT_USER_ID', () => {
  it('is the legacy singleton id used as the fallback for lookups', () => {
    expect(DEFAULT_USER_ID).toBe('default');
  });
});

describe('getUser', () => {
  let model: MockUserModel;

  beforeEach(() => {
    model = makeModel();
  });

  it('reads the user by id via upsert on the injected client', async () => {
    const found: UserRow = {
      id: 'u-1',
      phoneE164: '+31612345678',
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
    };
    model.upsert.mockResolvedValue(found);

    const user = await getUser('u-1', clientWithUserModel(model));

    expect(user).toEqual(found);
    expect(model.upsert).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      create: expect.objectContaining({ id: 'u-1' }),
      update: {},
    });
  });

  it('uses the legacy default id when no id is supplied', async () => {
    const found: UserRow = {
      id: DEFAULT_USER_ID,
      phoneE164: null,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    model.upsert.mockResolvedValue(found);

    const user = await getUser(undefined, clientWithUserModel(model));

    expect(user).toEqual(found);
    expect(model.upsert.mock.calls[0]?.[0].where.id).toBe(DEFAULT_USER_ID);
  });

  it('is idempotent on repeated lookups (no extra create when found)', async () => {
    const found: UserRow = {
      id: 'u-1',
      phoneE164: null,
      status: 'paused',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    model.upsert.mockResolvedValue(found);

    await getUser('u-1', clientWithUserModel(model));
    await getUser('u-1', clientWithUserModel(model));

    // Both calls upsert by the same id.
    expect(model.upsert).toHaveBeenCalledTimes(2);
    for (const call of model.upsert.mock.calls) {
      expect(call[0].where.id).toBe('u-1');
    }
  });
});

describe('createUser', () => {
  it('creates a brand new active user with a generated id and no phone', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-new',
      phoneE164: null,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });

    const { user, created } = await createUser(undefined, clientWithUserModel(model));

    expect(created).toBe(true);
    expect(user.status).toBe('active');
    expect(model.upsert).toHaveBeenCalledTimes(1);
  });

  it('upserts by E.164 phone so a returning phone is not duplicated', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-phone',
      phoneE164: '+31612345678',
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });

    const { user, created } = await createUser(
      { phoneE164: '+31612345678' },
      clientWithUserModel(model),
    );

    expect(created).toBe(true);
    expect(user.phoneE164).toBe('+31612345678');
    expect(model.upsert).toHaveBeenCalledTimes(1);
  });

  it('honors an explicit id when provided', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-explicit',
      phoneE164: null,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });

    await createUser({ id: 'u-explicit' }, clientWithUserModel(model));

    expect(model.upsert.mock.calls[0]?.[0].where.id).toBe('u-explicit');
  });
});

describe('upsertUser', () => {
  it('updates only the fields present in the patch', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-1',
      phoneE164: '+31698765432',
      status: 'paused',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
    });

    const user = await upsertUser(
      'u-1',
      { phoneE164: '+31698765432', status: 'paused' },
      clientWithUserModel(model),
    );

    expect(user).toEqual({
      id: 'u-1',
      phoneE164: '+31698765432',
      status: 'paused',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
    });
    expect(model.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u-1' },
        update: { phoneE164: '+31698765432', status: 'paused' },
        create: expect.any(Object),
      }),
    );
  });

  it('never passes undefined fields into the update payload', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-1',
      phoneE164: null,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });

    await upsertUser('u-1', { status: 'paused' }, clientWithUserModel(model));

    const update = model.upsert.mock.calls[0]?.[0].update;
    expect(update).toEqual({ status: 'paused' });
    expect(update).not.toHaveProperty('phoneE164');
  });

  it('clears phoneE164 when explicitly passed as null', async () => {
    const model = makeModel();
    model.upsert.mockResolvedValue({
      id: 'u-1',
      phoneE164: null,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });

    await upsertUser('u-1', { phoneE164: null }, clientWithUserModel(model));

    const update = model.upsert.mock.calls[0]?.[0].update;
    expect(update).toEqual({ phoneE164: null });
    expect(update).not.toHaveProperty('status');
  });
});
