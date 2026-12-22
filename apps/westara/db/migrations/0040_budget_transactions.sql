CREATE TABLE "budget_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid,
	"date" date NOT NULL,
	"payee" text DEFAULT '' NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"flow" text DEFAULT 'expense' NOT NULL,
	"category" text NOT NULL,
	"notes" text,
	"import_hash" text,
	"cleared" boolean DEFAULT false NOT NULL,
	"transfer_pair_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_transactions_flow_check" CHECK ("flow" IN ('income', 'expense'))
);
--> statement-breakpoint
ALTER TABLE "budget_transactions" ADD CONSTRAINT "budget_transactions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "budget_transactions" ADD CONSTRAINT "budget_transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "budget_transactions_user_date_idx" ON "budget_transactions" USING btree ("user_id","date");
--> statement-breakpoint
CREATE UNIQUE INDEX "budget_transactions_import_hash_unique" ON "budget_transactions" ("user_id","import_hash") WHERE "import_hash" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "budget_transactions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "budget_transactions" AS PERMISSIVE FOR SELECT TO public USING ("budget_transactions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "budget_transactions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("budget_transactions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "budget_transactions" AS PERMISSIVE FOR UPDATE TO public USING ("budget_transactions"."user_id" = (select captain.uid())) WITH CHECK ("budget_transactions"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "budget_transactions" AS PERMISSIVE FOR DELETE TO public USING ("budget_transactions"."user_id" = (select captain.uid()));