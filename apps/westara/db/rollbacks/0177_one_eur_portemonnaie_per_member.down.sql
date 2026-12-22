-- Rollback for 0177_one_eur_portemonnaie_per_member (manual; never run by the migrator).
-- Restores the 0172 index (any currency, household + user) and drops the
-- open-banking triggers. Does not unflag accounts. Also remove journal idx 177
-- and the drizzle.__drizzle_migrations row before re-applying.

DROP TRIGGER IF EXISTS bank_ais_clear_portemonnaie ON bank_ais_connections;
DROP TRIGGER IF EXISTS accounts_clear_portemonnaie_when_open_banking ON accounts;
DROP FUNCTION IF EXISTS bank_ais_clear_portemonnaie();
DROP FUNCTION IF EXISTS accounts_clear_portemonnaie_when_open_banking();
DROP INDEX IF EXISTS "accounts_one_portemonnaie_per_member_uidx";
CREATE UNIQUE INDEX "accounts_one_portemonnaie_per_member_uidx"
  ON "accounts" USING btree (coalesce("household_id", "user_id"), "user_id")
  WHERE "accounts"."is_portemonnaie";
