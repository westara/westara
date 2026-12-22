-- Bitcoin watch-only: enforce AES-GCM enc:v1: blobs at rest (no plaintext zpub/URL).
-- Fail closed if any legacy plaintext rows exist — disconnect + reconnect after encrypt key is set.

-- Refuse migration if plaintext secrets already present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "btc_watch_connections"
    WHERE "xpub_encrypted" IS NOT NULL
      AND "xpub_encrypted" NOT LIKE 'enc:v1:%'
  ) THEN
    RAISE EXCEPTION
      'btc_watch_connections has plaintext xpub_encrypted rows — set INTEGRATION_SECRETS_KEY, disconnect/reconnect, then re-run migrate';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "btc_watch_connections"
    WHERE "indexer_url_encrypted" IS NOT NULL
      AND "indexer_url_encrypted" NOT LIKE 'enc:v1:%'
  ) THEN
    RAISE EXCEPTION
      'btc_watch_connections has plaintext indexer_url_encrypted rows — disconnect/reconnect, then re-run migrate';
  END IF;
END $$;

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_xpub_enc_prefix";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_xpub_enc_prefix"
  CHECK ("xpub_encrypted" LIKE 'enc:v1:%');

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_indexer_enc_prefix";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_indexer_enc_prefix"
  CHECK (
    "indexer_url_encrypted" IS NULL
    OR "indexer_url_encrypted" LIKE 'enc:v1:%'
  );
