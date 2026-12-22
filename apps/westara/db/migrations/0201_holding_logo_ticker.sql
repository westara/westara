-- Allow a listing ticker in the holding-logo cache key.
-- ISIN and crypto keys stay valid.

ALTER TABLE "holding_logo_cache"
  DROP CONSTRAINT IF EXISTS "holding_logo_cache_key_check";

ALTER TABLE "holding_logo_cache"
  ADD CONSTRAINT "holding_logo_cache_key_check" CHECK (
    "lookup_key" ~ '^(isin:[A-Z]{2}[A-Z0-9]{9}[0-9]|crypto:[A-Z0-9]{2,15}|ticker:[A-Z0-9]{1,12}(\.[A-Z]{1,5})?)$'
  );
