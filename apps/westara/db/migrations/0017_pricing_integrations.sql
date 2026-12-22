-- Per-captain market data API keys (Polygon stocks, CoinGecko crypto, Finnhub fallback)
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "polygon_api_key" text,
  ADD COLUMN IF NOT EXISTS "finnhub_api_key" text,
  ADD COLUMN IF NOT EXISTS "coingecko_api_key" text;