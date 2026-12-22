-- Named Sparziele. Progress is linked Sparkonto balances. No money movement.
CREATE TABLE IF NOT EXISTS "savings_goals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "household_id" uuid,
  "name" text NOT NULL,
  "target_amount" numeric(18, 2) NOT NULL,
  "currency" char(3) NOT NULL,
  "target_date" date,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "savings_goals_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "savings_goals_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "savings_goals_target_positive" CHECK ("target_amount" > 0),
  CONSTRAINT "savings_goals_name_len" CHECK (char_length(btrim("name")) BETWEEN 1 AND 80),
  CONSTRAINT "savings_goals_currency_len" CHECK (char_length("currency") = 3)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "savings_goals_household_idx"
  ON "savings_goals" ("household_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "savings_goals_user_idx"
  ON "savings_goals" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "savings_goal_accounts" (
  "goal_id" uuid NOT NULL,
  "account_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "household_id" uuid,
  CONSTRAINT "savings_goal_accounts_goal_id_account_id_pk"
    PRIMARY KEY ("goal_id", "account_id"),
  CONSTRAINT "savings_goal_accounts_goal_id_savings_goals_id_fk"
    FOREIGN KEY ("goal_id") REFERENCES "public"."savings_goals"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "savings_goal_accounts_account_id_accounts_id_fk"
    FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "savings_goal_accounts_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "savings_goal_accounts_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "savings_goal_accounts_account_idx"
  ON "savings_goal_accounts" ("account_id");
--> statement-breakpoint
ALTER TABLE "savings_goals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "savings_goals" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "savings_goal_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "savings_goal_accounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "savings_goals"
  AS PERMISSIVE FOR SELECT TO public
  USING (
    "savings_goals"."user_id" = (select captain.uid())
    OR "savings_goals"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members WHERE user_id = (select captain.uid())
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "savings_goals"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (
    "savings_goals"."user_id" = (select captain.uid())
    OR "savings_goals"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "savings_goals"
  AS PERMISSIVE FOR UPDATE TO public
  USING (
    "savings_goals"."user_id" = (select captain.uid())
    OR "savings_goals"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  )
  WITH CHECK (
    "savings_goals"."user_id" = (select captain.uid())
    OR "savings_goals"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "savings_goals"
  AS PERMISSIVE FOR DELETE TO public
  USING (
    "savings_goals"."user_id" = (select captain.uid())
    OR "savings_goals"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "savings_goal_accounts"
  AS PERMISSIVE FOR SELECT TO public
  USING (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    OR "savings_goal_accounts"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members WHERE user_id = (select captain.uid())
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "savings_goal_accounts"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    OR "savings_goal_accounts"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "savings_goal_accounts"
  AS PERMISSIVE FOR UPDATE TO public
  USING (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    OR "savings_goal_accounts"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  )
  WITH CHECK (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    OR "savings_goal_accounts"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "savings_goal_accounts"
  AS PERMISSIVE FOR DELETE TO public
  USING (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    OR "savings_goal_accounts"."household_id" IN (
      SELECT id FROM households WHERE owner_id = (select captain.uid())
      UNION
      SELECT household_id FROM household_members
      WHERE user_id = (select captain.uid()) AND role <> 'viewer'
    )
  );
