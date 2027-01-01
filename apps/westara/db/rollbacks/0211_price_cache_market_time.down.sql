-- Drops the vendor's trade time. "Heute" goes by opening hours again.
ALTER TABLE "price_cache" DROP COLUMN IF EXISTS "market_time";
