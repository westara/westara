"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useStatementGapCopy } from "@/hooks/use-statement-gap-copy";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { applyBankImportFleetCashSnapshot } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  type AccountStatementRow,
  buildAccountStatementGapLine,
  isEurStatementCurrency,
  selectStatementGapsForPeriod,
} from "@/lib/captain/budget/budget-statement-shared";
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

/**
 * Where Westara and the bank disagree in the viewed period: one line per
 * account. When only the balance is off, the bank's figure is one tap away.
 */
export function BudgetStatementGaps({
  statements,
  accounts,
  year,
  month,
}: {
  statements: readonly AccountStatementRow[];
  accounts: readonly { id: string; name?: string | null }[];
  year: number;
  month: number | null;
}) {
  const t = useTranslations("accounts.statementGap");
  const tBalance = useTranslations("accounts.balance");
  const tImport = useTranslations("import");
  const copy = useStatementGapCopy();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const busyRef = useRef(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const gaps = useMemo(
    () => selectStatementGapsForPeriod(statements, year, month),
    [statements, year, month],
  );
  if (gaps.length === 0) return null;

  async function takeBankBalance(row: AccountStatementRow) {
    if (busyRef.current) return;
    if (!row.accountId || row.closingBalance == null || !row.periodEnd) return;
    // The closing is written as EUR: never take another currency's figure.
    if (!isEurStatementCurrency(row.currency)) return;
    busyRef.current = true;
    setBusyId(row.id);
    try {
      const res = await applyBankImportFleetCashSnapshot({
        accountId: row.accountId,
        balanceEur: row.closingBalance,
        asOfDate: row.periodEnd,
        fallbackError: tBalance("saveFailed"),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(tImport("cash.savedTitle"), { description: res.message });
      // The live total keeps its own copy and would hold the old amount.
      invalidateCaptainBarStats(queryClient);
      router.refresh();
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {gaps.map((row) => {
        const line = buildAccountStatementGapLine(row, formatLocale, copy);
        if (!line) return null;
        const name =
          accounts
            .find((account) => account.id === row.accountId)
            ?.name?.trim() ||
          row.fileLabel?.trim() ||
          null;
        const canTake =
          row.gapKind === "balance" &&
          row.closingBalance != null &&
          row.periodEnd != null &&
          isEurStatementCurrency(row.currency);
        return (
          <li
            key={row.id}
            className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs leading-snug"
          >
            <span className="min-w-0 text-amber-700 dark:text-amber-400">
              {name ? <span className="font-medium">{name}: </span> : null}
              {line}
            </span>
            <CaptainInfoTip
              text={copy.hint}
              ariaLabel={copy.hint}
              className="shrink-0"
            />
            {canTake ? (
              <button
                type="button"
                className={cn(CAPTAIN_QUIET_LINK, "sm:min-h-8")}
                aria-label={name ? t("useBankFor", { name }) : t("useBank")}
                aria-busy={busyId === row.id}
                disabled={busyId != null}
                onClick={() => void takeBankBalance(row)}
              >
                {t("useBank")}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
