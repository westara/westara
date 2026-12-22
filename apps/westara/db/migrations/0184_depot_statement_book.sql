-- End-value depots. A marked depot takes a closing value on a date.
-- Trade import and Log a trade stay on unmarked depots.
--
-- Rollback (manual, service role): db/rollbacks/0184_depot_statement_book.down.sql

ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "statement_book" boolean NOT NULL DEFAULT false;
