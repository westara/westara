-- Bargeld P0: which bank account feeds which wallet, and from which day.
-- Additive. Ids, a flag and a date only: no amounts, no text, no names.
-- Applying migrations on prod Neon runs this file. Do not edit it after apply.

CREATE TABLE IF NOT EXISTS "cash_wallet_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"wallet_account_id" uuid NOT NULL,
	"apply_from" date NOT NULL,
	"wallet_created" boolean DEFAULT false NOT NULL,
	"created_rule_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_wallet_links_user_bank" UNIQUE ("user_id", "bank_account_id")
);
--> statement-breakpoint
ALTER TABLE "cash_wallet_links" ADD CONSTRAINT "cash_wallet_links_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cash_wallet_links" ADD CONSTRAINT "cash_wallet_links_bank_account_id_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cash_wallet_links" ADD CONSTRAINT "cash_wallet_links_wallet_account_id_accounts_id_fk" FOREIGN KEY ("wallet_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cash_wallet_links_wallet_idx" ON "cash_wallet_links" USING btree ("wallet_account_id");
--> statement-breakpoint
ALTER TABLE "cash_wallet_links" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cash_wallet_links" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "cash_wallet_links" AS PERMISSIVE FOR SELECT TO public USING ("cash_wallet_links"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "cash_wallet_links" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("cash_wallet_links"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "cash_wallet_links" AS PERMISSIVE FOR UPDATE TO public USING ("cash_wallet_links"."user_id" = (select captain.uid())) WITH CHECK ("cash_wallet_links"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "cash_wallet_links" AS PERMISSIVE FOR DELETE TO public USING ("cash_wallet_links"."user_id" = (select captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cash_wallet_links" TO captain_app;
  END IF;
END $$;
