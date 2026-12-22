"use client";

import { HandCoins, Plus } from "lucide-react";
import Link from "next/link";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Button } from "@/components/ui/button";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { FAMILY_WEALTH_ACCOUNTS_HREF } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
} from "@/lib/captain/core/ui-classes-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

/**
 * Haushalt dashboard with nothing to show yet (no household month, no
 * bookings, no wallet). Same words and first step as the household empty
 * view on Übersicht: log the first expense. Links keep `?person=`.
 */
export function BridgeHouseholdDashboardEmpty({
  person = null,
}: {
  person?: string | null;
}) {
  const copy = useFamilyWealthCopy();
  return (
    <CaptainEmptyState
      icon={HandCoins}
      title={copy.bridgeEmptyTitleHousehold}
      description={copy.bridgeEmptyDescriptionHousehold}
    >
      {/* Opens the new-booking sheet, not the list (2026-12-21). */}
      <Button
        variant="gold"
        className={CAPTAIN_EMPTY_BTN_GOLD}
        render={
          <Link
            href={withHouseholdPersonQuery("/budget/spend?create=1", person)}
          />
        }
      >
        <Plus className="size-3.5" aria-hidden />
        {copy.onboardingLogCta}
      </Button>
      {/* The description offers cash too: give it its button. */}
      <Button
        variant="outline"
        className={CAPTAIN_EMPTY_BTN_OUTLINE}
        render={
          <Link
            href={withHouseholdPersonQuery(FAMILY_WEALTH_ACCOUNTS_HREF, person)}
          />
        }
      >
        {copy.onboardingSetupCashCta}
      </Button>
    </CaptainEmptyState>
  );
}
