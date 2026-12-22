-- Übersicht "Neu für dich" facts: per-user seen / moved / hidden state so the
-- card, the B1 lines and the bell agree across devices.
-- Ids and timestamps only: no amounts, no text, no names.
-- Applying migrations on prod Neon runs this file. Do not edit it after apply.

CREATE TABLE IF NOT EXISTS "overview_insight_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"fact_id" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"moved_at" timestamp with time zone,
	"hidden_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "overview_insight_states_user_scope_fact" UNIQUE ("user_id", "scope_key", "fact_id"),
	CONSTRAINT "overview_insight_states_scope_key_check" CHECK (char_length("scope_key") BETWEEN 1 AND 64),
	CONSTRAINT "overview_insight_states_fact_id_check" CHECK (char_length("fact_id") BETWEEN 1 AND 64)
);
--> statement-breakpoint
ALTER TABLE "overview_insight_states" ADD CONSTRAINT "overview_insight_states_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "overview_insight_states_user_updated_idx" ON "overview_insight_states" USING btree ("user_id","updated_at");
--> statement-breakpoint
ALTER TABLE "overview_insight_states" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "overview_insight_states" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "overview_insight_states" AS PERMISSIVE FOR SELECT TO public USING ("overview_insight_states"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "overview_insight_states" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("overview_insight_states"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "overview_insight_states" AS PERMISSIVE FOR UPDATE TO public USING ("overview_insight_states"."user_id" = (select captain.uid())) WITH CHECK ("overview_insight_states"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "overview_insight_states" AS PERMISSIVE FOR DELETE TO public USING ("overview_insight_states"."user_id" = (select captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "overview_insight_states" TO captain_app;
  END IF;
END $$;
