-- Manual rollback for 0183_statement_books. Service role.

DROP TABLE IF EXISTS "statement_marks";
DROP TABLE IF EXISTS "statement_sleeves";
ALTER TABLE "holdings" DROP COLUMN IF EXISTS "statement_as_of";
ALTER TABLE "user_instruments" DROP CONSTRAINT IF EXISTS "user_instruments_quote_mode_chk";
ALTER TABLE "user_instruments" DROP COLUMN IF EXISTS "quote_mode";
