-- Broker order / position id for first-class reimport matching (no symbol).
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "external_ref" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_user_external_ref_idx"
  ON "transactions" ("user_id", "external_ref");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_user_account_external_ref_uidx"
  ON "transactions" ("user_id", "account_id", "external_ref")
  WHERE "external_ref" IS NOT NULL;
