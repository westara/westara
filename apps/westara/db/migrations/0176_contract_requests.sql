-- § 356a BGB withdrawal function (ported from PR #21: 0138 + 0139 folded).
-- Idempotent: preview builds of #21 may have created contract_requests on
-- shared DBs; every statement is IF NOT EXISTS / DROP-then-ADD, so it is
-- a no-op-or-repair on such DBs and a plain create on fresh ones.
-- Rollback (manual, service role; only if no legal records must be kept):
--   DROP TABLE IF EXISTS "contract_requests";


CREATE TABLE IF NOT EXISTS "contract_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"kind" text DEFAULT 'ordinary' NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"confirmation_email" text NOT NULL,
	"plan_hint" text,
	"contract_ref" text,
	"order_date" text,
	"requested_date" text,
	"reason" text,
	"locale" text DEFAULT 'de' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"idempotency_key" text NOT NULL,
	"matched_user_id" uuid,
	"matched_household_id" uuid,
	"matched_subscription_id" text,
	"matched_role" text,
	"window_status" text,
	"status" text DEFAULT 'received' NOT NULL,
	"stripe_action" text,
	"contract_end_at" timestamp with time zone,
	"refund_review_required" boolean DEFAULT false NOT NULL,
	"refund_amount_cents" integer,
	"refund_currency" text,
	"refund_calc" jsonb,
	"receipt_email_sent_at" timestamp with time zone,
	"account_email_sent_at" timestamp with time zone,
	"support_email_sent_at" timestamp with time zone,
	"processed_at" timestamp with time zone,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contract_requests_type_check" CHECK ("type" IN ('cancel', 'withdraw', 'account_deletion')),
	CONSTRAINT "contract_requests_kind_check" CHECK ("kind" IN ('ordinary', 'extraordinary')),
	CONSTRAINT "contract_requests_status_check" CHECK ("status" IN ('received', 'processed', 'needs_review', 'rejected')),
	CONSTRAINT "contract_requests_window_status_check" CHECK ("window_status" IS NULL OR "window_status" IN ('within', 'outside_window', 'unknown'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "contract_requests_idempotency_key_uidx" ON "contract_requests" USING btree ("idempotency_key");

CREATE INDEX IF NOT EXISTS "contract_requests_status_submitted_idx" ON "contract_requests" USING btree ("status", "submitted_at");

CREATE INDEX IF NOT EXISTS "contract_requests_email_idx" ON "contract_requests" USING btree ("email");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "contract_requests" FROM captain_app;
  END IF;
END $$;

ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "objected_at" timestamp with time zone;
ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "objection_outcome" text;
ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "execution_claimed_at" timestamp with time zone;
ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "executed_at" timestamp with time zone;
ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "executed_by" uuid;
-- Deferred ordinary cancellation (S1): Stripe schedule applied just before
-- the period end when it falls inside the objection window.
ALTER TABLE "contract_requests" ADD COLUMN IF NOT EXISTS "stripe_apply_at" timestamp with time zone;

ALTER TABLE "contract_requests" DROP CONSTRAINT IF EXISTS "contract_requests_status_check";
ALTER TABLE "contract_requests" ADD CONSTRAINT "contract_requests_status_check" CHECK ("status" IN ('received', 'pending_review', 'processed', 'needs_review', 'objected', 'rejected'));

ALTER TABLE "contract_requests" DROP CONSTRAINT IF EXISTS "contract_requests_objection_outcome_check";
ALTER TABLE "contract_requests" ADD CONSTRAINT "contract_requests_objection_outcome_check" CHECK ("objection_outcome" IS NULL OR "objection_outcome" IN ('reverted', 'blocked', 'needs_ops'));

CREATE INDEX IF NOT EXISTS "contract_requests_stripe_apply_idx" ON "contract_requests" USING btree ("stripe_apply_at") WHERE "stripe_apply_at" IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "contract_requests" FROM captain_app;
  END IF;
END $$;

ALTER TABLE "contract_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contract_requests" FORCE ROW LEVEL SECURITY;
