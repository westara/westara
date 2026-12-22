import "server-only";

import { eq, sql } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

export type DemoMailActor = {
  userId?: string;
  email?: string;
  householdId?: string;
};

/** True when the sending actor is a demo email or belongs to an is_demo household. */
export async function demoActorIsBlocked(
  actor: DemoMailActor,
): Promise<boolean> {
  if (isDemoTenantEmail(actor.email)) return true;
  if (!actor.userId && !actor.householdId) return false;
  try {
    return await withServiceDb(async (db) => {
      if (actor.householdId) {
        const [household] = await db
          .select({
            isDemo: households.isDemo,
            email: users.email,
          })
          .from(households)
          .innerJoin(users, eq(users.id, households.ownerId))
          .where(eq(households.id, actor.householdId))
          .limit(1);
        if (household?.isDemo || isDemoTenantEmail(household?.email))
          return true;
      }
      if (actor.userId) {
        const [user] = await db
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
          .where(eq(users.id, actor.userId))
          .limit(1);
        if (isDemoTenantEmail(user?.email) || user?.householdIsDemo) {
          return true;
        }
      }
      return false;
    });
  } catch {
    return true;
  }
}
