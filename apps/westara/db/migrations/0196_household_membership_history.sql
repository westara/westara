-- Closed household membership windows for Family AI-pool attribution.
-- Live members stay on household_members. Leave copies the window here first.
CREATE TABLE IF NOT EXISTS "household_membership_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "household_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "joined_at" timestamp with time zone NOT NULL,
  "left_at" timestamp with time zone NOT NULL,
  CONSTRAINT "household_membership_history_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "household_membership_history_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "household_membership_history_stint"
    UNIQUE ("household_id", "user_id", "joined_at"),
  CONSTRAINT "household_membership_history_left_after_join"
    CHECK ("left_at" >= "joined_at")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_membership_history_household_user_idx"
  ON "household_membership_history" ("household_id", "user_id");
--> statement-breakpoint
ALTER TABLE "household_membership_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "household_membership_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_membership_history"
  AS PERMISSIVE FOR SELECT TO public
  USING ("user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_membership_history"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_membership_history"
  AS PERMISSIVE FOR UPDATE TO public
  USING ("user_id" = (select captain.uid()))
  WITH CHECK ("user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_membership_history"
  AS PERMISSIVE FOR DELETE TO public
  USING ("user_id" = (select captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "household_membership_history" TO captain_app;
  END IF;
END $$;
