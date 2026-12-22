-- Permanent aggregator connection id (finAPI bankConnectionId).
-- requisition_id stays the current Web Form / session so re-auth
-- does not overwrite the vendor connection.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "vendor_connection_id" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_ais_connections_vendor_connection_idx"
  ON "bank_ais_connections" ("user_id", "vendor_connection_id")
  WHERE "vendor_connection_id" IS NOT NULL;
--> statement-breakpoint
-- Allow Phase 1 + later provider ids. Legacy gocardless rows stay readable.
ALTER TABLE "bank_ais_connections"
  DROP CONSTRAINT IF EXISTS "bank_ais_connections_provider_check";
--> statement-breakpoint
ALTER TABLE "bank_ais_connections"
  ADD CONSTRAINT "bank_ais_connections_provider_check"
  CHECK ("provider" IN (
    'gocardless',
    'finapi',
    'banksapi',
    'tink',
    'powens',
    'wealthapi',
    'comdirect'
  ));
--> statement-breakpoint
ALTER TABLE "bank_ais_connections"
  ALTER COLUMN "provider" SET DEFAULT 'finapi';
--> statement-breakpoint
UPDATE "bank_ais_connections"
SET "vendor_connection_id" = "requisition_id"
WHERE "vendor_connection_id" IS NULL
  AND "requisition_id" ~ '^[0-9]+$';
