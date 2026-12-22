-- Ensure captain_app can use watchlist_stock_scans (idempotent).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "watchlist_stock_scans" TO captain_app;
  END IF;
END $$;
