-- Logbook identity is per depot. The same ticker (or same broker ref) on two
-- accounts is two positions — never mix lots or skip persist across books.
DROP INDEX IF EXISTS "transactions_user_import_hash_uidx";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_user_account_import_hash_uidx"
  ON "transactions" ("user_id", "account_id", "import_hash")
  WHERE "import_hash" IS NOT NULL;
