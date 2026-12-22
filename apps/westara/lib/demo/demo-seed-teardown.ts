import "server-only";

import { and, eq, type SQL, sql } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import {
  billingBtcpayInvoices,
  billingDonationEvents,
} from "@/lib/db/billing-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { DEMO_TENANT_EMAIL_PATTERN } from "@/lib/ops/fixture-tenant-shared";

import { demoTable } from "./demo-seed-guard-shared";

/**
 * Households the demo reset may delete: the owner is a demo email, every
 * member is a demo email, which covers is_demo rows and legacy unflagged
 * demo books. A non-demo member makes the predicate false.
 */
export function demoHouseholdTeardownScope(): SQL {
  return sql`(
    lower((select owner_user.email from users owner_user where owner_user.id = ${households.ownerId})) ~* ${DEMO_TENANT_EMAIL_PATTERN}
    and not exists (
      select 1 from household_members demo_member
      join users demo_member_user on demo_member_user.id = demo_member.user_id
      where demo_member.household_id = ${households.id}
        and (
          demo_member_user.email is null
          or lower(demo_member_user.email) !~* ${DEMO_TENANT_EMAIL_PATTERN}
        )
    )
  )`;
}

/** Delete one demo owner's households and the billing rows that restrict that delete. */
export async function deleteDemoOwnedHouseholds(
  tx: CaptainDb,
  ownerId: string,
): Promise<void> {
  const owned = await tx
    .select({ id: households.id })
    .from(households)
    .where(and(eq(households.ownerId, ownerId), demoHouseholdTeardownScope()));

  for (const household of owned) {
    await tx
      .delete(demoTable(billingDonationEvents))
      .where(eq(billingDonationEvents.householdId, household.id));
    await tx
      .delete(demoTable(billingBtcpayInvoices))
      .where(eq(billingBtcpayInvoices.householdId, household.id));
    await tx
      .delete(demoTable(householdBilling))
      .where(eq(householdBilling.householdId, household.id));
    await tx
      .delete(demoTable(households))
      .where(
        and(eq(households.id, household.id), demoHouseholdTeardownScope()),
      );
  }
}
