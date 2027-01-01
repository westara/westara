"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  bridgeRecentBookingAmountText,
  formatBridgeRecentActivityWhisper,
} from "@/lib/captain/bridge/bridge-recent-activity-shared";
import type { CashRecentSpend } from "@/lib/captain/budget/budget-cash-recent-shared";
import { formatBudgetInboxDayMeta } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { budgetSpendBookingHref } from "@/lib/captain/budget/budget-period-shared";

/** The last cash expenses, drawn as the rows of "Latest bookings". */
export function BridgeCashRecent({
  spends,
  person,
  amountsHidden,
}: {
  spends: readonly CashRecentSpend[];
  person: string | null;
  amountsHidden: boolean;
}) {
  const t = useTranslations("cash");
  const { categoryLabel } = useBudgetCopy();
  const { signed, formatLocale } = useFormatBaseMoney();
  return (
    <ul
      className="bridge-recent-activity-list bridge-cash-recent"
      aria-label={t("card.recentAria")}
      data-bridge-cash-recent=""
    >
      {spends.map((row) => {
        const amount = bridgeRecentBookingAmountText(signed(-row.amount));
        return (
          <li key={row.id}>
            <Link
              href={budgetSpendBookingHref(row.date, { tx: row.id, person })}
              className="bridge-recent-activity-row captain-focus-ring"
            >
              <span className="bridge-recent-activity-icon">
                <BudgetCategoryTile category={row.category} />
              </span>
              <span className="bridge-recent-activity-title">
                {categoryLabel(row.category)}
              </span>
              <span className="bridge-recent-activity-amount tabular-nums">
                {amountsHidden ? <BridgePrivacyDots text={amount} /> : amount}
              </span>
              <span className="bridge-recent-activity-meta captain-type-meta">
                {formatBridgeRecentActivityWhisper(
                  row.note,
                  formatBudgetInboxDayMeta(row.date, formatLocale),
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
