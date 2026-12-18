export type ActivityDraft = {
  externalId: number;
  typeKey: string;
  sport: string;
  occurredAt: Date;
  durationS: number;
  distanceM: number;
  avgHr: number | null;
  maxHr: number | null;
  rpe: number | null;
  feel: string | null;
  title: string | null;
};

export type WellnessDayPayload = {
  calendarDate: Date;
  steps: number | null;
  sleepSeconds: number | null;
  deepSleepSeconds: number | null;
  lightSleepSeconds: number | null;
  remSleepSeconds: number | null;
  awakeSleepSeconds: number | null;
  restingHeartRate: number | null;
  minHeartRate: number | null;
  maxHeartRate: number | null;
  weightPounds: number | null;
  hydrationOz: number | null;
};

/**
 * Minimal shape of a user the sync pipeline needs: its identity (for per-user
 * scoping) and the last-sync watermark (`createdAt`/`lastSyncAt`). Structurally
 * accepts a `UserRecord` from the database layer.
 */
export type SyncUser = {
  /** Owning user id — threads into every DB read/write for isolation. */
  id: string;
  /** Last-sync watermark: activities after this are fetched. */
  createdAt: Date | string;
  /** Account status, used by callers to gate syncing. */
  status?: string;
};

