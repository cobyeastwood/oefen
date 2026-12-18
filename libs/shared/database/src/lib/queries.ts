import type {
  CheckpointType,
  GoalStatus,
  Prisma,
  SessionSource,
  SyncStatus,
} from '@prisma/client';

import { getPrisma } from './client';
import { decrypt, encrypt, type MasterKey } from './encryption';
import { DEFAULT_USER_ID } from './user';

export type GoalSnapshot = {
  id: string;
  targetMetric: string;
  targetValue: number;
  unit: string;
  deadline: string | null;
  note: string | null;
};

export function serializeGoalSnapshot(goal: {
  id: string;
  targetMetric: string;
  targetValue: number;
  unit: string;
  deadline: Date | null;
  note: string | null;
}): GoalSnapshot {
  return {
    id: goal.id,
    targetMetric: goal.targetMetric,
    targetValue: goal.targetValue,
    unit: goal.unit,
    deadline: goal.deadline?.toISOString() ?? null,
    note: goal.note,
  };
}

/** UTC calendar date at midnight (for @db.Date columns). */
export function toUtcCalendarDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/** Resolve a user id, defaulting to the legacy single-user id. */
function uid(userId?: string): string {
  return userId ?? DEFAULT_USER_ID;
}

export async function listSessions(userId?: string) {
  const prisma = await getPrisma();
  return prisma.session.findMany({
    where: { userId: uid(userId) },
    orderBy: { occurredAt: 'desc' },
  });
}

export async function createSession(
  data: {
    sport?: string;
    occurredAt: Date;
    durationS: number;
    distanceM: number;
    avgHr?: number | null;
    maxHr?: number | null;
    rpe?: number | null;
    feel?: string | null;
    title?: string | null;
    source?: SessionSource;
    wellnessId?: string | null;
  },
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.session.create({
    data: {
      userId: uid(userId),
      sport: data.sport ?? 'run',
      occurredAt: data.occurredAt,
      durationS: data.durationS,
      distanceM: data.distanceM,
      avgHr: data.avgHr ?? null,
      maxHr: data.maxHr ?? null,
      rpe: data.rpe ?? null,
      feel: data.feel ?? null,
      title: data.title ?? null,
      source: data.source ?? 'garmin',
      wellnessId: data.wellnessId ?? null,
    },
  });
}

export async function updateSession(
  id: string,
  data: Prisma.SessionUpdateInput,
) {
  const prisma = await getPrisma();
  return prisma.session.update({ where: { id }, data });
}

export async function listKnownActivityIds(
  userId?: string,
): Promise<Set<number>> {
  const prisma = await getPrisma();
  const activities = await prisma.activity.findMany({
    where: { userId: uid(userId) },
    select: { garminActivityId: true },
  });
  const ids = new Set<number>();
  for (const activity of activities) {
    ids.add(Number(activity.garminActivityId));
  }
  return ids;
}

export async function upsertActivity(
  data: {
    garminActivityId: number;
    typeKey: string;
    name?: string | null;
    startTimeGmt: Date;
    durationS: number;
    distanceM: number;
    avgHr?: number | null;
    maxHr?: number | null;
    sessionId?: string | null;
  },
  userId?: string,
) {
  const prisma = await getPrisma();
  const garminActivityId = BigInt(data.garminActivityId);
  const owner = uid(userId);
  return prisma.activity.upsert({
    where: { userId_garminActivityId: { userId: owner, garminActivityId } },
    create: {
      userId: owner,
      garminActivityId,
      typeKey: data.typeKey,
      name: data.name ?? null,
      startTimeGmt: data.startTimeGmt,
      durationS: data.durationS,
      distanceM: data.distanceM,
      avgHr: data.avgHr ?? null,
      maxHr: data.maxHr ?? null,
      sessionId: data.sessionId ?? null,
    },
    update: {
      typeKey: data.typeKey,
      name: data.name ?? null,
      startTimeGmt: data.startTimeGmt,
      durationS: data.durationS,
      distanceM: data.distanceM,
      avgHr: data.avgHr ?? null,
      maxHr: data.maxHr ?? null,
      ...(data.sessionId !== undefined ? { sessionId: data.sessionId } : {}),
    },
  });
}

