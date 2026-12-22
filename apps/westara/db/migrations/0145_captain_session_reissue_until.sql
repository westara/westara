-- Short window so the device that asked to revoke the others can keep
-- presenting its previous token_version until the reissued cookie lands.
-- Nullable. No backfill. Not an IP, hash, or user agent.

ALTER TABLE "captain_sessions"
  ADD COLUMN IF NOT EXISTS "reissue_until" timestamp with time zone;
