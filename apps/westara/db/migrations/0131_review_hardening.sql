-- AI credit sums and auth throttle counts filter audit_log by action and time.
CREATE INDEX IF NOT EXISTS "audit_log_user_action_created_idx"
  ON "audit_log" ("user_id", "action", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_auth_attempt_idx"
  ON "audit_log" ("entity_type", "created_at")
  WHERE "action" = 'auth_attempt';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_invites_token_hash_idx"
  ON "household_invites" ("token_hash");
--> statement-breakpoint
-- Roles are a closed set. NOT VALID enforces new writes without scanning legacy rows.
ALTER TABLE "household_members" DROP CONSTRAINT IF EXISTS "household_members_role_check";
--> statement-breakpoint
ALTER TABLE "household_members"
  ADD CONSTRAINT "household_members_role_check"
  CHECK ("role" IN ('owner', 'admin', 'member', 'viewer')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "household_invites" DROP CONSTRAINT IF EXISTS "household_invites_role_check";
--> statement-breakpoint
ALTER TABLE "household_invites"
  ADD CONSTRAINT "household_invites_role_check"
  CHECK ("role" IN ('admin', 'member', 'viewer')) NOT VALID;
--> statement-breakpoint
-- Stripe webhook claims: rows written by older code are complete ('done').
ALTER TABLE "billing_stripe_events" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'done' NOT NULL;
--> statement-breakpoint
ALTER TABLE "billing_stripe_events" ADD COLUMN IF NOT EXISTS "claimed_at" timestamp with time zone DEFAULT now() NOT NULL;