export async function upsertWellness(
  data: {
    calendarDate: Date;
    steps?: number | null;
    sleepSeconds?: number | null;
    deepSleepSeconds?: number | null;
    lightSleepSeconds?: number | null;
    remSleepSeconds?: number | null;
    awakeSleepSeconds?: number | null;
    restingHeartRate?: number | null;
    minHeartRate?: number | null;
    maxHeartRate?: number | null;
    weightPounds?: number | null;
    hydrationOz?: number | null;
  },
  userId?: string,
) {
  const prisma = await getPrisma();
  const owner = uid(userId);
  const calendarDate = toUtcCalendarDate(data.calendarDate);
  const values = {
    steps: data.steps ?? null,
    sleepSeconds: data.sleepSeconds ?? null,
    deepSleepSeconds: data.deepSleepSeconds ?? null,
    lightSleepSeconds: data.lightSleepSeconds ?? null,
    remSleepSeconds: data.remSleepSeconds ?? null,
    awakeSleepSeconds: data.awakeSleepSeconds ?? null,
    restingHeartRate: data.restingHeartRate ?? null,
    minHeartRate: data.minHeartRate ?? null,
    maxHeartRate: data.maxHeartRate ?? null,
    weightPounds: data.weightPounds ?? null,
    hydrationOz: data.hydrationOz ?? null,
  };
  return prisma.wellness.upsert({
    where: { userId_calendarDate: { userId: owner, calendarDate } },
    create: { userId: owner, calendarDate, ...values },
    update: values,
  });
}

export async function listWellnessInPeriod(
  periodStart: Date,
  periodEnd: Date,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.wellness.findMany({
    where: {
      userId: uid(userId),
      calendarDate: {
        gte: toUtcCalendarDate(periodStart),
        lt: toUtcCalendarDate(periodEnd),
      },
    },
    orderBy: { calendarDate: 'asc' },
  });
}

export async function attachSessionsToWellness(
  calendarDate: Date,
  wellnessId: string,
  userId?: string,
) {
  const prisma = await getPrisma();
  const day = toUtcCalendarDate(calendarDate);
  const nextDay = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  return prisma.session.updateMany({
    where: {
      userId: uid(userId),
      occurredAt: { gte: day, lt: nextDay },
      wellnessId: null,
    },
    data: { wellnessId },
  });
}

export function sessionEnd(session: { occurredAt: Date; durationS: number }) {
  return new Date(session.occurredAt.getTime() + session.durationS * 1000);
}

export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
  gapMs: number,
): boolean {
  const aLo = aStart.getTime() - gapMs;
  const aHi = aEnd.getTime() + gapMs;
  return bStart.getTime() <= aHi && bEnd.getTime() >= aLo;
}

type MergeCandidateInput = {
  sport: string;
  occurredAt: Date;
  durationS: number;
  gapMs?: number;
};

type MergeCandidateSession = {
  sport: string;
  occurredAt: Date;
  durationS: number;
};

/** Pure pick: first same-sport session overlapping the incoming window. */
export function pickMergeCandidate<T extends MergeCandidateSession>(
  sessions: T[],
  input: MergeCandidateInput,
): T | null {
  const gapMs = input.gapMs ?? 2 * 60 * 60 * 1000;
  const incomingEnd = new Date(
    input.occurredAt.getTime() + input.durationS * 1000,
  );

  for (const session of sessions) {
    if (session.sport !== input.sport) {
      continue;
    }
    const end = sessionEnd(session);
    if (
      intervalsOverlap(
        input.occurredAt,
        incomingEnd,
        session.occurredAt,
        end,
        gapMs,
      )
    ) {
      return session;
    }
  }

  return null;
}

export async function findMergeCandidate(
  input: MergeCandidateInput,
  userId?: string,
) {
  const sessions = await listSessions(userId);
  return pickMergeCandidate(sessions, input);
}

export async function listActiveGoals(userId?: string) {
  const prisma = await getPrisma();
  const goals = await prisma.goal.findMany({
    where: { status: 'active', userId: uid(userId) },
    orderBy: { effectiveFrom: 'desc' },
  });

  const referenced = new Set<string>();
  for (const goal of goals) {
    if (goal.continuesId) referenced.add(goal.continuesId);
    if (goal.supersedesId) referenced.add(goal.supersedesId);
  }

  return goals.filter((goal) => !referenced.has(goal.id));
}

/** Current goal tip (newest active goal that is not continued/superseded by another). */
export async function getActiveGoalTip(userId?: string) {
  const goals = await listActiveGoals(userId);
  return goals[0] ?? null;
}

