import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { buildCompedBillingFlags } from "@/lib/billing/subscriptions-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { resolveDataScopeHousehold } from "@/lib/entitlements/enforce";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";
import { mapHouseholdMemberError } from "@/lib/household/member-actions";
import { applyUsageLimits, getHouseholdUsage } from "@/lib/household/usage";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

async function loadCompedBillingFlags(householdId: string) {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        billingMode: householdBilling.billingMode,
        compedUntil: householdBilling.compedUntil,
        compedNote: householdBilling.compedNote,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );

  return buildCompedBillingFlags({
    billingMode: row?.billingMode,
    compedUntil: row?.compedUntil ?? null,
    compedNote: row?.compedNote ?? null,
    formatLocale: formatLocaleForUiLocale(await resolveRequestLocale()),
  });
}

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  // Same household as the limit checks (invited Family → Family pool).
  const household = await resolveDataScopeHousehold(userId);
  if (!household) {
    return NextResponse.json({ error: "No household found." }, { status: 404 });
  }

  try {
    const [usage, entitlements, compedFlags] = await Promise.all([
      getHouseholdUsage(userId, household.id),
      getEntitlementsForHousehold(household.id, userId),
      loadCompedBillingFlags(household.id),
    ]);

    return NextResponse.json({
      ok: true,
      usage: {
        ...usage,
        metrics: applyUsageLimits(usage.metrics, entitlements.quotas),
        planId: entitlements.planId,
        planLabel: getPlanDefinition(entitlements.planId).label,
        isComped: compedFlags.isComped,
        compedUntil: compedFlags.compedUntil,
        compedUntilLabel: compedFlags.compedUntilLabel,
        compedNote: compedFlags.compedNote,
      },
    });
  } catch (error) {
    const mapped = mapHouseholdMemberError(error);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status },
    );
  }
}
