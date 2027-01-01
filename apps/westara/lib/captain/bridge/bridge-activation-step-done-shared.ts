/**
 * Einrichten step done rules. Each tick is a fact in the household, not a
 * click and not a plan amount.
 */

import type { ActivationStepId } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { isUserSetHouseholdName } from "@/lib/captain/core/household-name-shared";

/**
 * Done when the captain has created an account. A balance, a booking,
 * or an import is a later step.
 */
export function isSetupAccountsDone(
  snapshot: Pick<
    FamilyWealthOnboardingSnapshot,
    "hasAnyAccount" | "hasPortfolioAccount"
  >,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): boolean {
  if (focus === "portfolio") {
    return snapshot.hasPortfolioAccount || snapshot.hasAnyAccount;
  }
  return snapshot.hasAnyAccount;
}

export type ActivationStepDoneOptions = {
  /** Name saved from the Einrichten field before the snapshot refreshes. */
  confirmedHouseholdName?: string | null;
  focus?: CaptainFocus;
};

/**
 * Household name is done only when the stored (or just-saved) name is not an
 * auto default. A client confirm flag without that name does not count.
 */
export function isHouseholdNameStepDone(
  snapshot: Pick<
    FamilyWealthOnboardingSnapshot,
    "householdName" | "suggestedHouseholdName"
  >,
  options?: Pick<ActivationStepDoneOptions, "confirmedHouseholdName">,
): boolean {
  const suggested = snapshot.suggestedHouseholdName;
  const pending = options?.confirmedHouseholdName?.trim();
  if (
    pending &&
    isUserSetHouseholdName({
      householdName: pending,
      suggestedHouseholdName: suggested,
    })
  ) {
    return true;
  }
  return isUserSetHouseholdName({
    householdName: snapshot.householdName,
    suggestedHouseholdName: suggested,
  });
}

export function activationStepIsDone(
  id: ActivationStepId,
  snapshot: FamilyWealthOnboardingSnapshot,
  options?: ActivationStepDoneOptions,
): boolean {
  switch (id) {
    case "household-name":
      return isHouseholdNameStepDone(snapshot, options);
    case "setup-accounts":
      return isSetupAccountsDone(snapshot, options?.focus);
    case "connect-bank":
    case "fetch-activity":
      // Imported, synced or entered by hand. Not a plan, not demo/starter rows.
      return Boolean(snapshot.hasRealBooking);
    case "plan-budget":
      return Boolean(snapshot.hasBudgetPlan);
    case "open-banking":
      return Boolean(snapshot.hasOpenBankingSynced);
    case "broker-holdings":
      // A valued book is not yet a depot (2026-12-21): a Giro balance or a
      // Sachwert alone must not tick „Depot hinzugefügt“.
      // Captains whose setup was already complete keep the tick.
      return (
        snapshot.hasPortfolio &&
        ((snapshot.hasInvestmentAccount ?? snapshot.hasPortfolioAccount) ||
          snapshot.setupCoreCompleted === true)
      );
    case "invite-family":
      return snapshot.hasFamilyMember;
    case "btc-watch":
      return snapshot.hasBtcWatchConnected;
    default:
      return false;
  }
}