export async function createGoal(
  data: {
    targetMetric: string;
    targetValue: number;
    unit: string;
    deadline?: Date | null;
    note?: string | null;
    effectiveFrom?: Date;
    continuesId?: string | null;
    supersedesId?: string | null;
  },
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.goal.create({
    data: {
      userId: uid(userId),
      targetMetric: data.targetMetric,
      targetValue: data.targetValue,
      unit: data.unit,
      deadline: data.deadline ?? null,
      note: data.note ?? null,
      effectiveFrom: data.effectiveFrom ?? new Date(),
      continuesId: data.continuesId ?? null,
      supersedesId: data.supersedesId ?? null,
    },
  });
}

export async function updateGoalStatus(id: string, status: GoalStatus) {
  const prisma = await getPrisma();
  return prisma.goal.update({ where: { id }, data: { status } });
}

export async function getActiveGoalAt(at: Date, userId?: string) {
  const goals = await listActiveGoals(userId);
  return (
    goals
      .filter((goal) => goal.effectiveFrom.getTime() <= at.getTime())
      .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0] ??
    null
  );
}

export async function getCheckpointById(id: string) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findUnique({ where: { id } });
}

export async function findCheckpointByPeriod(
  type: CheckpointType,
  periodStart: Date,
  periodEnd: Date,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findUnique({
    where: {
      userId_type_periodStart_periodEnd: {
        userId: uid(userId),
        type,
        periodStart,
        periodEnd,
      },
    },
  });
}

export async function findCheckpointByGoalAndType(
  goalId: string,
  type: CheckpointType,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findFirst({
    where: { userId: uid(userId), goalId, type },
    orderBy: { periodEnd: 'desc' },
  });
}

export async function listCheckpointsForGoal(
  goalId: string,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findMany({
    where: { userId: uid(userId), goalId },
    orderBy: { periodEnd: 'asc' },
  });
}

export async function findPriorCheckpoint(
  type: CheckpointType,
  beforeEnd: Date,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findFirst({
    where: { userId: uid(userId), type, periodEnd: { lt: beforeEnd } },
    orderBy: { periodEnd: 'desc' },
  });
}

/** Newest-first prior checkpoints of a type ending before `beforeEnd`. */
export async function listPriorCheckpoints(
  type: CheckpointType,
  beforeEnd: Date,
  take: number,
  goalId?: string | null,
  userId?: string,
) {
  if (take <= 0) {
    return [];
  }
  const prisma = await getPrisma();
  return prisma.checkpoint.findMany({
    where: {
      userId: uid(userId),
      type,
      periodEnd: { lt: beforeEnd },
      ...(goalId ? { goalId } : {}),
    },
    orderBy: { periodEnd: 'desc' },
    take,
  });
}

export async function createCheckpoint(
  data: {
    type: CheckpointType;
    periodStart: Date;
    periodEnd: Date;
    sessionCount: number;
    durationS: number;
    distanceM: number;
    metricsJson: Prisma.InputJsonValue;
    goalId?: string | null;
    goalSnapshot?: Prisma.InputJsonValue | null;
    sessionId?: string | null;
  },
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.checkpoint.create({
    data: {
      userId: uid(userId),
      type: data.type,
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      sessionCount: data.sessionCount,
      durationS: data.durationS,
      distanceM: data.distanceM,
      metricsJson: data.metricsJson,
      goalId: data.goalId ?? undefined,
      goalSnapshot: data.goalSnapshot ?? undefined,
      sessionId: data.sessionId ?? undefined,
    },
  });
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}

export async function upsertSummary(input: {
  checkpointId: string;
  content: string;
  promptVersion: string;
}) {
  const prisma = await getPrisma();
  return prisma.summary.upsert({
    where: { checkpointId: input.checkpointId },
    create: input,
    update: { content: input.content, promptVersion: input.promptVersion },
  });
}

export async function markSummarySmsSent(summaryId: string) {
  const prisma = await getPrisma();
  return prisma.summary.update({
    where: { id: summaryId },
    data: { smsSentAt: new Date() },
  });
}

export async function listSessionsInPeriod(
  periodStart: Date,
  periodEnd: Date,
  userId?: string,
) {
  const prisma = await getPrisma();
  return prisma.session.findMany({
    where: {
      userId: uid(userId),
      occurredAt: { gte: periodStart, lt: periodEnd },
    },
    orderBy: { occurredAt: 'asc' },
  });
}

