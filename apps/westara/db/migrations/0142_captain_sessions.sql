-- 0142_captain_sessions
-- Active sessions sidecar for per-device sign-out.
-- Tags 0140 and 0141 are reserved for other pending work and must land
-- before this file. The journal idx is the next free idx after 0139;
-- when 0140/0141 are inserted, renumber this entry's idx to 142.
--
-- Stored: session id, user id, timestamps, parsed device label, country, city.
-- Never a raw IP, an IP hash, or the raw User-Agent string.
-- Household owners do not see member sessions: policies key on user_id only.

CREATE TABLE IF NOT EXISTS "captain_sessions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone,
  "device_label" varchar(80) NOT NULL,
  "country" char(2),
  "city" varchar(80),
  CONSTRAINT "captain_sessions_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_sessions_user_id_idx"
  ON "captain_sessions" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_sessions_user_device_country_idx"
  ON "captain_sessions" ("user_id", "device_label", "country");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_sessions_last_seen_at_idx"
  ON "captain_sessions" ("last_seen_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_sessions_revoked_at_idx"
  ON "captain_sessions" ("revoked_at");
--> statement-breakpoint
ALTER TABLE "captain_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "captain_sessions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "captain_sessions_select" ON "captain_sessions"
  AS PERMISSIVE FOR SELECT TO public
  USING ("captain_sessions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_sessions_insert" ON "captain_sessions"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("captain_sessions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_sessions_update" ON "captain_sessions"
  AS PERMISSIVE FOR UPDATE TO public
  USING ("captain_sessions"."user_id" = (select captain.uid()))
  WITH CHECK ("captain_sessions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_sessions_delete" ON "captain_sessions"
  AS PERMISSIVE FOR DELETE TO public
  USING ("captain_sessions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "captain_security_mail_sends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "sent_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "captain_security_mail_sends_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "captain_security_mail_sends_kind_chk"
    CHECK ("kind" = 'new_sign_in')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_security_mail_sends_sent_at_idx"
  ON "captain_security_mail_sends" ("sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_security_mail_sends_user_id_idx"
  ON "captain_security_mail_sends" ("user_id");
--> statement-breakpoint
ALTER TABLE "captain_security_mail_sends" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "captain_security_mail_sends" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "captain_security_mail_sends_select" ON "captain_security_mail_sends"
  AS PERMISSIVE FOR SELECT TO public
  USING ("captain_security_mail_sends"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_security_mail_sends_insert" ON "captain_security_mail_sends"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("captain_security_mail_sends"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_security_mail_sends_update" ON "captain_security_mail_sends"
  AS PERMISSIVE FOR UPDATE TO public
  USING ("captain_security_mail_sends"."user_id" = (select captain.uid()))
  WITH CHECK ("captain_security_mail_sends"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_security_mail_sends_delete" ON "captain_security_mail_sends"
  AS PERMISSIVE FOR DELETE TO public
  USING ("captain_security_mail_sends"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "captain_session_stepup_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "sid" uuid NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "captain_session_stepup_tokens_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "captain_session_stepup_tokens_sid_fk"
    FOREIGN KEY ("sid") REFERENCES "public"."captain_sessions"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "captain_session_stepup_tokens_hash_idx"
  ON "captain_session_stepup_tokens" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "captain_session_stepup_tokens_expires_at_idx"
  ON "captain_session_stepup_tokens" ("expires_at");
--> statement-breakpoint
ALTER TABLE "captain_session_stepup_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "captain_session_stepup_tokens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "captain_session_stepup_tokens_select" ON "captain_session_stepup_tokens"
  AS PERMISSIVE FOR SELECT TO public
  USING ("captain_session_stepup_tokens"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_session_stepup_tokens_insert" ON "captain_session_stepup_tokens"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("captain_session_stepup_tokens"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_session_stepup_tokens_update" ON "captain_session_stepup_tokens"
  AS PERMISSIVE FOR UPDATE TO public
  USING ("captain_session_stepup_tokens"."user_id" = (select captain.uid()))
  WITH CHECK ("captain_session_stepup_tokens"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "captain_session_stepup_tokens_delete" ON "captain_session_stepup_tokens"
  AS PERMISSIVE FOR DELETE TO public
  USING ("captain_session_stepup_tokens"."user_id" = (select captain.uid()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "captain_sessions" TO captain_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "captain_security_mail_sends" TO captain_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "captain_session_stepup_tokens" TO captain_app;
