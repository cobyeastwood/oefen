-- Phase 3: per-user goal isolation.
--
-- Goals are now per-user (userId). Add user_id backfilled to 'default' (the
-- legacy single user seeded by 20260716000000), indexed, and FK'd to users.
-- Each step is guarded so re-running is a no-op.

ALTER TABLE goals
  ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS goals_user_idx ON goals (user_id);

-- Foreign key (guarded: ADD CONSTRAINT is not idempotent).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_goals_user'
  ) THEN
    ALTER TABLE goals
      ADD CONSTRAINT fk_goals_user
      FOREIGN KEY (user_id) REFERENCES users(id);
  END IF;
END $$;
