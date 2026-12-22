"use client";

import { useTranslations } from "next-intl";

import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCashCardFullDate } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import type {
  CashHistoryEntry,
  CashHistoryLedger,
} from "@/lib/captain/budget/budget-cash-history-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** Newest first, grouped by ISO day. */
export function groupCashHistory(
  entries: readonly CashHistoryEntry[],
): { date: string; entries: CashHistoryEntry[] }[] {
  const groups = new Map<string, CashHistoryEntry[]>();
  for (const entry of entries) {
    const day = entry.row.date.slice(0, 10);
    groups.set(day, [...(groups.get(day) ?? []), entry]);
  }
  return [...groups.entries()].map(([date, list]) => ({
    date,
    entries: list,
  }));
}

function isoDay(offset: number): string {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

type CashHistoryProps = {
  ledger: CashHistoryLedger;
  /** Flag on: Anfangsbestand, running Stand and the Offen tag (S2). */
  comingEnabled: boolean;
  onEdit: (row: BudgetTransactionRow) => void;
  onRecategorise: (row: BudgetTransactionRow) => void;
};

export function CashHistory({
  ledger,
  comingEnabled,
  onEdit,
  onRecategorise,
}: CashHistoryProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const groups = groupCashHistory(ledger.entries);
  if (groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{t("page.historyEmpty")}</p>
    );
  }
  const today = isoDay(0);
  const yesterday = isoDay(-1);
  const dayLabel = (iso: string) =>
    iso === today
      ? t("page.today")
      : iso === yesterday
        ? t("page.yesterday")
        : formatCashCardFullDate(iso, formatLocale);
  const typeLabel = (entry: CashHistoryEntry) =>
    entry.kind === "expense"
      ? budgetCopy.categoryLabel(entry.row.category)
      : t(`history.type.${entry.kind}`);
  return (
    <div className="flex flex-col gap-4" data-cash-history>
      {groups.map((group) => (
        <section key={group.date} className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">
            {dayLabel(group.date)}
          </h3>
          <ul className="flex flex-col divide-y divide-border/60">
            {group.entries.map((entry) => {
              const { row } = entry;
              return (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 py-2"
                  data-cash-history-kind={entry.kind}
                >
                  <button
                    type="button"
                    className="flex min-h-11 min-w-0 flex-col items-start text-left"
                    onClick={() => onEdit(row)}
                  >
                    <span className="flex max-w-full items-center gap-2 truncate text-sm">
                      {row.payee || typeLabel(entry)}
                      {comingEnabled && entry.open ? (
                        <span
                          className="rounded-full bg-muted px-2 text-xs text-muted-foreground"
                          data-cash-open-tag
                        >
                          {t("history.openTag")}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {typeLabel(entry)}
                    </span>
                  </button>
                  <span className="flex items-center gap-2">
                    {entry.kind !== "expense" ? null : (
                      <button
                        type="button"
                        className="min-h-11 text-xs text-muted-foreground underline"
                        onClick={() => onRecategorise(row)}
                      >
                        {t("page.changeCategory")}
                      </button>
                    )}
                    <span className="flex flex-col items-end">
                      <span
                        className={
                          entry.signed > 0
                            ? "text-sm text-[var(--captain-gold)]"
                            : "text-sm"
                        }
                      >
                        <FormattedAmount
                          text={`${entry.signed > 0 ? "+" : ""}${formatCashSigned(entry.signed, money)}`}
                        />
                      </span>
                      {comingEnabled ? (
                        <span
                          className="captain-type-meta text-muted-foreground"
                          data-cash-running
                        >
                          <FormattedNumericText
                            text={t("history.running", {
                              amount: formatCashSigned(entry.running, money),
                            })}
                            zero="figure"
                          />
                        </span>
                      ) : null}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {comingEnabled ? (
        <div
          className="flex items-center justify-between border-t border-border/60 py-2 text-sm"
          data-cash-opening
        >
          <span>{t("history.opening")}</span>
          <FormattedAmount
            text={formatCashSigned(ledger.opening, money)}
            zero="figure"
          />
        </div>
      ) : null}
    </div>
  );
}
