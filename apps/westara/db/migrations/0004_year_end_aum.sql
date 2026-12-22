CREATE TABLE "year_end_aum" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"as_of_date" date NOT NULL,
	"total_aum" numeric(18, 2) NOT NULL,
	"btc_weight_pct" numeric(8, 4),
	"notes" text,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "year_end_aum_user_id_year_unique" UNIQUE("user_id","year")
);
--> statement-breakpoint
ALTER TABLE "year_end_aum" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "year_end_aum" ADD CONSTRAINT "year_end_aum_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "year_end_aum" AS PERMISSIVE FOR SELECT TO public USING ("year_end_aum"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "year_end_aum" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("year_end_aum"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "year_end_aum" AS PERMISSIVE FOR UPDATE TO public USING ("year_end_aum"."user_id" = (select auth.uid())) WITH CHECK ("year_end_aum"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "year_end_aum" AS PERMISSIVE FOR DELETE TO public USING ("year_end_aum"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER TABLE "year_end_aum" FORCE ROW LEVEL SECURITY;