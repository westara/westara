ALTER TABLE "user_instruments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "audit_log";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "audit_log" AS PERMISSIVE FOR SELECT TO public USING ("audit_log"."user_id" = (select auth.uid()));