-- Roll back 0195. Restores the 0194 write policies (OR). Leaves the captain_app grant.

DROP POLICY IF EXISTS "crud-public-policy-insert" ON "savings_goals";
DROP POLICY IF EXISTS "crud-public-policy-update" ON "savings_goals";
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "savings_goals";
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "savings_goal_accounts";
DROP POLICY IF EXISTS "crud-public-policy-update" ON "savings_goal_accounts";
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "savings_goal_accounts";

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
