-- Braiins Hashpower read-only API key (easter egg + active-bids monitor)
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "braiins_api_key" text;