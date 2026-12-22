"use client";

import { AccountTreasuryBreakdown } from "@/components/captain/account-treasury-breakdown";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { accountHubShowsTreasuryComposition } from "@/lib/captain/accounts/account-hub-actions-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { normalizeIsoCurrencyCode } from "@/lib/captain/bridge/treasury-shared";

export function AccountHubTreasurySection({
  account,
  portfolioBase,
}: {
  account: AccountSettingsRow;
  portfolioBase: string;
}) {
  const copy = useAccountsCopy();
  if (
    !accountHubShowsTreasuryComposition({
      cashValue: account.cashValue,
      btcValue: account.btcValue,
      xbtValue: account.xbtValue ?? 0,
      equitiesValue: account.equitiesValue,
    })
  ) {
    return null;
  }

  const cashCode = normalizeIsoCurrencyCode(account.nativeCurrency);
  const rows = copy.buildAccountTreasuryRows({
    ...account,
    cashCurrencies: account.cashValue > 0 && cashCode ? [cashCode] : [],
  });
  if (rows.every((row) => row.value <= 0)) return null;

  return (
    <section
      className="accounts-hub-section space-y-3"
      aria-label={copy.detail.treasuryComposition}
    >
      <p className="bridge-section-label">{copy.detail.treasuryComposition}</p>
      <AccountTreasuryBreakdown rows={rows} currency={portfolioBase} />
    </section>
  );
}
