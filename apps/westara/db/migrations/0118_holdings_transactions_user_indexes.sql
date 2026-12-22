-- Catch up indexes declared in domain-schema.ts that 0000 never created.
-- IF NOT EXISTS: safe if a Neon branch already has a manual copy.
CREATE INDEX IF NOT EXISTS "holdings_user_id_idx"
  ON "holdings" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "holdings_user_symbol_idx"
  ON "holdings" USING btree ("user_id", "symbol");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_user_date_idx"
  ON "transactions" USING btree ("user_id", "transaction_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_user_symbol_idx"
  ON "transactions" USING btree ("user_id", "symbol");
--> statement-breakpoint
-- Logbook-by-account filter: user_id + account_id + date (hot path in logbook.ts).
CREATE INDEX IF NOT EXISTS "transactions_user_account_date_idx"
  ON "transactions" USING btree ("user_id", "account_id", "transaction_date");
