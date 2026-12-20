import { randomUUID } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import { getPrisma } from './client';

export type UserStatus = 'active' | 'paused' | 'disabled';

/** The legacy single-user id. Used by the migration shims and as the fallback
 *  id for idempotent lookups so pre-existing data (backfilled to 'default')
 *  keeps resolving. */
export const DEFAULT_USER_ID = 'default';

export type UserRecord = {
  id: string;
  phoneE164: string | null;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
};

/**
 * Minimal structural type for the Prisma `User` model so these functions can be
 * unit-tested with a fake client and still accept the real PrismaClient (which
 * structurally satisfies this shape) in production.
 */
export type UserClient = {
  user: {
    upsert(args: {
      where: { id: string };
      create: {
        id: string;
        phoneE164: string | null;
        status: UserStatus;
      };
      update: Partial<{ phoneE164: string | null; status: UserStatus }>;
    }): Promise<UserRecord>;
  };
};

function resolveUserClient(client?: UserClient): UserClient {
  return client ?? getPrisma() as unknown as UserClient;
}

/**
 * Read a user by id. Idempotent: if no row exists yet it is created with the
 * given id (or the legacy default id when none is supplied).
 */
export async function getUser(
  userId?: string,
  client?: UserClient,
): Promise<UserRecord> {
  const prisma = resolveUserClient(client);
  const id = userId ?? DEFAULT_USER_ID;
  return prisma.user.upsert({
    where: { id },
    create: {
      id,
      phoneE164: null,
      status: 'active',
    },
    update: {},
  });
}

export type CreateUserInput = {
  id?: string;
  phoneE164?: string | null;
  status?: UserStatus;
};

/**
 * Ensure a user exists, creating it when needed.
 *
 * - With a phone: upsert by E.164 phone so a returning phone is not duplicated.
 * - Without a phone: upsert by a generated UUID id.
 *
 * Always resolves to an existing row (`created: true`).
 */
export async function createUser(
  input: CreateUserInput = {},
  client?: UserClient,
): Promise<{ user: UserRecord; created: true }> {
  const prisma = resolveUserClient(client);
  const phoneE164 = input.phoneE164
    ? normalizePhoneE164(input.phoneE164)
    : null;
  const id = input.id ?? randomUUID();

  const user = await prisma.user.upsert({
    where: { id },
    create: {
      id,
      phoneE164,
      status: input.status ?? 'active',
    },
    update: {},
  });
  return { user, created: true };
}

export type UpdateUserInput = {
  phoneE164?: string | null;
  status?: UserStatus;
};

/**
 * Partially update an existing user by id. Only the fields present in `patch`
 * are written — `undefined` fields are omitted (not nulled); an explicit `null`
 * clears the phone.
 */
export async function upsertUser(
  userId: string,
  patch: UpdateUserInput,
  client?: UserClient,
): Promise<UserRecord> {
  const prisma = resolveUserClient(client);
  const update: UpdateUserInput = {};
  if (patch.phoneE164 !== undefined) {
    update.phoneE164 = patch.phoneE164;
  }
  if (patch.status !== undefined) {
    update.status = patch.status;
  }

  return prisma.user.upsert({
    where: { id: userId },
    create: {
      id: userId,
      phoneE164: update.phoneE164 ?? null,
      status: update.status ?? 'active',
    },
    update,
  });
}

// --- Legacy single-user shims (migration) -----------------------------------
//
// These keep the pre-multi-user call sites (worker, summary dispatch, api
// route) compiling while the per-user API above is the primary contract.
// They delegate to the 'default' user.

export async function updateUser(
  input: UpdateUserInput,
): Promise<UserRecord> {
  return upsertUser(DEFAULT_USER_ID, input);
}

export async function updateUserPhone(phoneE164: string): Promise<UserRecord> {
  const normalized = normalizePhoneE164(phoneE164);
  if (!normalized) {
    throw new Error('Phone must be in E.164 format, e.g. +15551234567');
  }
  return upsertUser(DEFAULT_USER_ID, { phoneE164: normalized });
}

export function isUserSyncEnabled(status: UserStatus): boolean {
  return status === 'active';
}

export function normalizePhoneE164(phone: string): string | null {
  const trimmed = phone.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return null;
  }

  const match = trimmed.match(/^(\+\d{1,3}\d{6,14})$/);
  if (!match) {
    return null;
  }

  return match[1];
}

export type { PrismaClient };
