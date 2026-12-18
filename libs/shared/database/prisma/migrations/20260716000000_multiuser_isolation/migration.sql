-- Phase 1: multi-user isolation.
-- Add user_id to Session/Activity/Wellness/Checkpoint, switch single-column
-- uniques to per-user composite uniques, and add the new credential/sync-state
-- tables. Existing single-user rows are backfilled to a 'default' user so the
-- foreign keys resolve before the default id scheme changes.

-- Drop the single-column unique indexes that will become composite per-user.
DROP INDEX IF EXISTS "activities_garmin_activity_id_key";
DROP INDEX IF EXISTS "wellness_calendar_date_key";
DROP INDEX IF EXISTS "checkpoints_type_periodStart_periodEnd_key";

-- Add nullable user_id columns first (FK added later, after backfill).
ALTER TABLE "sessions" ADD COLUMN "user_id" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "activities" ADD COLUMN "user_id" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "wellness" ADD COLUMN "user_id" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "checkpoints" ADD COLUMN "user_id" TEXT NOT NULL DEFAULT 'default';

-- Ensure the legacy user exists so backfilled rows resolve their FK.
INSERT INTO "users" ("id", "status")
VALUES ('default', 'active')
ON CONFLICT ("id") DO NOTHING;

-- Create the SyncStatus enum used by GarminSyncState.
CREATE TYPE "SyncStatus" AS ENUM ('ok', 'needs_reauth', 'error');

-- DeviceCredential: one encrypted oauth refresh token per user. The Garmin
-- password is never stored; recovery is via needs_reauth.
CREATE TABLE "device_credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "garmin_username" TEXT,
    "garmin_token_enc" TEXT NOT NULL,
    "token_updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "device_credentials_pkey" PRIMARY KEY ("id")
);

-- GarminSyncState: per-user sync bookkeeping for worker fan-out + recovery.
CREATE TABLE "garmin_sync_states" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "last_sync_at" TIMESTAMP(3),
    "last_sync_status" "SyncStatus" NOT NULL DEFAULT 'ok',
    "needs_reauth" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "garmin_sync_states_pkey" PRIMARY KEY ("id")
);

-- Indexes for the new tables.
CREATE UNIQUE INDEX "device_credentials_user_id_key" ON "device_credentials"("user_id");
CREATE UNIQUE INDEX "garmin_sync_states_user_id_key" ON "garmin_sync_states"("user_id");

-- Composite per-user unique indexes.
CREATE UNIQUE INDEX "activities_user_id_garmin_activity_id_key" ON "activities"("user_id", "garmin_activity_id");
CREATE UNIQUE INDEX "wellness_user_id_calendar_date_key" ON "wellness"("user_id", "calendar_date");
CREATE UNIQUE INDEX "checkpoints_user_id_type_periodStart_periodEnd_key" ON "checkpoints"("user_id", "type", "period_start", "period_end");

-- Single-column indexes on user_id for scoping queries.
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX "activities_user_id_idx" ON "activities"("user_id");
CREATE INDEX "wellness_user_id_idx" ON "wellness"("user_id");
CREATE INDEX "checkpoints_user_id_idx" ON "checkpoints"("user_id");

-- Foreign keys from each back-referencing table to users.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "wellness" ADD CONSTRAINT "wellness_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "device_credentials" ADD CONSTRAINT "device_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "garmin_sync_states" ADD CONSTRAINT "garmin_sync_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Flip the users id default to a generated UUID now that 'default' exists.
ALTER TABLE "users" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
