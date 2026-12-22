-- Company label hash → domain. No payee, user, or IBAN.
-- Owner writes. App connections may only read.

CREATE TABLE IF NOT EXISTS "merchant_logo_names" (
  "label_hash" text PRIMARY KEY NOT NULL,
  "status" text NOT NULL,
  "domain" text,
  "fetched_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "merchant_logo_names_hash_check" CHECK (char_length("label_hash") = 64),
  CONSTRAINT "merchant_logo_names_status_check" CHECK ("status" IN ('ready', 'missing')),
  CONSTRAINT "merchant_logo_names_domain_check" CHECK (
    "domain" IS NULL OR "domain" ~ '^[a-z0-9.-]+$'
  ),
  CONSTRAINT "merchant_logo_names_pair_check" CHECK (
    ("status" = 'ready' AND "domain" IS NOT NULL)
    OR ("status" = 'missing' AND "domain" IS NULL)
  )
);

ALTER TABLE "merchant_logo_names" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "merchant_logo_names" FORCE ROW LEVEL SECURITY;

CREATE POLICY "merchant_logo_names_select" ON "merchant_logo_names"
  AS PERMISSIVE FOR SELECT TO public
  USING (true);

CREATE POLICY "merchant_logo_names_insert" ON "merchant_logo_names"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (false);

CREATE POLICY "merchant_logo_names_update" ON "merchant_logo_names"
  AS PERMISSIVE FOR UPDATE TO public
  USING (false)
  WITH CHECK (false);

CREATE POLICY "merchant_logo_names_delete" ON "merchant_logo_names"
  AS PERMISSIVE FOR DELETE TO public
  USING (false);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT ON TABLE "merchant_logo_names" TO captain_app;
  END IF;
END $$;
