-- Referral reward ledger: granted free months per household and calendar year.
-- The captain-facing copy promises "Bis zu 12 Monate pro Kalenderjahr"; this
-- table is the counter behind that promise, so a credit above the cap can be
-- refused instead of being a promise the code cannot hold.
-- One row per household and year. Owner writes. App connections cannot write.
-- Rollback: db/rollbacks/0181_referral_reward_months.down.sql (manual).

CREATE TABLE IF NOT EXISTS "referral_reward_months" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "household_id" uuid NOT NULL REFERENCES "households"("id") ON DELETE cascade,
  "calendar_year" integer NOT NULL,
  "months_granted" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "referral_reward_months_calendar_year_check" CHECK ("calendar_year" BETWEEN 2000 AND 2200),
  CONSTRAINT "referral_reward_months_months_check" CHECK ("months_granted" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_reward_months_household_year_uidx"
  ON "referral_reward_months" ("household_id", "calendar_year");
--> statement-breakpoint
ALTER TABLE "referral_reward_months" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_reward_months" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "referral_reward_months_none" ON "referral_reward_months"
  AS PERMISSIVE FOR ALL TO public
  USING (false)
  WITH CHECK (false);
