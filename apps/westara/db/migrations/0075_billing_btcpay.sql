-- BTCPay payment rail: payment method on household_billing + invoice attempts + webhook idempotency
ALTER TABLE "household_billing" ADD COLUMN IF NOT EXISTS "payment_method" text;
--> statement-breakpoint
ALTER TABLE "household_billing" ADD COLUMN IF NOT EXISTS "btcpay_invoice_id" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_billing_btcpay_invoice_id_idx"
  ON "household_billing" ("btcpay_invoice_id")
  WHERE "btcpay_invoice_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "billing_btcpay_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" text NOT NULL,
	"kind" text NOT NULL DEFAULT 'checkout',
	"btcpay_invoice_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text NOT NULL DEFAULT 'EUR',
	"status" text NOT NULL DEFAULT 'pending',
	"checkout_url" text,
	"period_days" integer NOT NULL DEFAULT 30,
	"period_start" timestamp with time zone,
	"period_end" timestamp with time zone,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "billing_btcpay_invoices_btcpay_invoice_id_uidx"
  ON "billing_btcpay_invoices" ("btcpay_invoice_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_btcpay_invoices_household_id_idx"
  ON "billing_btcpay_invoices" ("household_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_btcpay_invoices_status_idx"
  ON "billing_btcpay_invoices" ("status");
--> statement-breakpoint
ALTER TABLE "billing_btcpay_invoices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "billing_btcpay_invoices"
    ADD CONSTRAINT "billing_btcpay_invoices_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "billing_btcpay_invoices";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "billing_btcpay_invoices" AS PERMISSIVE FOR SELECT TO public
  USING ("billing_btcpay_invoices"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "billing_btcpay_invoices";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "billing_btcpay_invoices" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("billing_btcpay_invoices"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "billing_btcpay_invoices";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "billing_btcpay_invoices" AS PERMISSIVE FOR UPDATE TO public
  USING ("billing_btcpay_invoices"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())))
  WITH CHECK ("billing_btcpay_invoices"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "billing_btcpay_invoices";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "billing_btcpay_invoices" AS PERMISSIVE FOR DELETE TO public
  USING ("billing_btcpay_invoices"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "billing_btcpay_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"invoice_id" text,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Webhook idempotency: service / owner role only
REVOKE ALL ON TABLE "billing_btcpay_events" FROM captain_app;
