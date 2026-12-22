-- MCP connector: OAuth clients, consent grants, hashed tokens, per-call audit.
--
-- Read-only connector. The grant holds the scopes the captain consented to;
-- the token row holds only a SHA-256 hash of the raw token.
--
-- Rollback (manual, service role): db/rollbacks/0182_mcp_connector.down.sql

CREATE TABLE IF NOT EXISTS "mcp_oauth_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"redirect_uris" text[] DEFAULT '{}'::text[] NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "mcp_oauth_clients_client_id_uidx" ON "mcp_oauth_clients" USING btree ("client_id");

CREATE TABLE IF NOT EXISTS "mcp_oauth_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"client_id" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"include_art9" boolean DEFAULT false NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS "mcp_oauth_grants_user_client_uidx" ON "mcp_oauth_grants" USING btree ("user_id", "client_id");
CREATE INDEX IF NOT EXISTS "mcp_oauth_grants_user_idx" ON "mcp_oauth_grants" USING btree ("user_id");

CREATE TABLE IF NOT EXISTS "mcp_oauth_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grant_id" uuid NOT NULL REFERENCES "mcp_oauth_grants"("id") ON DELETE CASCADE,
	"token_hash" text NOT NULL,
	"kind" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"audience" text DEFAULT '' NOT NULL,
	"code_challenge" text,
	"code_challenge_method" text,
	"family_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS "mcp_oauth_tokens_token_hash_uidx" ON "mcp_oauth_tokens" USING btree ("token_hash");
CREATE INDEX IF NOT EXISTS "mcp_oauth_tokens_grant_idx" ON "mcp_oauth_tokens" USING btree ("grant_id");
CREATE INDEX IF NOT EXISTS "mcp_oauth_tokens_expires_idx" ON "mcp_oauth_tokens" USING btree ("expires_at");
CREATE INDEX IF NOT EXISTS "mcp_oauth_tokens_family_idx" ON "mcp_oauth_tokens" USING btree ("family_id");

CREATE TABLE IF NOT EXISTS "mcp_audit_log" (
	"id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"client_id" text NOT NULL,
	"tool" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"result" text DEFAULT 'ok' NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_audit_log_result_check" CHECK ("result" IN ('ok', 'error'))
);

CREATE INDEX IF NOT EXISTS "mcp_audit_log_user_created_idx" ON "mcp_audit_log" USING btree ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "mcp_audit_log_created_idx" ON "mcp_audit_log" USING btree ("created_at");

-- Service role only: the OAuth server reads clients and tokens with the
-- owner pool. captain_app must never touch these tables directly.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "mcp_oauth_clients" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_oauth_grants" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_oauth_tokens" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_audit_log" FROM captain_app;
  END IF;
END $$;

ALTER TABLE "mcp_oauth_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_grants" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mcp_audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mcp_audit_log" FORCE ROW LEVEL SECURITY;

-- Seed the pre-registered clients. Redirect URIs are filled in per platform
-- once the marketplace listing is live; the empty list denies every redirect
-- until then, which is the safe default.
INSERT INTO "mcp_oauth_clients" ("client_id", "client_name", "redirect_uris", "display_name")
VALUES
	('grok', 'Grok', '{}'::text[], 'Grok'),
	('grok-bot', 'Grok Bot', '{}'::text[], 'Grok Bot'),
	('cursor', 'Cursor', '{}'::text[], 'Cursor')
ON CONFLICT ("client_id") DO NOTHING;
