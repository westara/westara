-- F7b import: a Holen (`bankais:`) or manual slot row names the one bank
-- file line it stands for. Holds that line's primary import hash. The row's
-- own import_hash is never rewritten (Holen dedupe keeps finding it).
-- Additive: nullable, no default, no backfill.
-- Rollback: apps/westara/db/rollbacks/0209_budget_transaction_linked_import_hash.down.sql
ALTER TABLE "budget_transactions"
  ADD COLUMN IF NOT EXISTS "linked_import_hash" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "budget_transactions_linked_import_hash_unique"
  ON "budget_transactions" USING btree ("user_id", "linked_import_hash")
  WHERE "linked_import_hash" IS NOT NULL;
