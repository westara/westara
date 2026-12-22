-- Public brand logos for known merchant domains. No payee, user, or IBAN.
-- Owner writes. App connections may only read.

CREATE TABLE IF NOT EXISTS "merchant_logo_cache" (
  "domain" text PRIMARY KEY NOT NULL,
  "status" text NOT NULL,
  "content_type" text,
  "body_base64" text,
  "etag" text,
  "fetched_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "merchant_logo_cache_domain_check" CHECK ("domain" ~ '^[a-z0-9.-]+$'),
  CONSTRAINT "merchant_logo_cache_status_check" CHECK ("status" IN ('ready', 'missing')),
  CONSTRAINT "merchant_logo_cache_body_check" CHECK ("body_base64" IS NULL OR char_length("body_base64") <= 90000)
);

ALTER TABLE "merchant_logo_cache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "merchant_logo_cache" FORCE ROW LEVEL SECURITY;

CREATE POLICY "merchant_logo_cache_select" ON "merchant_logo_cache"
  AS PERMISSIVE FOR SELECT TO public
  USING (true);

CREATE POLICY "merchant_logo_cache_insert" ON "merchant_logo_cache"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (false);

CREATE POLICY "merchant_logo_cache_update" ON "merchant_logo_cache"
  AS PERMISSIVE FOR UPDATE TO public
  USING (false)
  WITH CHECK (false);

CREATE POLICY "merchant_logo_cache_delete" ON "merchant_logo_cache"
  AS PERMISSIVE FOR DELETE TO public
  USING (false);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT ON TABLE "merchant_logo_cache" TO captain_app;
  END IF;
END $$;
