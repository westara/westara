CREATE TABLE "budget_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"payee_contains" text NOT NULL,
	"amount_min" numeric(18, 2),
	"amount_max" numeric(18, 2),
	"category" text NOT NULL,
	"flow" text DEFAULT 'expense' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_rules_flow_check" CHECK ("flow" IN ('income', 'expense'))
);
--> statement-breakpoint
ALTER TABLE "budget_rules" ADD CONSTRAINT "budget_rules_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "budget_rules_user_priority_idx" ON "budget_rules" USING btree ("user_id","priority" DESC,"created_at" DESC);
--> statement-breakpoint
ALTER TABLE "budget_rules" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "budget_rules" AS PERMISSIVE FOR SELECT TO public USING ("budget_rules"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "budget_rules" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("budget_rules"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "budget_rules" AS PERMISSIVE FOR UPDATE TO public USING ("budget_rules"."user_id" = (select captain.uid())) WITH CHECK ("budget_rules"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "budget_rules" AS PERMISSIVE FOR DELETE TO public USING ("budget_rules"."user_id" = (select captain.uid()));