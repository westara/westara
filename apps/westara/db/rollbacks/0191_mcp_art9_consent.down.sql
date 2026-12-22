-- Roll back 0191_mcp_art9_consent. Service role. Drops the consent columns.
-- Existing include_art9 values stay. Without the timestamps they cannot unmask.

ALTER TABLE "mcp_oauth_grants"
  DROP COLUMN IF EXISTS "art9_withdrawn_at",
  DROP COLUMN IF EXISTS "art9_consent_version",
  DROP COLUMN IF EXISTS "art9_consented_at";