/* -------------------------------------------------------------------------- */
/* Per-user credential + sync-state helpers (phase 1)                         */
/* -------------------------------------------------------------------------- */

export async function getDeviceCredential(userId: string) {
  const prisma = await getPrisma();
  return prisma.deviceCredential.findUnique({
    where: { userId },
  });
}

export async function upsertDeviceCredential(
  userId: string,
  data: {
    garminTokenEnc: string;
    garminUsername?: string | null;
    tokenUpdatedAt?: Date;
  },
) {
  const prisma = await getPrisma();
  return prisma.deviceCredential.upsert({
    where: { userId },
    create: {
      userId,
      garminTokenEnc: data.garminTokenEnc,
      garminUsername: data.garminUsername ?? null,
      tokenUpdatedAt: data.tokenUpdatedAt ?? new Date(),
    },
    update: {
      garminTokenEnc: data.garminTokenEnc,
      ...(data.garminUsername !== undefined
        ? { garminUsername: data.garminUsername }
        : {}),
      ...(data.tokenUpdatedAt !== undefined
        ? { tokenUpdatedAt: data.tokenUpdatedAt }
        : {}),
    },
  });
}

/** Active users that have a stored credential to sync. */
export async function listSyncableUsers() {
  const prisma = await getPrisma();
  const users = await prisma.user.findMany({
    where: { status: 'active' },
  });
  const result: string[] = [];
  for (const user of users) {
    const cred = await prisma.deviceCredential.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (cred) result.push(user.id);
  }
  return result;
}

export async function getGarminSyncState(userId: string) {
  const prisma = await getPrisma();
  return prisma.garminSyncState.findUnique({
    where: { userId },
  });
}

export async function upsertGarminSyncState(
  userId: string,
  data: {
    lastSyncAt?: Date | null;
    lastSyncStatus?: SyncStatus;
    needsReauth?: boolean;
  },
) {
  const prisma = await getPrisma();
  return prisma.garminSyncState.upsert({
    where: { userId },
    create: {
      userId,
      lastSyncAt: data.lastSyncAt ?? null,
      lastSyncStatus: data.lastSyncStatus ?? 'ok',
      needsReauth: data.needsReauth ?? false,
    },
    update: {
      ...(data.lastSyncAt !== undefined ? { lastSyncAt: data.lastSyncAt } : {}),
      ...(data.lastSyncStatus !== undefined
        ? { lastSyncStatus: data.lastSyncStatus }
        : {}),
      ...(data.needsReauth !== undefined
        ? { needsReauth: data.needsReauth }
        : {}),
    },
  });
}

/** Flag a user for manual re-auth after a refresh failure. */
export async function markSyncNeedsReauth(userId: string) {
  return upsertGarminSyncState(userId, {
    needsReauth: true,
    lastSyncStatus: 'needs_reauth',
  });
}

/** Record a successful sync and clear the re-auth flag. */
export async function markSyncOk(userId: string, lastSyncAt = new Date()) {
  return upsertGarminSyncState(userId, {
    lastSyncAt,
    lastSyncStatus: 'ok',
    needsReauth: false,
  });
}

/* -------------------------------------------------------------------------- */
/* Encrypted credential storage (phase 2): AES-256-GCM, tokens only           */
/* -------------------------------------------------------------------------- */

/**
 * Persist a user's Garmin OAuth refresh token (JSON-serialized) as AES-256-GCM
 * ciphertext. The Garmin password is never stored — only the refresh token.
 */
export async function storeGarminCredential(
  userId: string,
  tokensJson: string,
  opts: { key: MasterKey; username?: string | null },
) {
  const garminTokenEnc = encrypt(tokensJson, opts.key);
  return upsertDeviceCredential(userId, {
    garminTokenEnc,
    garminUsername: opts.username ?? null,
  });
}

/**
 * Load and decrypt a user's stored Garmin refresh token. Returns `null` when no
 * credential exists. Throws when the ciphertext is corrupted or the key is wrong
 * (GCM auth-tag mismatch).
 */
export async function loadGarminCredential(
  userId: string,
  key: MasterKey,
): Promise<{ tokensJson: string; username: string | null } | null> {
  const cred = await getDeviceCredential(userId);
  if (!cred) {
    return null;
  }
  return {
    tokensJson: decrypt(cred.garminTokenEnc, key),
    username: cred.garminUsername,
  };
}
