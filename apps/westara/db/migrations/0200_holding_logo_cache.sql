-- Public holding marks keyed by ISIN or crypto symbol. No captain.
-- Owner writes. App connections may only read.

CREATE TABLE IF NOT EXISTS "holding_logo_cache" (
  "lookup_key" text PRIMARY KEY NOT NULL,
  "status" text NOT NULL,
  "content_type" text,
  "body_base64" text,
  "etag" text,
  "fetched_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "holding_logo_cache_key_check" CHECK (
    "lookup_key" ~ '^(isin:[A-Z]{2}[A-Z0-9]{9}[0-9]|crypto:[A-Z0-9]{2,15})$'
  ),
  CONSTRAINT "holding_logo_cache_status_check" CHECK (
    "status" IN ('ready', 'missing')
  ),
  CONSTRAINT "holding_logo_cache_body_check" CHECK (
    (
      "status" = 'ready'
      AND "body_base64" IS NOT NULL
      AND "content_type" IS NOT NULL
      AND char_length("body_base64") <= 90000
    )
    OR ("status" = 'missing' AND "body_base64" IS NULL)
  )
);

ALTER TABLE "holding_logo_cache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "holding_logo_cache" FORCE ROW LEVEL SECURITY;

CREATE POLICY "holding_logo_cache_select" ON "holding_logo_cache"
  AS PERMISSIVE FOR SELECT TO public
  USING (true);

CREATE POLICY "holding_logo_cache_insert" ON "holding_logo_cache"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (false);

CREATE POLICY "holding_logo_cache_update" ON "holding_logo_cache"
  AS PERMISSIVE FOR UPDATE TO public
  USING (false)
  WITH CHECK (false);

CREATE POLICY "holding_logo_cache_delete" ON "holding_logo_cache"
  AS PERMISSIVE FOR DELETE TO public
  USING (false);

CREATE INDEX IF NOT EXISTS "holding_logo_cache_fetched_at_idx"
  ON "holding_logo_cache" ("fetched_at" DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT ON TABLE "holding_logo_cache" TO captain_app;
  END IF;
END $$;
