"use client";

import { useTranslations } from "next-intl";
import { formatCashSigned } from "@/components/captain/cash/legacy/cash-wallet-face";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** Signed wallet effect of a booking: income adds, expense spends. */
export function cashHistorySigned(row: BudgetTransactionRow): number {
  const value = Math.abs(row.amount);
  return row.flow === "income" ? value : -value;
}

/** Newest first, grouped by ISO day; split identities stay hidden. */
export function groupCashHistory(
  rows: readonly BudgetTransactionRow[],
): { date: string; rows: BudgetTransactionRow[] }[] {
  const groups = new Map<string, BudgetTransactionRow[]>();
  const sorted = [...rows]
    .filter((row) => row.splitRole !== "identity")
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const row of sorted) {
    const day = row.date.slice(0, 10);
    groups.set(day, [...(groups.get(day) ?? []), row]);
  }
  return [...groups.entries()].map(([date, list]) => ({ date, rows: list }));
}

type CashHistoryProps = {
  rows: readonly BudgetTransactionRow[];
  onEdit: (row: BudgetTransactionRow) => void;
  onRecategorise: (row: BudgetTransactionRow) => void;
};

export function CashHistory({
  rows,
  onEdit,
  onRecategorise,
}: CashHistoryProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const groups = groupCashHistory(rows);
  if (groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{t("page.historyEmpty")}</p>
    );
  }
  const dayLabel = (iso: string) =>
    new Intl.DateTimeFormat(formatLocale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <div className="flex flex-col gap-4" data-cash-history>
      {groups.map((group) => (
        <section key={group.date} className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">
            {dayLabel(group.date)}
          </h3>
          <ul className="flex flex-col divide-y divide-border/60">
            {group.rows.map((row) => {
              const transfer = isBudgetAccountTransferCategory(row.category);
              return (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <button
                    type="button"
                    className="flex min-h-11 min-w-0 flex-col items-start text-left"
                    onClick={() => onEdit(row)}
                  >
                    <span className="truncate text-sm">
                      {row.payee || budgetCopy.categoryLabel(row.category)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {transfer
                        ? t("page.withdrawal")
                        : budgetCopy.categoryLabel(row.category)}
                    </span>
                  </button>
                  <span className="flex items-center gap-2">
                    {transfer || row.flow === "income" ? null : (
                      <button
                        type="button"
                        className="min-h-11 text-xs text-muted-foreground underline"
                        onClick={() => onRecategorise(row)}
                      >
                        {t("page.changeCategory")}
                      </button>
                    )}
                    <span className="font-mono text-sm tabular-nums">
                      {formatCashSigned(cashHistorySigned(row), money)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
