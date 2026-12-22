"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { BridgeCashSplitSheet } from "@/components/captain/bridge/bridge-cash-split-sheet";
import { CashAutoCategorySection } from "@/components/captain/cash/legacy/cash-auto-category-section";
import {
  CashExpenseSheet,
  type CashExpenseSheetMode,
} from "@/components/captain/cash/legacy/cash-expense-sheet";
import { CashHistory } from "@/components/captain/cash/legacy/cash-history";
import {
  CashWalletFace,
  formatCashSigned,
} from "@/components/captain/cash/legacy/cash-wallet-face";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Button } from "@/components/ui/button";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  cashActiveWalletId,
  cashHouseholdTotal,
  cashMemberTotals,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  autoBookCashClient,
  type CashOverviewClient,
  getCashAutoCategoryClient,
  getCashOverviewClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import type { CashOpenWithdrawal } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { BUDGET_CASH_SPENT_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { fetchBudgetTransactions } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { formatDateDayMonth } from "@/lib/captain/core/formatters";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type CashPageClientProps = {
  person: string | null;
  /** Member picked via ?person=<userId>; null for me / all. */
  memberUserId: string | null;
  /** Signed-in user: Ich / Alle act on this user's own wallet only. */
  actorUserId: string;
};

/** Auto-booked ATM legs (cash_spent split legs), newest first, 90 days. */
export function cashAutoBookedLegs(
  rows: readonly BudgetTransactionRow[],
  today = new Date().toISOString().slice(0, 10),
): BudgetTransactionRow[] {
  const since = new Date(`${today}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - 90);
  const cut = since.toISOString().slice(0, 10);
  return rows
    .filter((row) => row.splitRole === "leg" && row.splitParentId)
    .filter((row) => row.date.slice(0, 10) >= cut)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** /cash: the Portemonnaie, open withdrawals and the cash history. */
export function CashPageClient({
  person,
  memberUserId,
  actorUserId,
}: CashPageClientProps) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const [overview, setOverview] = useState<CashOverviewClient | null>(null);
  const [history, setHistory] = useState<BudgetTransactionRow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [sheet, setSheet] = useState<CashExpenseSheetMode | null>(null);
  const [autoCategory, setAutoCategory] = useState(false);
  const [autoRows, setAutoRows] = useState<BudgetTransactionRow[]>([]);
  const [splitTarget, setSplitTarget] = useState<CashOpenWithdrawal[] | null>(
    null,
  );

  const fetchAll = useCallback(async () => {
    const auto = await getCashAutoCategoryClient().catch(() => false);
    let next = await getCashOverviewClient(person);
    // ON: newly arrived withdrawals are booked as Bargeld ausgegeben first.
    if (auto && next.open.length > 0) {
      const { booked } = await autoBookCashClient().catch(() => ({
        booked: 0,
      }));
      if (booked > 0) next = await getCashOverviewClient(person);
    }
    const walletId = cashActiveWalletId(
      next.wallets,
      memberUserId,
      actorUserId,
    );
    const [rows, spent] = await Promise.all([
      walletId
        ? fetchBudgetTransactions({
            accountId: walletId,
            person,
            unbounded: true,
          })
        : Promise.resolve([]),
      auto
        ? fetchBudgetTransactions({
            category: BUDGET_CASH_SPENT_CATEGORY,
            person,
          })
        : Promise.resolve([]),
    ]);
    return { next, rows, auto, spent: cashAutoBookedLegs(spent) };
  }, [person, memberUserId, actorUserId]);

  const reload = useCallback(async () => {
    try {
      const { next, rows, auto, spent } = await fetchAll();
      setOverview(next);
      setHistory(rows);
      setAutoCategory(auto);
      setAutoRows(spent);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [fetchAll]);

  useEffect(() => {
    let alive = true;
    fetchAll()
      .then(({ next, rows, auto, spent }) => {
        if (!alive) return;
        setOverview(next);
        setHistory(rows);
        setAutoCategory(auto);
        setAutoRows(spent);
        setLoadError(false);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchAll]);

  const members = overview ? cashMemberTotals(overview.wallets) : [];
  const walletId = overview
    ? cashActiveWalletId(overview.wallets, memberUserId, actorUserId)
    : null;
  const wallet = overview?.wallets.find((row) => row.id === walletId) ?? null;
  const balance = memberUserId
    ? (wallet?.balance ?? 0)
    : cashHouseholdTotal(members);
  const open = overview?.open ?? [];

  return (
    <div className="flex flex-col gap-6" data-cash-page>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={withHouseholdPersonQuery("/bridge", person)}
          className="min-h-11 text-sm text-muted-foreground"
        >
          {"\u2039 "}
          {t("page.back")}
        </Link>
        <HouseholdPersonFilterChip />
      </div>

      {loadError ? (
        <p className="text-sm text-muted-foreground">{t("toast.error")}</p>
      ) : !overview ? (
        <div className="h-40 rounded-2xl bg-muted" aria-busy />
      ) : !wallet && (memberUserId != null || members.length === 0) ? (
        <p className="text-sm text-muted-foreground">{t("card.emptyHint")}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <CashWalletFace balance={balance} />
            {members.length > 1 && !memberUserId ? (
              <ul className="flex flex-col gap-1" data-cash-members>
                {members.map((member) => (
                  <li
                    key={member.userId}
                    className="flex justify-between text-sm"
                  >
                    <Link
                      href={withHouseholdPersonQuery(`/cash`, member.userId)}
                      className="min-h-11 text-muted-foreground underline"
                    >
                      {member.label ?? t("page.member")}
                    </Link>
                    <span className="font-mono tabular-nums">
                      {formatCashSigned(member.total, money)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {balance < 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("page.negativeHint")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => setSheet({ kind: "create", flow: "income" })}
                >
                  {t("page.addCash")}
                </button>
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {open.length > 0 ? (
                <Button
                  className="min-h-11"
                  onClick={() => {
                    setSplitTarget(null);
                    setSplitOpen(true);
                  }}
                >
                  {t("card.split")}
                </Button>
              ) : null}
              <Button
                variant={open.length > 0 ? "outline" : "default"}
                className="min-h-11"
                onClick={() => setSheet({ kind: "create", flow: "expense" })}
              >
                {t("page.expense")}
              </Button>
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={() => setSheet({ kind: "create", flow: "income" })}
              >
                {t("page.addCash")}
              </Button>
            </div>
            {autoCategory && autoRows.length > 0 ? (
              <section className="flex flex-col gap-2" data-cash-auto>
                <h2 className="bridge-section-label">{t("page.autoTitle")}</h2>
                <ul className="flex flex-col divide-y divide-border/60">
                  {autoRows.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-3 py-2 text-sm"
                    >
                      <span>
                        {t("page.autoBooked", {
                          amount: money(Math.abs(row.amount)),
                          date: formatDateDayMonth(row.date, formatLocale),
                        })}
                      </span>
                      <button
                        type="button"
                        className="min-h-11 underline"
                        onClick={() => {
                          if (!wallet) return;
                          setSplitTarget([
                            {
                              budgetTransactionId: row.splitParentId ?? row.id,
                              date: row.date.slice(0, 10),
                              payee: row.payee,
                              amount: Math.abs(row.amount),
                              bankAccountId: row.accountId ?? "",
                              walletAccountId: wallet.id,
                            },
                          ]);
                          setSplitOpen(true);
                        }}
                      >
                        {t("card.split")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {open.length > 0 ? (
              <section className="flex flex-col gap-2" data-cash-open>
                <h2 className="bridge-section-label">{t("page.openTitle")}</h2>
                <ul className="flex flex-col divide-y divide-border/60">
                  {open.map((row) => (
                    <li
                      key={row.budgetTransactionId}
                      className="flex items-center justify-between gap-3 py-2 text-sm"
                    >
                      <span>
                        {t("card.openFrom", {
                          amount: money(row.amount),
                          date: formatDateDayMonth(row.date, formatLocale),
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("card.nothingOpen")}
              </p>
            )}
          </div>
          <section className="flex flex-col gap-2">
            <CashAutoCategorySection
              enabled={autoCategory}
              onChanged={async (next) => {
                setAutoCategory(next);
                await reload();
              }}
            />
            <h2 className="bridge-section-label">
              {!memberUserId && wallet
                ? t("page.yourBookings")
                : t("page.history")}
            </h2>
            <CashHistory
              rows={history}
              onEdit={(row) => setSheet({ kind: "edit", row })}
              onRecategorise={(row) => setSheet({ kind: "category", row })}
            />
          </section>
        </div>
      )}

      {overview && (splitTarget ?? open).length > 0 ? (
        <BridgeCashSplitSheet
          key={(splitTarget ?? open)[0]?.budgetTransactionId}
          open={splitOpen}
          onOpenChange={setSplitOpen}
          withdrawals={splitTarget ?? open}
          suggestions={overview.suggestions}
          person={person}
          onSaved={reload}
        />
      ) : null}
      {sheet && wallet ? (
        <CashExpenseSheet
          key={sheet.kind === "create" ? sheet.flow : sheet.row.id}
          mode={sheet}
          walletAccountId={wallet.id}
          person={person}
          onOpenChange={(next) => {
            if (!next) setSheet(null);
          }}
          onSaved={reload}
        />
      ) : null}
    </div>
  );
}
