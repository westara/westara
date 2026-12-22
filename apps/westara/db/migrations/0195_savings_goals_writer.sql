-- Sparziele writes belong to the creator, inside a household they may write.
-- 0194 used OR, so any non-viewer member could change another member's goal,
-- and a captain_app session could attach its own user id to another household.
-- Select stays household-wide. This migration also grants captain_app.

DROP POLICY IF EXISTS "crud-public-policy-insert" ON "savings_goals";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "savings_goals";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "savings_goals";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "savings_goal_accounts";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "savings_goal_accounts";
--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "savings_goal_accounts";
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "savings_goals"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (
    "savings_goals"."user_id" = (select captain.uid())
    AND (
      "savings_goals"."household_id" IS NULL
      OR "savings_goals"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "savings_goals"
  AS PERMISSIVE FOR UPDATE TO public
  USING (
    "savings_goals"."user_id" = (select captain.uid())
    AND (
      "savings_goals"."household_id" IS NULL
      OR "savings_goals"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  )
  WITH CHECK (
    "savings_goals"."user_id" = (select captain.uid())
    AND (
      "savings_goals"."household_id" IS NULL
      OR "savings_goals"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "savings_goals"
  AS PERMISSIVE FOR DELETE TO public
  USING (
    "savings_goals"."user_id" = (select captain.uid())
    AND (
      "savings_goals"."household_id" IS NULL
      OR "savings_goals"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "savings_goal_accounts"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    AND (
      "savings_goal_accounts"."household_id" IS NULL
      OR "savings_goal_accounts"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "savings_goal_accounts"
  AS PERMISSIVE FOR UPDATE TO public
  USING (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    AND (
      "savings_goal_accounts"."household_id" IS NULL
      OR "savings_goal_accounts"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  )
  WITH CHECK (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    AND (
      "savings_goal_accounts"."household_id" IS NULL
      OR "savings_goal_accounts"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "savings_goal_accounts"
  AS PERMISSIVE FOR DELETE TO public
  USING (
    "savings_goal_accounts"."user_id" = (select captain.uid())
    AND (
      "savings_goal_accounts"."household_id" IS NULL
      OR "savings_goal_accounts"."household_id" IN (
        SELECT id FROM households WHERE owner_id = (select captain.uid())
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = (select captain.uid()) AND role <> 'viewer'
      )
    )
  );
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "savings_goals" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "savings_goal_accounts" TO captain_app;
  END IF;
END $$;
