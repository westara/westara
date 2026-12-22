import { type SQL, sql } from "drizzle-orm";

import { DEMO_TENANT_EMAIL_PATTERN } from "@/lib/ops/fixture-tenant-shared";

/**
 * SQL true when this user is not a demo tenant.
 * Demo means a demo- email or membership in / ownership of an is_demo household.
 */
export function notDemoUserSql(userId: SQL): SQL {
  return sql`not exists (
    select 1 from users demo_user
    where demo_user.id = ${userId}
      and lower(demo_user.email) ~* ${DEMO_TENANT_EMAIL_PATTERN}
  ) and not exists (
    select 1 from households demo_owned
    where demo_owned.owner_id = ${userId}
      and demo_owned.is_demo = true
  ) and not exists (
    select 1 from household_members demo_member
    join households demo_member_household
      on demo_member_household.id = demo_member.household_id
    where demo_member.user_id = ${userId}
      and demo_member_household.is_demo = true
  )`;
}

/**
 * SQL true when this household is not a demo tenant.
 * Demo means is_demo or an owner email in the demo class.
 */
export function notDemoHouseholdSql(householdId: SQL): SQL {
  return sql`not exists (
    select 1 from households demo_household
    left join users demo_owner on demo_owner.id = demo_household.owner_id
    where demo_household.id = ${householdId}
      and (
        demo_household.is_demo = true
        or lower(demo_owner.email) ~* ${DEMO_TENANT_EMAIL_PATTERN}
      )
  )`;
}
