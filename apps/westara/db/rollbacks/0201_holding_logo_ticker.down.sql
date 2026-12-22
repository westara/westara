DELETE FROM "holding_logo_cache" WHERE "lookup_key" LIKE 'ticker:%';

ALTER TABLE "holding_logo_cache"
  DROP CONSTRAINT IF EXISTS "holding_logo_cache_key_check";

ALTER TABLE "holding_logo_cache"
  ADD CONSTRAINT "holding_logo_cache_key_check" CHECK (
    "lookup_key" ~ '^(isin:[A-Z]{2}[A-Z0-9]{9}[0-9]|crypto:[A-Z0-9]{2,15})$'
  );
