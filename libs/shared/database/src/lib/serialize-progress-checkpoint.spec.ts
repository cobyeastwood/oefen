import { describe, expect, it } from 'vitest';

import {
  serializeProgressCheckpoint,
  type ProgressCheckpointInput,
  type ProgressSummaryInput,
} from './serialize-progress-checkpoint';

function baseCheckpoint(
  overrides: Partial<ProgressCheckpointInput> = {},
): ProgressCheckpointInput {
  return {
    id: 'cp1',
    type: 'weekly_since_goal',
    periodStart: new Date('2026-01-01T00:00:00Z'),
    periodEnd: new Date('2026-01-08T00:00:00Z'),
    sessionCount: 4,
    durationS: 3600,
    distanceM: 40000,
    metricsJson: null,
    goalId: null,
    goalSnapshot: null,
    sessionId: null,
    createdAt: new Date('2026-01-08T00:00:00Z'),
    ...overrides,
  };
}

function baseSummary(
  overrides: Partial<ProgressSummaryInput> = {},
): ProgressSummaryInput {
  return {
    id: 'sm1',
    checkpointId: 'cp1',
    content: 'You ran 40km this week.',
    promptVersion: 'v1',
    smsSentAt: null,
    createdAt: new Date('2026-01-08T01:00:00Z'),
    ...overrides,
  };
}

describe('serializeProgressCheckpoint', () => {
  it('maps scalar fields and ISOs the dates', () => {
    const view = serializeProgressCheckpoint(baseCheckpoint());
    expect(view.id).toBe('cp1');
    expect(view.type).toBe('weekly_since_goal');
    expect(view.sessionCount).toBe(4);
    expect(view.durationS).toBe(3600);
    expect(view.distanceM).toBe(40000);
    expect(view.periodStart).toBe('2026-01-01T00:00:00.000Z');
    expect(view.periodEnd).toBe('2026-01-08T00:00:00.000Z');
    expect(view.createdAt).toBe('2026-01-08T00:00:00.000Z');
    expect(view.goalId).toBeNull();
  });

  it('exposes the pace, milestone, and volumeDelta read from metricsJson', () => {
    const view = serializeProgressCheckpoint(
      baseCheckpoint({
        metricsJson: {
          pace: { gapToTarget: 12 },
          milestone: 0.5,
          volumeDelta: { pctChange: 0.2 },
        },
      }),
    );
    expect(view.pace).toEqual({ gapToTarget: 12 });
    expect(view.milestone).toBe(0.5);
    expect(view.volumeDelta).toEqual({ pctChange: 0.2 });
    expect(view.metricsJson).toEqual({
      pace: { gapToTarget: 12 },
      milestone: 0.5,
      volumeDelta: { pctChange: 0.2 },
    });
  });

  it('returns nulls for metrics when metricsJson is null or non-object', () => {
    expect(
      serializeProgressCheckpoint(baseCheckpoint({ metricsJson: null })),
    ).toEqual(
      expect.objectContaining({
        pace: null,
        milestone: null,
        volumeDelta: null,
        metricsJson: null,
      }),
    );

    const view = serializeProgressCheckpoint(
      baseCheckpoint({ metricsJson: 'not-an-object' as never }),
    );
    expect(view.pace).toBeNull();
    expect(view.milestone).toBeNull();
    expect(view.volumeDelta).toBeNull();
    expect(view.metricsJson).toBe('not-an-object');
  });

  it('passes through goalSnapshot as-is', () => {
    const snapshot = { id: 'g1', targetValue: 1250 };
    const view = serializeProgressCheckpoint(
      baseCheckpoint({ goalId: 'g1', goalSnapshot: snapshot }),
    );
    expect(view.goalId).toBe('g1');
    expect(view.goalSnapshot).toEqual(snapshot);
  });

  it('omits the summary when there is none', () => {
    const view = serializeProgressCheckpoint(baseCheckpoint());
    expect(view.summary).toBeUndefined();
  });

  it('serializes the summary when present', () => {
    const view = serializeProgressCheckpoint(
      baseCheckpoint(),
      baseSummary({ smsSentAt: new Date('2026-01-08T02:00:00Z') }),
    );
    expect(view.summary).toEqual({
      content: 'You ran 40km this week.',
      promptVersion: 'v1',
      smsSentAt: '2026-01-08T02:00:00.000Z',
    });
  });
});
