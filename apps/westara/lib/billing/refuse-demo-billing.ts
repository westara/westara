import "server-only";

import { eq, sql } from "drizzle-orm";

import { SubscriptionError } from "@/lib/billing/subscription-errors";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

/** Demo households cannot open checkout, the portal, or a donation. */
export async function refuseDemoSubscription(userId: string): Promise<void> {
  const [row] = await withServiceDb(async (db) =>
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
  if (isDemoTenantEmail(row?.email) || row?.householdIsDemo === true) {
    throw new SubscriptionError("DEMO_BILLING_BLOCKED");
  }
}
