-- When the listing last traded, as the quote vendor states it. The Übersicht
-- counts a share towards "Heute" only on a day its market traded; without this
-- it goes by opening hours, which do not know public holidays.
-- Additive: nullable, no default, no backfill. The next refresh fills it in.
-- Rollback: apps/westara/db/rollbacks/0211_price_cache_market_time.down.sql
ALTER TABLE "price_cache"
  ADD COLUMN IF NOT EXISTS "market_time" timestamp with time zone;
