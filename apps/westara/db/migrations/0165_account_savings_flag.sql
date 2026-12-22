-- Optional Sparkonto flag. Null means guess from type and name.
-- No backfill. Existing rows stay null.
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "savings_account" boolean;
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "accounts" FORCE ROW LEVEL SECURITY;
