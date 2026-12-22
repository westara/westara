-- Auth conversion outcomes — first-party daily rollups (no PII, no external analytics).
-- Written via owner/service connection (withOwnerDb / withServiceDb).

CREATE TABLE IF NOT EXISTS "auth_funnel_daily" (
  "day" date NOT NULL,
  "event" text NOT NULL,
  "layout" text NOT NULL DEFAULT 'v2-density-split',
  "count" integer NOT NULL DEFAULT 0,
  CONSTRAINT "auth_funnel_daily_pk" PRIMARY KEY ("day", "event", "layout"),
  CONSTRAINT "auth_funnel_daily_count_nonneg" CHECK ("count" >= 0)
);

CREATE INDEX IF NOT EXISTS "auth_funnel_daily_day_idx"
  ON "auth_funnel_daily" ("day" DESC);

COMMENT ON TABLE "auth_funnel_daily" IS
  'Platform auth conversion counters (login/signup/verify outcomes). Counts only.';
