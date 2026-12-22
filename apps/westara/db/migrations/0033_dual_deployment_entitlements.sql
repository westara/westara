CREATE TABLE "household_billing" (
	"household_id" uuid PRIMARY KEY NOT NULL,
	"plan_id" text DEFAULT 'sovereign_full' NOT NULL,
	"billing_mode" text DEFAULT 'none' NOT NULL,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"subscription_status" text,
	"current_period_end" timestamp with time zone,
	"supporter_tier" text DEFAULT 'none' NOT NULL,
	"supporter_since" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_billing" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE "household_entitlement_overrides" (
	"household_id" uuid NOT NULL,
	"entitlement_key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_entitlement_overrides_household_id_entitlement_key_pk" PRIMARY KEY("household_id","entitlement_key")
);
--> statement-breakpoint
ALTER TABLE "household_entitlement_overrides" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "household_billing" ADD CONSTRAINT "household_billing_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "household_entitlement_overrides" ADD CONSTRAINT "household_entitlement_overrides_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_billing" AS PERMISSIVE FOR SELECT TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_billing" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_billing" AS PERMISSIVE FOR UPDATE TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid()))) WITH CHECK ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_billing" AS PERMISSIVE FOR DELETE TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_entitlement_overrides" AS PERMISSIVE FOR SELECT TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_entitlement_overrides" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_entitlement_overrides" AS PERMISSIVE FOR UPDATE TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid()))) WITH CHECK ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_entitlement_overrides" AS PERMISSIVE FOR DELETE TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select auth.uid())));