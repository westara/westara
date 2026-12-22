-- Global equity fundamentals cache (P/E, ROIC, growth, leverage, yield).
-- Shared across tenants — written via owner pool (withOwnerDb), public SELECT.

CREATE TABLE IF NOT EXISTS "fundamentals_cache" (
  "symbol" text PRIMARY KEY NOT NULL,
  "pe_ttm" numeric(18, 6),
  "roic" numeric(18, 6),
  "revenue_growth_yoy" numeric(18, 6),
  "net_debt_to_ebitda" numeric(18, 6),
  "dividend_yield" numeric(18, 6),
  "as_of" date,
  "source" text NOT NULL,
  "fetched_at" timestamptz DEFAULT now() NOT NULL
);

ALTER TABLE "fundamentals_cache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fundamentals_cache" FORCE ROW LEVEL SECURITY;

CREATE POLICY "fundamentals_cache_select" ON "fundamentals_cache"
  AS PERMISSIVE FOR SELECT TO public
  USING (true);

CREATE POLICY "fundamentals_cache_insert" ON "fundamentals_cache"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (false);

CREATE POLICY "fundamentals_cache_update" ON "fundamentals_cache"
  AS PERMISSIVE FOR UPDATE TO public
  USING (false)
  WITH CHECK (false);

CREATE POLICY "fundamentals_cache_delete" ON "fundamentals_cache"
  AS PERMISSIVE FOR DELETE TO public
  USING (false);

CREATE INDEX IF NOT EXISTS "fundamentals_cache_fetched_at_idx"
  ON "fundamentals_cache" ("fetched_at" DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT ON TABLE "fundamentals_cache" TO captain_app;
  END IF;
END $$;
