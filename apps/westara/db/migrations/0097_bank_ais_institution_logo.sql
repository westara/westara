-- Persist aggregator institution marks for the Accounts list (AIS-linked cash).

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "institution_logo_url" text;
