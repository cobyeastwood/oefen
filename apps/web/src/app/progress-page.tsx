import { useEffect, useState } from 'react';

import { getCheckpoints, type Checkpoint } from './api';
import {
  cx,
  pageClass,
  pageErrorClass,
  pageHeaderClass,
  pageInnerWideClass,
  pageLeadClass,
  pageTitleClass,
  progressItemClass,
  progressItemLabelClass,
  progressItemStatsClass,
  progressListClass,
  progressSummaryClass,
} from './ui';

function checkpointLabel(checkpoint: Checkpoint): string {
  const start = new Date(checkpoint.periodStart);
  const end = new Date(checkpoint.periodEnd);
  const range = `${start.toLocaleDateString()} – ${end.toLocaleDateString()}`;
  return `${checkpoint.type.replace(/_/g, ' ')} · ${range}`;
}

function checkpointStats(checkpoint: Checkpoint): string {
  const hours = Math.round((checkpoint.durationS / 3600) * 10) / 10;
  const km = (checkpoint.distanceM / 1000).toFixed(1);
  return `${checkpoint.sessionCount} session${
    checkpoint.sessionCount === 1 ? '' : 's'
  } · ${hours}h · ${km} km`;
}

export function ProgressPage() {
  const [checkpoints, setCheckpoints] = useState<Checkpoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCheckpoints()
      .then((res) => setCheckpoints(res.checkpoints))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load'),
      );
  }, []);

  return (
    <main className={pageClass}>
      <div className={pageInnerWideClass}>
        <header className={pageHeaderClass}>
          <h2 className={pageTitleClass}>Progress</h2>
          <p className={pageLeadClass}>
            Frozen checkpoints and their summaries, newest first.
          </p>
        </header>

        {error ? <p className={pageErrorClass}>{error}</p> : null}

        {checkpoints === null ? (
          <p className={pageLeadClass}>Loading…</p>
        ) : checkpoints.length === 0 ? (
          <p className={pageLeadClass}>No checkpoints yet.</p>
        ) : (
          <ol className={progressListClass}>
            {checkpoints.map((checkpoint) => (
              <li key={checkpoint.id} className={progressItemClass}>
                <p className={progressItemLabelClass}>
                  {checkpointLabel(checkpoint)}
                </p>
                <p className={progressItemStatsClass}>
                  {checkpointStats(checkpoint)}
                </p>
                <p
                  className={cx(
                    progressSummaryClass,
                    !checkpoint.summary && 'text-muted italic',
                  )}
                >
                  {checkpoint.summary?.content ?? 'No summary yet.'}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </main>
  );
}
