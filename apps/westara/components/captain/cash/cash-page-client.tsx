"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  CashExpenseSheet,
  type CashExpenseSheetMode,
} from "@/components/captain/cash/cash-expense-sheet";
import { CashHistory } from "@/components/captain/cash/cash-history";
import { CashHomeVisibilityRow } from "@/components/captain/cash/cash-home-visibility-row";
import {
  CashLedgerSheet,
  type CashLedgerSheetMode,
} from "@/components/captain/cash/cash-ledger-sheet";
import { CashPageSkeleton } from "@/components/captain/cash/cash-page-skeleton";
import { CashSettingsCard } from "@/components/captain/cash/cash-settings-card";
import { CashSpendSheet } from "@/components/captain/cash/cash-spend-sheet";
import {
  CashSplitSheet,
  undoCashSplit,
} from "@/components/captain/cash/cash-split-sheet";
import { CashArrivalHistory } from "@/components/captain/cash/cash-tape-list";
import {
  CashWalletFace,
  formatCashSigned,
} from "@/components/captain/cash/cash-wallet-face";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCashCardDay } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import { buildCashHistoryLedger } from "@/lib/captain/budget/budget-cash-history-shared";
import {
  cashActiveWalletId,
  cashFaceBalance,
  cashFaceOwnerName,
  cashFaceWallets,
  cashMemberTotals,
  cashTinChoices,
} from "@/lib/captain/budget/budget-cash-members-shared";
import type { CashArrivalEntry } from "@/lib/captain/budget/budget-cash-tape-shared";
import {
  autoBookCashClient,
  type CashOverviewClient,
  type CashPageData,
  type CashToggleSettingsClient,
  getCashOverviewClient,
  getCashTapeClient,
  getCashToggleSettingsClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import {
  type CashOpenWithdrawal,
  cashShouldAutoBook,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import {
  type AtmRecognitionHint,
  atmRecognitionHints,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { fetchBudgetRules } from "@/lib/captain/budget/budget-rules-client-shared";
import { fetchBudgetTransactions } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type CashPageClientProps = {
  person: string | null;
  /** Member picked via ?person=<userId>; null for me / all. */
  memberUserId: string | null;
  /** Signed-in user: Ich / Alle act on this user's own wallet only. */
  actorUserId: string;
  /** Aufteilen and deposits. Captain pages pass true. */
  comingEnabled: boolean;
  /** Referrer: "accounts" sends the back link to /accounts. */
  from: string | null;
  /** First screen read on the server; null: the page loads it itself. */
  initialData?: CashPageData | null;
};

const SETTINGS_OFF: CashToggleSettingsClient = {
  autoCategory: false,
};

/** Back target: /accounts when that is the referrer, else /bridge. */
export function cashBackHref(from: string | null, person: string | null) {
  return withHouseholdPersonQuery(
    from === "accounts" ? "/accounts" : "/bridge",
    person,
  );
}

/** /cash: the Portemonnaie, Ausgabe, settings and the Verlauf. */
export function CashPageClient({
  person,
  memberUserId,
  actorUserId,
  comingEnabled,
  from,
  initialData = null,
}: CashPageClientProps) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const entryParam = searchParams.get("entry");
  const openParam = searchParams.get("open");
  const openHandled = useRef<string | null>(null);
  const entryHandled = useRef<string | null>(null);
  const [overview, setOverview] = useState<CashOverviewClient | null>(
    initialData?.next ?? null,
  );
  const [history, setHistory] = useState<BudgetTransactionRow[]>(
    initialData?.rows ?? [],
  );
  const [tape, setTape] = useState<CashArrivalEntry[]>(initialData?.tape ?? []);
  const [loadError, setLoadError] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [spendOpen, setSpendOpen] = useState(false);
  const [sheet, setSheet] = useState<CashExpenseSheetMode | null>(null);
  const [ledgerSheet, setLedgerSheet] = useState<CashLedgerSheetMode | null>(
    null,
  );
  const [settings, setSettings] = useState<CashToggleSettingsClient>(
    initialData?.toggles ?? SETTINGS_OFF,
  );
  const [atmRules, setAtmRules] = useState<readonly AtmRecognitionHint[]>(
    initialData?.atmRules ?? [],
  );
  // Fixed for this mount (the page remounts per person): the server already
  // read the first screen, so the page does not read it again.
  const [serverLoaded] = useState(initialData != null);
  const [splitTarget, setSplitTarget] = useState<CashOpenWithdrawal | null>(
    null,
  );

  const fetchAll = useCallback(async (): Promise<CashPageData> => {
    const toggles = comingEnabled
      ? await getCashToggleSettingsClient().catch(() => SETTINGS_OFF)
      : SETTINGS_OFF;
    let next = await getCashOverviewClient(person);
    // Flag on + auto-category ON: open, unsplit withdrawals are booked first.
    if (
      cashShouldAutoBook({
        autoCategory: toggles.autoCategory,
        open: next.open,
      })
    ) {
      const { booked } = await autoBookCashClient().catch(() => ({
        booked: 0,
      }));
      if (booked > 0) next = await getCashOverviewClient(person);
    }
    const faces = cashFaceWallets(next.wallets, memberUserId, actorUserId);
    const faceIds = faces.map((row) => row.id);
    const rulesOwnerId = faces[0]?.userId ?? null;
    const [rows, tape, rules] = await Promise.all([
      faceIds.length === 0
        ? Promise.resolve([])
        : Promise.all(
            faceIds.map((accountId) =>
              fetchBudgetTransactions({
                accountId,
                person,
                unbounded: true,
              }),
            ),
          ).then((lists) => lists.flat()),
      // A tape miss must not turn the page into the load-failed state.
      comingEnabled
        ? getCashTapeClient(person).catch(() => [])
        : Promise.resolve([]),
      comingEnabled
        ? fetchBudgetRules(rulesOwnerId).catch(() => [])
        : Promise.resolve([]),
    ]);
    return { next, rows, toggles, tape, atmRules: atmRecognitionHints(rules) };
  }, [person, memberUserId, actorUserId, comingEnabled]);

  const apply = useCallback((data: CashPageData) => {
    setOverview(data.next);
    setHistory(data.rows);
    setTape(data.tape);
    setSettings(data.toggles);
    setAtmRules(data.atmRules);
    setLoadError(false);
  }, []);

  const reload = useCallback(async () => {
    try {
      apply(await fetchAll());
    } catch {
      setLoadError(true);
    }
  }, [fetchAll, apply]);

  useEffect(() => {
    if (serverLoaded) return;
    let alive = true;
    fetchAll()
      .then((data) => {
        if (alive) apply(data);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchAll, apply, serverLoaded]);

  // ?entry=<id> / ?open=<id>: open the edit / Aufteilen sheet once the data is
  // there. Adjusting state while rendering (React "derived state" pattern), not
  // in an effect. Unknown id → stay on /cash + toast (effect below, no state).
  const [entrySeen, setEntrySeen] = useState<string | null>(null);
  if (entryParam && overview && entrySeen !== entryParam) {
    setEntrySeen(entryParam);
    const row = history.find((item) => item.id === entryParam);
    if (row) setSheet({ kind: "edit", row });
  }
  const [openSeen, setOpenSeen] = useState<string | null>(null);
  if (openParam && overview && openSeen !== openParam && !comingEnabled) {
    setOpenSeen(openParam);
    const target = overview.open.find(
      (row) => row.budgetTransactionId === openParam,
    );
    if (target) {
      setSplitTarget(target);
      setSplitOpen(true);
    }
  }

  // Side effects only: unknown-id toast + drop the handled param from the URL.
  useEffect(() => {
    if (!entryParam || !overview || entryHandled.current === entryParam) {
      return;
    }
    entryHandled.current = entryParam;
    if (!history.some((item) => item.id === entryParam)) {
      toast.info(t("errors.entryNotFound"));
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete("entry");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [entryParam, overview, history, t, router, pathname, searchParams]);

  useEffect(() => {
    if (!openParam || !overview || openHandled.current === openParam) return;
    openHandled.current = openParam;
    if (
      !comingEnabled &&
      !overview.open.some((row) => row.budgetTransactionId === openParam)
    ) {
      toast.info(t("errors.entryNotFound"));
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete("open");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [openParam, overview, comingEnabled, t, router, pathname, searchParams]);

  const members = overview ? cashMemberTotals(overview.wallets) : [];
  const faceOwner = cashFaceOwnerName(members, memberUserId, actorUserId);
  const faceWallets = overview
    ? cashFaceWallets(overview.wallets, memberUserId, actorUserId)
    : [];
  const walletId = overview
    ? cashActiveWalletId(overview.wallets, memberUserId, actorUserId)
    : null;
  const wallet = overview?.wallets.find((row) => row.id === walletId) ?? null;
  const faceLabel = faceOwner
    ? t("card.ownerWallet", { name: faceOwner })
    : t("walletLabel");
  const walletName = wallet?.name.trim() ?? "";
  const sameCashName = (left: string, right: string) =>
    left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0;
  const accountCaption =
    walletName &&
    !sameCashName(walletName, faceLabel) &&
    !sameCashName(walletName, t("walletLabel"))
      ? walletName
      : undefined;
  const tinChoices = wallet
    ? cashTinChoices(
        overview?.wallets ?? [],
        overview?.promotable ?? [],
        wallet.userId,
      )
    : [];
  // Alle: the actor's wallets. A member: all of that member's wallets.
  const balance = cashFaceBalance(faceWallets);
  const open = overview?.open ?? [];
  const ledger = buildCashHistoryLedger({
    rows: history,
    balance,
    walletAccountId: wallet?.id ?? null,
    walletAccountIds: faceWallets.map((row) => row.id),
    open,
  });

  // A 0 € opening is not on the tape, so it is offered again here.
  const canAddOpening =
    comingEnabled &&
    wallet != null &&
    !tape.some((entry) => entry.origin === "opening");

  return (
    <div className="flex flex-col gap-6" data-cash-page>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={cashBackHref(from, person)}
          aria-label={t("aria.back")}
          className="inline-flex min-h-11 items-center text-sm text-muted-foreground"
        >
          {"\u2039 "}
          {t("page.back")}
        </Link>
        <HouseholdPersonFilterChip />
      </div>

      {loadError ? (
        <p className="text-sm text-muted-foreground">
          {t("errors.loadFailed")}
        </p>
      ) : !overview ? (
        comingEnabled ? (
          <CashPageSkeleton />
        ) : (
          <div className="h-40 rounded-2xl bg-muted" aria-busy />
        )
      ) : !wallet && (memberUserId != null || members.length === 0) ? (
        <div className="cash-settings">
          <p className="text-sm text-muted-foreground">{t("card.emptyText")}</p>
          {comingEnabled ? (
            <div className="cash-surface">
              <CashHomeVisibilityRow />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <CashWalletFace
              balance={balance}
              className="lg:w-4/5"
              label={faceOwner ? faceLabel : undefined}
              accountName={accountCaption}
              spendLabel={
                comingEnabled && balance > 0 ? t("actions.expense") : undefined
              }
              onSpend={
                comingEnabled && balance > 0
                  ? () => setSpendOpen(true)
                  : undefined
              }
            />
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
                    <FormattedAmount
                      text={formatCashSigned(member.total, money)}
                      zero="figure"
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {balance < 0 ? (
              <p
                className="text-sm text-muted-foreground"
                data-cash-negative-hint
              >
                {t("card.negativeHint")} {t("page.negativeHint")}
              </p>
            ) : null}
            {comingEnabled ? null : (
              <>
                <div
                  className="flex flex-col gap-2 rounded-xl bg-muted/60 p-4"
                  data-cash-status
                >
                  {open.length > 0 ? (
                    <>
                      <h2 className="bridge-section-label">
                        {t("page.openTitle")}
                      </h2>
                      <ul
                        className="flex flex-col divide-y divide-border/60"
                        data-cash-open
                      >
                        {open.map((row) => (
                          <li
                            key={row.budgetTransactionId}
                            className="flex items-center justify-between gap-3 py-2 text-sm"
                          >
                            <span>
                              {t("page.openRow", {
                                date: formatCashCardDay(row.date, formatLocale),
                              })}
                            </span>
                            <span className="flex items-center gap-3">
                              <FormattedAmount
                                text={money(row.amount)}
                                zero="figure"
                              />
                              <button
                                type="button"
                                className="min-h-11 text-sm underline"
                                onClick={() => {
                                  setSplitTarget(row);
                                  setSplitOpen(true);
                                }}
                              >
                                {t("actions.split")}
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("card.nothingOpen")}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="min-h-11"
                    onClick={() =>
                      setSheet({ kind: "create", flow: "expense" })
                    }
                  >
                    {t("actions.expense")}
                  </Button>
                </div>
              </>
            )}
            {comingEnabled ? (
              <CashSettingsCard
                settings={settings}
                tin={wallet ? { id: wallet.id, name: wallet.name } : null}
                choices={tinChoices}
                atmRules={atmRules}
                rulePersonId={memberUserId}
                person={wallet?.userId ?? person}
                onChanged={async (next) => {
                  setSettings(next);
                  await reload();
                }}
                onSwitched={reload}
              />
            ) : null}
          </div>
          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <h2 className="cash-page-kicker">{t("page.historyTitle")}</h2>
              {canAddOpening ? (
                <button
                  type="button"
                  className="bridge-cash-line__link captain-touch captain-focus-ring"
                  onClick={() => setLedgerSheet({ kind: "add" })}
                  data-cash-add-opening
                >
                  {t("opening.add")}
                </button>
              ) : null}
            </div>
            {comingEnabled ? (
              <CashArrivalHistory
                entries={tape}
                onEdit={(budgetId) => {
                  const row = history.find((item) => item.id === budgetId);
                  if (row) setSheet({ kind: "edit", row });
                }}
                onEditLedger={(entry) => {
                  if (entry.ledgerEdit) {
                    setLedgerSheet({
                      kind: "edit",
                      entry,
                      edit: entry.ledgerEdit,
                    });
                  }
                }}
                onUndo={(identityId) => {
                  void undoCashSplit({
                    budgetTransactionId: identityId,
                    person,
                    failedMessage: t("errors.undoFailed"),
                    onSaved: reload,
                  });
                }}
              />
            ) : (
              <>
                {(overview.splits ?? []).length > 0 ? (
                  <ul
                    className="flex flex-col divide-y divide-border/60"
                    data-cash-splits
                  >
                    {(overview.splits ?? []).map((split) => (
                      <li
                        key={split.budgetTransactionId}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          {t("page.openRow", {
                            date: formatCashCardDay(split.date, formatLocale),
                          })}
                          <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">
                            {t("history.splitTag")}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="min-h-11 text-xs text-muted-foreground underline"
                          onClick={() =>
                            void undoCashSplit({
                              budgetTransactionId: split.budgetTransactionId,
                              person,
                              failedMessage: t("errors.undoFailed"),
                              onSaved: reload,
                            })
                          }
                        >
                          {t("split.undo")}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <CashHistory
                  ledger={ledger}
                  comingEnabled={comingEnabled}
                  onEdit={(row) => setSheet({ kind: "edit", row })}
                  onRecategorise={(row) => setSheet({ kind: "category", row })}
                />
              </>
            )}
          </section>
        </div>
      )}

      {comingEnabled && spendOpen && overview ? (
        <CashSpendSheet
          key={walletId ?? "spend"}
          stand={balance}
          person={person}
          recentCategories={overview.suggestions}
          onOpenChange={setSpendOpen}
          onSaved={reload}
        />
      ) : null}
      {!comingEnabled && overview && splitTarget ? (
        <CashSplitSheet
          key={splitTarget.budgetTransactionId}
          open={splitOpen}
          onOpenChange={(next) => {
            setSplitOpen(next);
            if (!next) setSplitTarget(null);
          }}
          withdrawal={splitTarget}
          recentCategories={overview.suggestions}
          remainderCategory={BUDGET_ACCOUNT_TRANSFER_CATEGORY}
          autoCategory={settings.autoCategory}
          person={person}
          onSaved={reload}
        />
      ) : null}
      {ledgerSheet && wallet ? (
        <CashLedgerSheet
          key={ledgerSheet.kind === "add" ? "add" : ledgerSheet.entry.id}
          mode={ledgerSheet}
          walletAccountId={wallet.id}
          firstEntry={tape.at(-1)?.date}
          person={person}
          stand={balance}
          onOpenChange={(next) => {
            if (!next) setLedgerSheet(null);
          }}
          onSaved={reload}
        />
      ) : null}
      {sheet && wallet ? (
        <CashExpenseSheet
          key={sheet.kind === "create" ? sheet.flow : sheet.row.id}
          mode={sheet}
          walletAccountId={wallet.id}
          person={person}
          recentCategories={overview?.suggestions}
          stand={comingEnabled ? balance : undefined}
          ceiling={
            comingEnabled && sheet.kind === "edit"
              ? balance + Math.abs(sheet.row.amount)
              : undefined
          }
          onOpenChange={(next) => {
            if (!next) setSheet(null);
          }}
          onSaved={reload}
        />
      ) : null}
    </div>
  );
}
