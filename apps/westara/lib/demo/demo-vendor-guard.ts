import "server-only";

import { eq, sql } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

/**
 * True when a connector owner is a demo tenant. Callers return before any
 * vendor HTTP. A lookup failure fails closed so a demo book cannot reach a vendor.
 */
export async function demoOwnerSkipsVendor(userId: string): Promise<boolean> {
  try {
    const [row] = await withServiceDb((db) =>
      db
        .select({
          email: users.email,
          householdIsDemo: sql<boolean>`exists (
            select 1 from households demo_owned
            where demo_owned.owner_id = ${users.id}
              and demo_owned.is_demo = true
          ) or exists (
            select 1 from household_members demo_member
            join households demo_member_household
              on demo_member_household.id = demo_member.household_id
            where demo_member.user_id = ${users.id}
              and demo_member_household.is_demo = true
          )`,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    );
    if (!row) return true;
    return isDemoTenantEmail(row.email) || Boolean(row.householdIsDemo);
  } catch {
    return true;
  }
}
