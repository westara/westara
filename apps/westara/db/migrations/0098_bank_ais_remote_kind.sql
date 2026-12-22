-- Distinguish Giro / savings / card / depot remotes that share an IBAN.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "remote_kind" text;

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "remote_display_name" text;
