-- §312k cancellation declarations. Service/owner connection only.
-- A declaration may not match a household, so this is not tenant data.

CREATE TABLE IF NOT EXISTS "contract_cancellations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locale" text NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"account_name" text NOT NULL,
	"account_email" text NOT NULL,
	"confirmation_email" text NOT NULL,
	"plan_choice" text NOT NULL,
	"timing" text NOT NULL,
	"requested_end_on" date,
	"household_id" uuid,
	"user_id" uuid,
	"stripe_subscription_id" text,
	"contract_end_at" timestamp with time zone,
	"end_date_known" boolean DEFAULT false NOT NULL,
	"status" text NOT NULL,
	"confirmation_sent_at" timestamp with time zone,
	"ip_hash" text,
	CONSTRAINT "contract_cancellations_locale_check" CHECK (char_length("locale") BETWEEN 2 AND 5),
	CONSTRAINT "contract_cancellations_kind_check" CHECK ("kind" IN ('ordinary', 'extraordinary')),
	CONSTRAINT "contract_cancellations_reason_check" CHECK ("reason" IS NULL OR (char_length("reason") <= 500 AND "kind" = 'extraordinary')),
	CONSTRAINT "contract_cancellations_name_check" CHECK (char_length(trim("account_name")) > 0 AND char_length("account_name") <= 120),
	CONSTRAINT "contract_cancellations_account_email_check" CHECK (char_length("account_email") BETWEEN 3 AND 320),
	CONSTRAINT "contract_cancellations_confirm_email_check" CHECK (char_length("confirmation_email") BETWEEN 3 AND 320),
	CONSTRAINT "contract_cancellations_plan_check" CHECK ("plan_choice" IN ('solo', 'family')),
	CONSTRAINT "contract_cancellations_timing_check" CHECK ("timing" IN ('next_possible', 'date')),
	CONSTRAINT "contract_cancellations_end_on_check" CHECK (
		("timing" = 'next_possible' AND "requested_end_on" IS NULL)
		OR ("timing" = 'date' AND "requested_end_on" IS NOT NULL)
	),
	CONSTRAINT "contract_cancellations_status_check" CHECK ("status" IN ('recorded', 'stripe_scheduled', 'pending_review')),
	CONSTRAINT "contract_cancellations_ip_hash_check" CHECK ("ip_hash" IS NULL OR char_length("ip_hash") = 64)
);
--> statement-breakpoint
ALTER TABLE "contract_cancellations" ADD CONSTRAINT "contract_cancellations_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "contract_cancellations" ADD CONSTRAINT "contract_cancellations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_cancellations_email_created_idx" ON "contract_cancellations" USING btree ("account_email","created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_cancellations_ip_created_idx" ON "contract_cancellations" USING btree ("ip_hash","created_at" DESC);
--> statement-breakpoint
ALTER TABLE "contract_cancellations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contract_cancellations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "contract_cancellations" FROM captain_app;
  END IF;
END $$;
