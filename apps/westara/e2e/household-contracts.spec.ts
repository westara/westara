import {
  getHouseholdBillingState,
  restoreE2eHouseholdBillingPlan,
} from "./helpers/billing-trial";
import { householdIdFromOverview } from "./helpers/household-invite";
import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

/**
 * Not @critical — keeps the PR net ≤15.
 *
 * Contracts follows the tarif only for Household and All: no per-person
 * opt-out, and `user_settings.contracts_enabled` is not read. The shared
 * captain is on the saas_pro signup trial, which includes household_contracts.
 */
test.describe.configure({ mode: "serial" });

test("trial user sees /budget/contracts (tarif includes Contracts)", async ({
  page,
}) => {
  await gotoCaptain(page, "/budget/contracts");
  await expect(page).toHaveURL(/\/budget\/contracts(?:\?|$)/);
});

test("free plan hides Contracts (tarif without household_contracts)", async ({
  page,
  request,
}) => {
  const householdRes = await request.get("/api/settings/household");
  expect(householdRes.ok()).toBeTruthy();
  const ids = householdIdFromOverview(
    (await householdRes.json()) as {
      overview?: { id: string; ownerId: string };
    },
  );
  if (!ids) throw new Error("Expected household overview for contracts gate");
  const priorBilling = await getHouseholdBillingState(ids.householdId);
  if (!priorBilling) throw new Error("Expected household billing row");

  // Shared captain: keep the free window short and always restore the plan.
  await restoreE2eHouseholdBillingPlan(ids.householdId, {
    planId: "saas_free",
    billingMode: "none",
    subscriptionStatus: null,
  });
  try {
    // Free plan redirects here. The redirect can land before or after
    // domcontentloaded, so do not require the URL to stay on this path.
    await gotoCaptain(page, "/budget/contracts", { allowRedirect: true });
    await expect(page).toHaveURL(/\/budget(?:\?|$)/);
    expect(new URL(page.url()).pathname).toBe("/budget");
  } finally {
    await restoreE2eHouseholdBillingPlan(ids.householdId, priorBilling);
  }
});
