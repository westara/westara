CREATE TABLE "fx_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_currency" char(3) NOT NULL,
	"to_currency" char(3) DEFAULT 'EUR' NOT NULL,
	"rate" numeric(12, 6) NOT NULL,
	"as_of_date" date NOT NULL,
	"source" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rates_from_to_date_unique" UNIQUE("from_currency","to_currency","as_of_date")
);
--> statement-breakpoint
ALTER TABLE "fx_rates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "fx_rates" AS PERMISSIVE FOR SELECT TO public USING (true);
--> statement-breakpoint
ALTER TABLE "holdings" ADD COLUMN "currency" char(3) DEFAULT 'EUR' NOT NULL;
--> statement-breakpoint
ALTER TABLE "holdings" ADD COLUMN "cost_basis_base" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "holdings" ADD COLUMN "last_price_native" numeric(18, 6);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "fee_base" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "tax_base" numeric(18, 2);
--> statement-breakpoint
UPDATE "holdings" SET "currency" = 'USD' WHERE "asset_class" = 'us_equity';
--> statement-breakpoint
UPDATE "holdings" SET "currency" = 'EUR' WHERE "asset_class" IN ('eu_equity', 'etf', 'crypto', 'cash', 'other');
--> statement-breakpoint
UPDATE "holdings" h
SET "cost_basis_base" = h."cost_basis"
WHERE h."cost_basis" IS NOT NULL;
--> statement-breakpoint
UPDATE "holdings" h
SET "last_price_native" = h."last_price"
WHERE h."last_price" IS NOT NULL;
--> statement-breakpoint
UPDATE "transactions" t
SET "fee_base" = COALESCE(t."fee", 0) * COALESCE(t."fx_rate", 1),
    "tax_base" = COALESCE(t."tax", 0) * COALESCE(t."fx_rate", 1);