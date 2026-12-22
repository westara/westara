-- Multi-account AIS: one row per provider account under the same requisition.
-- Drop unique (user_id, requisition_id); allow many linked accounts per consent.

DROP INDEX IF EXISTS "bank_ais_connections_user_requisition_uidx";

-- At most one pending shell per requisition (provider_account_id null)
CREATE UNIQUE INDEX IF NOT EXISTS "bank_ais_connections_user_req_pending_uidx"
  ON "bank_ais_connections" ("user_id", "requisition_id")
  WHERE "provider_account_id" IS NULL AND "status" = 'pending';

-- Unique linked provider account per user + requisition
CREATE UNIQUE INDEX IF NOT EXISTS "bank_ais_connections_user_req_provider_uidx"
  ON "bank_ais_connections" ("user_id", "requisition_id", "provider_account_id")
  WHERE "provider_account_id" IS NOT NULL;
