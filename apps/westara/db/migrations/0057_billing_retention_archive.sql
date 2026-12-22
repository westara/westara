CREATE TABLE "household_billing_archive" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"household_name" text NOT NULL,
	"household_created_at" timestamp with time zone,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archive_reason" text NOT NULL,
	"plan_id" text NOT NULL,
	"billing_mode" text NOT NULL,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"subscription_status" text,
	"current_period_end" timestamp with time zone,
	"supporter_tier" text NOT NULL,
	"supporter_since" timestamp with time zone,
	"comped_until" timestamp with time zone,
	"comped_note" text,
	"billing_updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "household_billing_archive_household_id_idx" ON "household_billing_archive" USING btree ("household_id");
--> statement-breakpoint
CREATE INDEX "household_billing_archive_owner_id_idx" ON "household_billing_archive" USING btree ("owner_id");
--> statement-breakpoint
CREATE INDEX "household_billing_archive_stripe_customer_id_idx" ON "household_billing_archive" USING btree ("stripe_customer_id");
--> statement-breakpoint
CREATE TABLE "billing_donation_events_archive" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_event_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"household_name" text NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"stripe_subscription_id" text,
	"amount_cents" integer,
	"currency" text,
	"status" text NOT NULL,
	"event_created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archive_reason" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "billing_donation_events_archive_household_id_idx" ON "billing_donation_events_archive" USING btree ("household_id");
--> statement-breakpoint
CREATE INDEX "billing_donation_events_archive_owner_id_idx" ON "billing_donation_events_archive" USING btree ("owner_id");
--> statement-breakpoint
CREATE INDEX "billing_donation_events_archive_source_event_id_idx" ON "billing_donation_events_archive" USING btree ("source_event_id");
--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_household_id_households_id_fk";
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "household_billing" DROP CONSTRAINT "household_billing_household_id_households_id_fk";
--> statement-breakpoint
ALTER TABLE "household_billing" ADD CONSTRAINT "household_billing_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "billing_donation_events" DROP CONSTRAINT "billing_donation_events_household_id_households_id_fk";
--> statement-breakpoint
ALTER TABLE "billing_donation_events" ADD CONSTRAINT "billing_donation_events_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE restrict ON UPDATE no action;