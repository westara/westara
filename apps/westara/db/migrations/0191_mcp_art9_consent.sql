-- Art. 9(2)(a) consent timestamps on an MCP grant (L-155, option B).
--
-- include_art9 alone does not unmask. A read unmasks only when the flag is
-- on, art9_consented_at is set, art9_withdrawn_at is null, the grant is
-- live, and the row is the token holder's own account. Joint stays masked.
--
-- Rollback (manual, service role): db/rollbacks/0191_mcp_art9_consent.down.sql

ALTER TABLE "mcp_oauth_grants"
  ADD COLUMN IF NOT EXISTS "art9_consented_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "art9_consent_version" text,
  ADD COLUMN IF NOT EXISTS "art9_withdrawn_at" timestamp with time zone;
