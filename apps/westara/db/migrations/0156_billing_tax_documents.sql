-- One VAT document sequence for Stripe and BTCPay.
-- Owners may read their rows. Service writes. Household delete keeps the
-- document (German invoice retention) and clears household_id.

CREATE SEQUENCE IF NOT EXISTS "billing_tax_document_seq";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "billing_tax_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid,
	"kind" text NOT NULL,
	"seq" bigint NOT NULL DEFAULT nextval('billing_tax_document_seq'),
	"number" text NOT NULL,
	"rail" text NOT NULL,
	"source_id" text NOT NULL,
	"currency" text NOT NULL DEFAULT 'eur',
	"net_cents" integer NOT NULL,
	"vat_cents" integer NOT NULL,
	"gross_cents" integer NOT NULL,
	"vat_rate_bps" integer NOT NULL,
	"period_start" timestamp with time zone,
	"period_end" timestamp with time zone,
	"evidence_a_kind" text,
	"evidence_a_country" text,
	"evidence_b_kind" text,
	"evidence_b_country" text,
	"related_document_id" uuid,
	"stripe_credit_note_id" text,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_tax_documents_kind_check" CHECK ("kind" IN ('invoice', 'credit_note')),
	CONSTRAINT "billing_tax_documents_rail_check" CHECK ("rail" IN ('stripe', 'btcpay')),
	CONSTRAINT "billing_tax_documents_currency_check" CHECK ("currency" = 'eur'),
	CONSTRAINT "billing_tax_documents_source_check" CHECK (char_length("source_id") BETWEEN 1 AND 200),
	CONSTRAINT "billing_tax_documents_money_check" CHECK (
		"net_cents" >= 0 AND "vat_cents" >= 0 AND "gross_cents" >= 0
		AND "gross_cents" = "net_cents" + "vat_cents"
		AND "vat_rate_bps" >= 0 AND "vat_rate_bps" <= 10000
	),
	CONSTRAINT "billing_tax_documents_credit_check" CHECK (
		("kind" = 'invoice' AND "related_document_id" IS NULL)
		OR ("kind" = 'credit_note' AND "related_document_id" IS NOT NULL)
	),
	CONSTRAINT "billing_tax_documents_evidence_check" CHECK (
		(
			"evidence_a_kind" IS NULL AND "evidence_a_country" IS NULL
			AND "evidence_b_kind" IS NULL AND "evidence_b_country" IS NULL
		)
		OR (
			"evidence_a_kind" IN ('billing_address', 'ip_country', 'payment_method_country')
			AND "evidence_a_country" ~ '^[A-Z]{2}$'
			AND "evidence_b_kind" IS NULL AND "evidence_b_country" IS NULL
		)
		OR (
			"evidence_a_kind" IN ('billing_address', 'ip_country', 'payment_method_country')
			AND "evidence_b_kind" IN ('billing_address', 'ip_country', 'payment_method_country')
			AND "evidence_a_kind" <> "evidence_b_kind"
			AND "evidence_a_country" ~ '^[A-Z]{2}$'
			AND "evidence_b_country" ~ '^[A-Z]{2}$'
		)
	)
);
--> statement-breakpoint
ALTER TABLE "billing_tax_documents" ADD CONSTRAINT "billing_tax_documents_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "billing_tax_documents" ADD CONSTRAINT "billing_tax_documents_related_document_id_fk" FOREIGN KEY ("related_document_id") REFERENCES "public"."billing_tax_documents"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "billing_tax_documents_seq_uidx" ON "billing_tax_documents" ("seq");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "billing_tax_documents_number_uidx" ON "billing_tax_documents" ("number");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "billing_tax_documents_source_uidx" ON "billing_tax_documents" ("rail", "kind", "source_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_tax_documents_household_id_idx" ON "billing_tax_documents" ("household_id");
--> statement-breakpoint
ALTER TABLE "billing_tax_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "billing_tax_documents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "billing_tax_documents";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "billing_tax_documents" AS PERMISSIVE FOR SELECT TO public
  USING ("billing_tax_documents"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "billing_tax_documents";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "billing_tax_documents";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "billing_tax_documents";
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT ON TABLE "billing_tax_documents" TO captain_app;
  END IF;
END $$;
