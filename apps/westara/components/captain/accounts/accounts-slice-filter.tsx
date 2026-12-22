"use client";

import { useTranslations } from "next-intl";

import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { BridgeAccountSummaryId } from "@/lib/captain/bridge/bridge-account-card-shared";
import { bridgeAccountSummaryLabel } from "@/lib/captain/bridge/bridge-page-labels-shared";

/**
 * Quiet name of the Übersicht type line, with the same clear as the ring.
 * The words match the row the captain just tapped.
 */
export function AccountsSliceFilter({
  slice,
  count,
  onClear,
}: {
  slice: BridgeAccountSummaryId;
  count: number;
  onClear: () => void;
}) {
  const copy = useAccountsCopy();
  const tBridge = useTranslations("bridge");
  const tBankAis = useTranslations("bankAis");
  const tAccounts = useTranslations("accounts");
  const tCash = useTranslations("cash");
  const label = bridgeAccountSummaryLabel(
    slice,
    count > 0 ? count : 2,
    tBankAis as never,
    tAccounts as never,
    tBridge as never,
    tCash as never,
  );

  return (
    <div className="accounts-slice-filter">
      <p className="accounts-slice-filter__name">{label}</p>
      <button
        type="button"
        className="accounts-slice-filter__clear captain-focus-ring"
        aria-label={copy.netWorthBand.clear}
        onClick={onClear}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
