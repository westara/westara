-- Persist watchlist / War Room stock intelligence briefings (per user + symbol).

CREATE TABLE IF NOT EXISTS "watchlist_stock_scans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "symbol" text NOT NULL,
  "result" jsonb NOT NULL,
  "model_id" text,
  "source" text NOT NULL DEFAULT 'grok',
  "scanned_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "watchlist_stock_scans_user_symbol" UNIQUE ("user_id", "symbol")
);

ALTER TABLE "watchlist_stock_scans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "watchlist_stock_scans" FORCE ROW LEVEL SECURITY;

CREATE POLICY "watchlist_stock_scans_select" ON "watchlist_stock_scans"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "watchlist_stock_scans_insert" ON "watchlist_stock_scans"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "watchlist_stock_scans_update" ON "watchlist_stock_scans"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "watchlist_stock_scans_delete" ON "watchlist_stock_scans"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE INDEX IF NOT EXISTS "watchlist_stock_scans_user_scanned_idx"
  ON "watchlist_stock_scans" ("user_id", "scanned_at" DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "watchlist_stock_scans" TO captain_app;
  END IF;
END $$;
