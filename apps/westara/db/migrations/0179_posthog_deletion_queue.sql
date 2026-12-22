-- Retry queue for PostHog person/event deletions (L-67 step 5).
-- Holds only hashed distinct ids (u_/h_ + hex). No raw user id, email or name.
-- Owner writes. App connections cannot read or write.

CREATE TABLE IF NOT EXISTS "posthog_deletion_queue" (
  "id" bigserial PRIMARY KEY,
  "distinct_ids" text[] NOT NULL,
  "reason" text NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "last_status" integer,
  "next_attempt_at" timestamptz DEFAULT now() NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "posthog_deletion_queue_reason_check" CHECK ("reason" IN ('failed', 'skipped')),
  CONSTRAINT "posthog_deletion_queue_attempts_check" CHECK ("attempts" >= 0)
);

CREATE INDEX IF NOT EXISTS "posthog_deletion_queue_due_idx"
  ON "posthog_deletion_queue" ("next_attempt_at");

ALTER TABLE "posthog_deletion_queue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "posthog_deletion_queue" FORCE ROW LEVEL SECURITY;

CREATE POLICY "posthog_deletion_queue_none" ON "posthog_deletion_queue"
  AS PERMISSIVE FOR ALL TO public
  USING (false)
  WITH CHECK (false);
