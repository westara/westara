-- Legal holder from the bank (finAPI accountHolderName) for Zuweisen / Vollmacht.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "remote_holder_name" text;
