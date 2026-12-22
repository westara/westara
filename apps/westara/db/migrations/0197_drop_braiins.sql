-- NO ROLLBACK. This migration is irreversible.
-- The dropped column braiins_api_key and the deleted braiins_integration override rows
-- cannot be restored except from a Neon backup branch or PITR.
-- Braiins Hashpower is gone. Drop the stored read-only token and leftover flag.
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "braiins_api_key";
--> statement-breakpoint
-- FORCE RLS hides these rows from the migration owner. Lift it for this statement.
ALTER TABLE "household_entitlement_overrides" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DELETE FROM "household_entitlement_overrides"
WHERE "entitlement_key" = 'braiins_integration';
--> statement-breakpoint
ALTER TABLE "household_entitlement_overrides" FORCE ROW LEVEL SECURITY;
