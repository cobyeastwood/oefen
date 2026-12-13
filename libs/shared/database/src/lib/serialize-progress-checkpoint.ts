import type { Checkpoint, Summary } from '@prisma/client';

/** The checkpoint row, with its scalar/JSON fields as read from the DB. */
export type ProgressCheckpointInput = Pick<
  Checkpoint,
  | 'id'
  | 'type'
  | 'periodStart'
  | 'periodEnd'
  | 'sessionCount'
  | 'durationS'
  | 'distanceM'
  | 'metricsJson'
  | 'goalId'
  | 'goalSnapshot'
  | 'sessionId'
  | 'createdAt'
>;

export type ProgressSummaryInput = Pick<
  Summary,
  | 'id'
  | 'checkpointId'
  | 'content'
  | 'promptVersion'
  | 'smsSentAt'
  | 'createdAt'
>;

function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

function readMetricsObject(
  metricsJson: unknown,
): Record<string, unknown> | null {
  if (!metricsJson || typeof metricsJson !== 'object') {
    return null;
  }
  return metricsJson as Record<string, unknown>;
}

/**
 * Pure serialization of a frozen checkpoint (and its summary, if any) into the
 * JSON shape the progress API/UI consumes. No I/O — safe to unit test in
 * isolation.
 */
export function serializeProgressCheckpoint(
  checkpoint: ProgressCheckpointInput,
  summary?: ProgressSummaryInput | null,
) {
  const metrics = readMetricsObject(checkpoint.metricsJson);
  return {
    id: checkpoint.id,
    type: checkpoint.type,
    periodStart: iso(checkpoint.periodStart),
    periodEnd: iso(checkpoint.periodEnd),
    sessionCount: checkpoint.sessionCount,
    durationS: checkpoint.durationS,
    distanceM: checkpoint.distanceM,
    metricsJson: checkpoint.metricsJson,
    pace: metrics?.['pace'] ?? null,
    milestone: metrics?.['milestone'] ?? null,
    volumeDelta: metrics?.['volumeDelta'] ?? null,
    goalId: checkpoint.goalId,
    goalSnapshot: checkpoint.goalSnapshot,
    sessionId: checkpoint.sessionId,
    createdAt: iso(checkpoint.createdAt),
    summary: summary
      ? {
          content: summary.content,
          promptVersion: summary.promptVersion,
          smsSentAt: iso(summary.smsSentAt),
        }
      : undefined,
  };
}
