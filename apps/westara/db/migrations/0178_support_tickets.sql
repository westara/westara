-- Slim "Hilfe & Kontakt" (from PR #24, 990e994d1): in-app form for signed-in
-- users + ops list at /ops/support. Service/owner connection only.
--
-- IDEMPOTENT ON PURPOSE: PR #24's preview build (2026-09-27) applied an early
-- 0132_support_tickets with this same DDL to shared databases, and main's 0160
-- already forces RLS on support_* tables *if they exist*. So every statement
-- here is IF NOT EXISTS / guarded: a plain create on fresh DBs, a no-op (plus
-- the new plan_hint column) where the leftover tables exist. Leftover
-- contract_support_links / support_privacy_log are left untouched.
--
-- Rollback (manual, service role):
--   DROP TABLE IF EXISTS "support_ticket_messages";
--   DROP TABLE IF EXISTS "support_tickets";
--   DROP SEQUENCE IF EXISTS "support_ticket_ref_seq";

CREATE SEQUENCE IF NOT EXISTS "support_ticket_ref_seq" START WITH 1001;

CREATE TABLE IF NOT EXISTS "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" text DEFAULT ('W-' || nextval('support_ticket_ref_seq')::text) NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"severity" text,
	"category" text NOT NULL,
	"source" text DEFAULT 'form' NOT NULL,
	"subject" text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"locale" text DEFAULT 'de' NOT NULL,
	"user_id" uuid,
	"household_id" uuid,
	"idempotency_key" text NOT NULL,
	"ip_hash" text,
	"sla_due_at" timestamp with time zone NOT NULL,
	"first_reply_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmation_sent_at" timestamp with time zone,
	"support_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"contract_relevant" boolean DEFAULT false NOT NULL,
	CONSTRAINT "support_tickets_status_check" CHECK ("status" IN ('open', 'waiting', 'closed', 'spam')),
	CONSTRAINT "support_tickets_severity_check" CHECK ("severity" IS NULL OR "severity" IN ('S0', 'S1', 'S2', 'S3')),
	CONSTRAINT "support_tickets_category_check" CHECK ("category" IN ('question', 'bug', 'billing', 'privacy', 'feature_request', 'press', 'other')),
	CONSTRAINT "support_tickets_source_check" CHECK ("source" IN ('form', 'email', 'in_app')),
	CONSTRAINT "support_tickets_ref_format_check" CHECK ("ref" ~ '^W-[0-9]+$'),
	CONSTRAINT "support_tickets_closed_at_check" CHECK ("status" NOT IN ('closed', 'spam') OR "closed_at" IS NOT NULL)
);


CREATE UNIQUE INDEX IF NOT EXISTS "support_tickets_ref_uidx" ON "support_tickets" USING btree ("ref");

CREATE UNIQUE INDEX IF NOT EXISTS "support_tickets_idempotency_key_uidx" ON "support_tickets" USING btree ("idempotency_key");

CREATE INDEX IF NOT EXISTS "support_tickets_status_sla_idx" ON "support_tickets" USING btree ("status", "sla_due_at") WHERE "first_reply_at" IS NULL;

CREATE INDEX IF NOT EXISTS "support_tickets_category_status_idx" ON "support_tickets" USING btree ("category", "status");

CREATE INDEX IF NOT EXISTS "support_tickets_status_closed_idx" ON "support_tickets" USING btree ("status", "closed_at");

CREATE INDEX IF NOT EXISTS "support_tickets_email_idx" ON "support_tickets" USING btree (lower("email"));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'support_tickets_user_id_users_id_fk' AND conrelid = 'public.support_tickets'::regclass) THEN
    ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'support_tickets_household_id_households_id_fk' AND conrelid = 'public.support_tickets'::regclass) THEN
    ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "support_ticket_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"author_user_id" uuid,
	"body_text" text NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_ticket_messages_kind_check" CHECK ("kind" IN ('inbound', 'outbound', 'note', 'event'))
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'support_ticket_messages_ticket_id_fk' AND conrelid = 'public.support_ticket_messages'::regclass) THEN
    ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'support_ticket_messages_author_user_id_users_id_fk' AND conrelid = 'public.support_ticket_messages'::regclass) THEN
    ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "support_ticket_messages_ticket_created_idx" ON "support_ticket_messages" USING btree ("ticket_id", "created_at");

-- Tarif at submit (in-app form prefill). Guarded for leftover tables.
ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "plan_hint" text;

ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "support_tickets" FORCE ROW LEVEL SECURITY;
ALTER TABLE "support_ticket_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "support_ticket_messages" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "support_tickets" FROM captain_app;
    REVOKE ALL ON TABLE "support_ticket_messages" FROM captain_app;
    REVOKE ALL ON SEQUENCE "support_ticket_ref_seq" FROM captain_app;
  END IF;
END $$;
