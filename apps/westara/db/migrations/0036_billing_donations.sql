CREATE TABLE "billing_donation_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"stripe_subscription_id" text,
	"amount_cents" integer,
	"currency" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "billing_donation_events_checkout_session_unique" ON "billing_donation_events" ("stripe_checkout_session_id") WHERE "stripe_checkout_session_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "billing_donation_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE "billing_stripe_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "billing_donation_events" ADD CONSTRAINT "billing_donation_events_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "billing_donation_events" AS PERMISSIVE FOR SELECT TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "billing_donation_events" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "billing_donation_events" AS PERMISSIVE FOR UPDATE TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid()))) WITH CHECK ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "billing_donation_events" AS PERMISSIVE FOR DELETE TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));