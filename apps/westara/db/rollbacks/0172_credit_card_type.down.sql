-- Rollback for 0172_credit_card_type (manual; never run by the migrator).
-- Drops the Portemonnaie index and column. The enum value 'credit_card'
-- STAYS: Postgres cannot drop an enum value, and it is harmless unused.
-- REFUSES while any account is typed credit_card: moving cards back to
-- bank_cash would count them as cash again. Reclassify them by hand first
-- (with the owner's OK), then rerun. Also remove the journal entry idx 172 /
-- drizzle.__drizzle_migrations row before re-applying.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "accounts" WHERE "account_type" = 'credit_card') THEN
    RAISE EXCEPTION 'credit_card rows exist; refusing rollback 0172';
  END IF;
END $$;
DROP INDEX IF EXISTS "accounts_one_portemonnaie_per_member_uidx";
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "is_portemonnaie";
