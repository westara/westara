"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  Bitcoin,
  BookOpen,
  CandlestickChart,
  FileText,
  NotebookText,
  Pencil,
  Plus,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { AccountCashBalanceChart } from "@/components/captain/accounts/account-cash-balance-chart";
import { AccountEndwertLines } from "@/components/captain/accounts/account-endwert-lines";
import { AccountHubLoanPrincipal } from "@/components/captain/accounts/account-hub-loan-principal";
import { AccountHubMissingBalance } from "@/components/captain/accounts/account-hub-missing-balance";
import { HubOverviewStat } from "@/components/captain/accounts/account-hub-overview-stat";
import { AccountHubTreasurySection } from "@/components/captain/accounts/account-hub-treasury-section";
import { AccountMergeSheet } from "@/components/captain/accounts/account-merge-sheet";
import { AccountStatementSheet } from "@/components/captain/accounts/account-statement-sheet";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import { BankAisStatus } from "@/components/captain/bank-ais/bank-ais-status";
import { BtcWatchStatus } from "@/components/captain/btc-watch/btc-watch-status";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { LoanObligationLinks } from "@/components/captain/contracts/loan-obligation-links";
import { ExportPdfButton } from "@/components/captain/reports/export-pdf-button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { useStatementGapCopy } from "@/hooks/use-statement-gap-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { accountCashChartSeed } from "@/lib/captain/accounts/account-cash-chart-shared";
import { accountNativeDiffersFromBase } from "@/lib/captain/accounts/account-currency-shared";
import {
  type AccountHubNavActionId,
  accountHubEditsManualLoanPrincipal,
  accountHubEventsCount,
  accountHubNavActions,
  accountHubPortemonnaieChrome,
  accountHubShowCostBasisBlock,
  accountHubShowsBtcWatchStatus,
  accountHubShowsCostVsLive,
  accountHubShowsEventCount,
  accountHubShowsIdentitySection,
  accountHubShowsNetFlow,
  accountHubShowsPositionCount,
  accountHubShowUnrealizedPnl,
  accountHubUnrealizedVsCost,
  buildAccountHubHeaderMeta,
} from "@/lib/captain/accounts/account-hub-actions-shared";
import { maskIban } from "@/lib/captain/accounts/account-iban-shared";
import {
  type AccountMergeOpenBatch,
  accountMergeErrorCopyKey,
  accountMergeUiCandidate,
} from "@/lib/captain/accounts/account-merge-preview-shared";
import { accountMergeKindOf } from "@/lib/captain/accounts/account-merge-shared";
import { accountRowKindLabel } from "@/lib/captain/accounts/account-row-kind-label-shared";
import { accountSaldoToneClass } from "@/lib/captain/accounts/account-saldo-tone-shared";
import { formatAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-format-shared";
import {
  type AccountSettingsRow,
  accountConnectionBadge,
  accountListIsPortemonnaie,
  accountTypeBadge,
  isInternalAccountExternalRef,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountSourceKind,
  accountSourceLabel,
} from "@/lib/captain/accounts/accounts-source-shared";
import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  isBtcAccountType,
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
  isMembershipAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import { accountCanAppearInBankAisMap } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { normalizeIsoCurrencyCode } from "@/lib/captain/bridge/treasury-shared";
import {
  type AccountStatementRow,
  buildAccountStatementGapLine,
} from "@/lib/captain/budget/budget-statement-shared";
import {
  formatDate,
  formatMoney,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import {
  DEFAULT_PORTFOLIO_BASE,
  portfolioCurrenciesDiffer,
} from "@/lib/captain/fx/fx-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

function navActionIcon(id: AccountHubNavActionId): ReactNode {
  switch (id) {
    case "add_booking":
      return <Plus className="size-4" />;
    case "enter_statement":
      return <FileText className="size-4" />;
    case "record_withdrawal":
      return <ArrowDownLeft className="size-4" />;
    case "view_cash_in_fleet":
      return <Wallet className="size-4" />;
    case "view_btc_holdings":
    case "view_xbt_holdings":
      return <Bitcoin className="size-4" />;
    case "view_fleet_positions":
      return <CandlestickChart className="size-4" />;
    case "view_actuals":
      return <BookOpen className="size-4" />;
    case "view_logbook":
      return <NotebookText className="size-4" />;
  }
}

function primaryActionIcon(accountType: string): ReactNode {
  if (isCashAccountType(accountType) || isBtcWalletAccountType(accountType)) {
    return <Wallet className="size-4" />;
  }
  if (isBtcExchangeAccountType(accountType)) {
    return <Bitcoin className="size-4" />;
  }
  return <Plus className="size-4" />;
}

type AccountDetailSheetProps = {
  open: boolean;
  account: AccountSettingsRow | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (account: AccountSettingsRow) => void;
  /** Portfolio reporting currency — quiet chip when account native differs. */
  portfolioBase?: string;
  /** Latest bank statement for this account — gap-only trust signal. */
  statement?: AccountStatementRow | null;
  /** After AIS merge — refresh the list; close if this row was dropped. */
  onAccountsChanged?: () => void;
  loanById?: ReadonlyMap<string, AccountSettingsRow>;
  onOpenAccount?: (account: AccountSettingsRow) => void;
  /** SSR AIS snapshot — gold Bank verbinden must not wait on a client fetch. */
  initialAis?: BankAisPlatformStatus | null;
  /** After a manual Kredit Restschuld save — replace the open row. */
  onAccountUpdated?: (account: AccountSettingsRow) => void;
  siblingAccounts?: readonly AccountSettingsRow[];
  openMerges?: readonly AccountMergeOpenBatch[];
  onOpenMergesChanged?: () => void;
};

export function AccountDetailSheet({
  open,
  account,
  onOpenChange,
  onEdit,
  portfolioBase = DEFAULT_PORTFOLIO_BASE,
  statement = null,
  onAccountsChanged,
  loanById,
  onOpenAccount,
  initialAis = null,
  onAccountUpdated,
  siblingAccounts = [],
  openMerges = [],
  onOpenMergesChanged,
}: AccountDetailSheetProps) {
  const copy = useAccountsCopy();
  const gapCopy = useStatementGapCopy();
  const accountDisplayName = useAccountDisplayName();
  const formatLocale = useFormatLocale();
  const searchParams = useSearchParams();
  const person = searchParams.get("person");
  const cashHref = person
    ? `/cash?${new URLSearchParams({ person }).toString()}`
    : "/cash";
  /**
   * Active zpub connection keyed by account id (avoids cross-account bleed
   * without a setState-in-effect reset).
   */
  const [btcWatchState, setBtcWatchState] = useState<{
    accountId: string;
    /** true connected · false not · null loading/probe failed */
    connected: boolean | null;
  } | null>(null);
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const [mergeOpen, setMergeOpen] = useState(false);
  const [statementAccountId, setStatementAccountId] = useState<string | null>(
    null,
  );
  const [mergePartnerId, setMergePartnerId] = useState<string | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  if (!account) return null;

  const mergeKind = accountMergeKindOf({ accountType: account.accountType });
  const showMergeMenu = mergeKind === "cash" || mergeKind === "savings";
  const mergeCandidates = siblingAccounts.filter((row) =>
    accountMergeUiCandidate(account, row),
  );
  const openMerge =
    openMerges.find((batch) => batch.keepAccountId === account.id) ?? null;

  async function undoOpenMerge() {
    if (!openMerge) return;
    setUndoBusy(true);
    try {
      await captainFetchJson("/api/accounts/merge/undo", {
        method: "POST",
        body: JSON.stringify({ batchId: openMerge.id }),
      });
      captainToast.success(copy.merge.undoDone);
      onOpenMergesChanged?.();
      onAccountsChanged?.();
    } catch (err: unknown) {
      const code = err instanceof CaptainFetchError ? err.code : undefined;
      captainToast.error(copy.merge[accountMergeErrorCopyKey(code)]);
    } finally {
      setUndoBusy(false);
    }
  }

  const typeBadge = accountTypeBadge(
    account.accountType,
    copy.accountTypeLabel,
  );
  const blake2bWallet =
    isBtcWalletAccountType(account.accountType) &&
    btcWalletChainOrBitcoin(account.network) === "xbt";
  const typeLabel = blake2bWallet
    ? copy.accountRowTypeLabel(account)
    : accountRowKindLabel(account)
      ? copy.accountRowTypeLabel(account)
      : typeBadge.label;
  const baseCode = portfolioBase.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const nativeCode = normalizeIsoCurrencyCode(account.nativeCurrency);
  // Ledger saldo is in the account currency; never seed it with the home value.
  const cashChartSeed = accountCashChartSeed({
    nativeCode,
    baseCode,
    totalValue: account.totalValue,
    nativeCashBalance: account.nativeCashBalance,
  });
  // BTC accounts hold Bitcoin — never present stored settlement fiat as “currency”.
  const isBtcAccount = isBtcAccountType(account.accountType);
  const isBtcWallet = isBtcWalletAccountType(account.accountType);
  const showNativeCurrencyMeta =
    !isBtcAccount &&
    Boolean(nativeCode) &&
    accountNativeDiffersFromBase(account.nativeCurrency, baseCode);
  /**
   * null = loading or status probe failed (hide manual funding — fail closed).
   * false = no zpub · true = live watch-only.
   * SHA-256 and BLAKE2b wallets share this probe.
   */
  const hasBtcWatchConnection: boolean | null = !isBtcWallet
    ? false
    : btcWatchState?.accountId === account.id
      ? btcWatchState.connected
      : null;
  const fundingAction = copy.primaryLogbookAction({
    ...account,
    hasBtcWatchConnection,
  });
  const navActions = accountHubNavActions({
    ...account,
    hasBtcWatchConnection,
    connectionStatus: account.connectionStatus,
    hasBankLink: account.hasBankLink,
  });
  const chrome = accountHubPortemonnaieChrome({
    ...account,
    hasBtcWatchConnection,
    canAppearInBankAis: accountCanAppearInBankAisMap(account.accountType),
  });
  const bookingAction =
    navActions.find((action) => action.id === "add_booking") ?? null;
  const otherNavActions = navActions.filter(
    (action) => action.id !== "add_booking",
  );
  const endwertDepot =
    account.accountType === "bank_portfolio" && account.statementBook === true;
  const showPositionCount =
    !endwertDepot && accountHubShowsPositionCount(account.accountType);
  const eventsCount = accountHubEventsCount(account);
  const eventsAction =
    navActions.find(
      (action) => action.id === "view_actuals" || action.id === "view_logbook",
    ) ?? null;
  const eventsHref = eventsAction?.href ?? null;
  const showEventCount =
    !endwertDepot &&
    accountHubShowsEventCount(account.accountType) &&
    eventsCount > 0;
  const showActivityStats = showPositionCount || showEventCount;
  const showNetFlow =
    !endwertDepot &&
    accountHubShowsNetFlow(account.accountType, account.transactionCount);
  const showCostVsLive =
    !endwertDepot && accountHubShowsCostVsLive(account.accountType);
  const unrealizedVsCost = showCostVsLive
    ? accountHubUnrealizedVsCost(account.totalValue, account.costBasisBase)
    : null;
  const showCostBasisBlock =
    showCostVsLive &&
    accountHubShowCostBasisBlock({
      marketValue: account.totalValue,
      costBasisBase: account.costBasisBase,
    });
  /** Watch-only cost is receive-day market FX, not bank Einstand — tip when shown. */
  const showCostEstimateTip = showCostBasisBlock && isBtcWallet;
  const valueLabel = copy.valueLabelForAccount(account.accountType);
  const linkedLoan =
    isIlliquidAccountType(account.accountType) && account.linkedLoanAccountId
      ? (loanById?.get(account.linkedLoanAccountId) ?? null)
      : null;
  const showLoanObligation = isLoanEligibleOther({
    accountType: account.accountType,
    remoteKind: account.aisRemoteKind,
  });
  const editLoanPrincipal =
    accountHubEditsManualLoanPrincipal({
      accountType: account.accountType,
      connectionStatus: account.connectionStatus,
      hasBankLink: account.hasBankLink,
      aisRemoteKind: account.aisRemoteKind,
    }) && account.loanBalanceKnown === false;
  const homeFxMissing =
    isIlliquidAccountType(account.accountType) &&
    account.yourValue != null &&
    (account.yourValueBase == null ||
      !Number.isFinite(account.yourValueBase)) &&
    portfolioCurrenciesDiffer(account.nativeCurrency, baseCode);
  const showFxMissing =
    !editLoanPrincipal && (account.loanFxMissing === true || homeFxMissing);

  const last4 = account.ibanLast4?.trim() || null;
  const last4AlreadyInName = Boolean(last4 && account.name.includes(last4));
  const institutionName = account.institutionName?.trim() || null;
  const institutionAlreadyInName = Boolean(
    institutionName && account.name.includes(institutionName),
  );
  const headerIban =
    account.iban && !last4AlreadyInName ? maskIban(account.iban) : null;
  const showIdentity = accountHubShowsIdentitySection(account.connectionStatus);
  /** Quiet header meta — no type/currency/AIS badge pile. */
  const sourceKind = accountSourceKind({
    connectionStatus: account.connectionStatus,
    accountType: account.accountType,
    hasBtcWatchConnection,
  });
  const connectionBadge = accountConnectionBadge(account.connectionStatus);
  const sourceLabel = accountSourceLabel(sourceKind, {
    manual: copy.detail.sourceManual,
    connected: copy.detail.sourceConnected,
    watchOnly: copy.detail.sourceWatchOnly,
    disconnected: copy.detail.sourceDisconnected,
  });
  const portemonnaie = accountListIsPortemonnaie(account);
  const headerMeta = buildAccountHubHeaderMeta({
    typeLabel: portemonnaie ? "" : typeLabel,
    sourceLabel: connectionBadge ? null : sourceLabel,
    ownerLabel: account.ownerLabel,
    currencyCode: showNativeCurrencyMeta ? nativeCode : null,
    ibanLabel: headerIban,
  });
  // Closing that matches live balance is noise — gap line only.
  const gapLine = statement
    ? buildAccountStatementGapLine(statement, formatLocale, gapCopy, {
        asOfDate: account.cashOpeningAsOf,
        updatedAt: account.cashOpeningUpdatedAt,
      })
    : null;

  // notes + network + btc_wallet + internal first-balance idempotency keys hidden.
  // Fingerprint for watch-only lives under Watch-only, not account externalRef.
  const showAccountExternalRef =
    Boolean(account.externalRef) &&
    !isBtcWallet &&
    !isInternalAccountExternalRef(account.externalRef);
  const showInstitution = Boolean(institutionName) && !institutionAlreadyInName;
  const showIbanInDetails =
    Boolean(account.iban) && !last4AlreadyInName && !headerIban;
  const hasIdentity =
    showIdentity &&
    (showInstitution || showIbanInDetails || showAccountExternalRef);

  const longExternalRef =
    showAccountExternalRef && (account.externalRef?.trim().length ?? 0) > 28;
  const statementOpen = statementAccountId === account.id;

  function setHubOpen(next: boolean) {
    if (!next) setStatementAccountId(null);
    onOpenChange(next);
  }

  return (
    <>
      <Sheet open={open} onOpenChange={setHubOpen}>
        <SheetContent
          side={sheetSide}
          dismiss="drag"
          className={cn(
            "accounts-hub-sheet captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
            sheetSide === "bottom"
              ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
              : "border-l sm:max-w-md",
          )}
        >
          <SheetHeader className="accounts-hub-header shrink-0 space-y-1.5 border-b border-border/30 px-6 py-5 pr-14 text-left md:px-7 md:pr-14">
            <p className="accounts-hub-eyebrow captain-type-label">
              {copy.detail.eyebrow}
            </p>
            <div className="min-w-0 space-y-1.5">
              <SheetTitle className="text-pretty font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
                {accountDisplayName(account.name)}
              </SheetTitle>
              {portemonnaie ? (
                <p className="flex items-center gap-1.5 text-[0.9375rem] leading-snug text-foreground sm:text-sm">
                  <Wallet
                    className="size-4 shrink-0 text-[var(--captain-gold)]"
                    aria-hidden
                  />
                  {typeLabel}
                </p>
              ) : null}
              <SheetDescription
                className={cn(
                  "min-w-0 text-pretty leading-snug text-muted-foreground",
                  portemonnaie
                    ? "captain-type-meta"
                    : "text-[0.9375rem] sm:text-sm",
                  portemonnaie && !headerMeta && "sr-only",
                )}
              >
                {headerMeta || typeLabel}
              </SheetDescription>
            </div>
            <div className="min-w-0">
              {chrome.showAisLinkError ? (
                <p className="mt-1.5 captain-type-meta leading-snug text-amber-800/90 dark:text-amber-200/90">
                  {copy.detail.aisLinkErrorHint}
                </p>
              ) : hasBtcWatchConnection === true ? (
                <p className="mt-1.5 captain-type-meta leading-snug text-muted-foreground">
                  {copy.detail.connectedWatchHint}
                </p>
              ) : null}
              {showNativeCurrencyMeta && nativeCode ? (
                <p className="mt-1.5 captain-type-meta leading-snug text-muted-foreground">
                  {account.accountType === "bank_portfolio"
                    ? copy.form.fields.statementCurrencyFxHint(
                        nativeCode,
                        baseCode,
                      )
                    : copy.form.fields.accountCurrencyFxHint(
                        nativeCode,
                        baseCode,
                      )}
                </p>
              ) : null}
              {gapLine ? (
                <div className="mt-1.5 flex items-start gap-1.5 captain-type-meta leading-snug text-amber-700 dark:text-amber-400">
                  <p className="min-w-0 flex-1 text-pretty">
                    <FormattedNumericText text={gapLine} />
                  </p>
                  <CaptainInfoTip
                    text={gapCopy.hint}
                    ariaLabel={gapCopy.hint}
                    className="relative mt-0.5 size-5 shrink-0 after:absolute after:-inset-3 sm:after:inset-0"
                  />
                </div>
              ) : null}
              {openMerge ? (
                <p className="mt-2 text-base leading-snug text-muted-foreground sm:text-sm">
                  {copy.merge.settingsLine(
                    formatDate(openMerge.createdAt.slice(0, 10), formatLocale),
                    formatDate(
                      openMerge.restoreUntil.slice(0, 10),
                      formatLocale,
                    ),
                  )}{" "}
                  <button
                    type="button"
                    className="captain-focus-ring captain-touch inline-flex min-h-11 items-center text-[var(--captain-gold-dim)] underline-offset-2 hover:underline"
                    disabled={undoBusy}
                    onClick={() => void undoOpenMerge()}
                  >
                    {copy.merge.undo}
                  </button>
                </p>
              ) : null}
            </div>
          </SheetHeader>

          <div className="accounts-hub-body min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6 md:px-7">
            {/* Hero value + packed stats — not a stretched two-column grid */}
            <section className="space-y-3" aria-label={valueLabel}>
              <div className={editLoanPrincipal ? "space-y-4" : "space-y-1"}>
                <p className="bridge-section-label">{valueLabel}</p>
                {editLoanPrincipal ? (
                  <AccountHubLoanPrincipal
                    key={account.id}
                    account={account}
                    portfolioBase={baseCode}
                    onSaved={(next) => onAccountUpdated?.(next)}
                  />
                ) : account.balanceMissing ? (
                  <AccountHubMissingBalance
                    key={account.id}
                    account={account}
                    onSaved={(next) => onAccountUpdated?.(next)}
                  />
                ) : showFxMissing ? (
                  <p className="captain-type-meta font-normal text-muted-foreground">
                    {copy.illiquid.fxMissing}
                  </p>
                ) : (
                  <p
                    className={cn(
                      "font-mono text-2xl font-semibold tabular-nums tracking-tight",
                      accountSaldoToneClass(account.totalValue),
                    )}
                  >
                    {(isIlliquidAccountType(account.accountType) &&
                      account.yourValue == null) ||
                    account.loanBalanceKnown === false ? (
                      "—"
                    ) : (
                      <FormattedAmount
                        text={formatMoney(
                          account.totalValue,
                          baseCode,
                          true,
                          formatLocale,
                        )}
                        surface="hero"
                      />
                    )}
                  </p>
                )}
              </div>
              {isCashAccountType(account.accountType) &&
              chrome.showCashChart &&
              !account.balanceMissing ? (
                <AccountCashBalanceChart
                  accountId={account.id}
                  currency={cashChartSeed.currency}
                  balance={cashChartSeed.balance}
                />
              ) : null}
              {showLoanObligation ? (
                <LoanObligationLinks
                  anchor={{
                    kind: "loan",
                    id: account.id,
                    name: account.name,
                  }}
                />
              ) : null}
              {linkedLoan && onOpenAccount ? (
                <button
                  type="button"
                  className="captain-type-meta captain-touch min-h-11 text-left text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => onOpenAccount(linkedLoan)}
                  aria-label={copy.illiquid.linkedLoanOpenAria(linkedLoan.name)}
                >
                  {copy.form.fields.linkedLoan}: {linkedLoan.name}
                </button>
              ) : linkedLoan ? (
                <p className="captain-type-meta text-muted-foreground">
                  {copy.form.fields.linkedLoan}: {linkedLoan.name}
                </p>
              ) : null}
              {showActivityStats || showNetFlow || showCostBasisBlock ? (
                <dl
                  className="flex flex-wrap items-start gap-x-5 gap-y-3"
                  aria-label={copy.activityStatsAriaForAccount(
                    account.accountType,
                  )}
                >
                  {showPositionCount ? (
                    <HubOverviewStat
                      label={copy.holdingsLabelForAccount(account.accountType)}
                    >
                      <FormattedAmount
                        text={formatAccountPositionsColumn(
                          {
                            accountType: account.accountType,
                            positionCount: account.positionCount,
                            btcQuantity: account.btcQuantity,
                            xbtQuantity: account.xbtQuantity,
                            network: account.network,
                          },
                          formatLocale,
                        )}
                      />
                    </HubOverviewStat>
                  ) : null}
                  {showEventCount ? (
                    <HubOverviewStat label={copy.table.events}>
                      {eventsHref ? (
                        <Link
                          href={eventsHref}
                          className="captain-focus-ring rounded-sm underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                          aria-label={`${eventsCount} · ${copy.navActionLabel(eventsAction?.id ?? "view_logbook")}`}
                        >
                          <FormattedAmount
                            text={eventsCount.toLocaleString(
                              numberFormatLocale(formatLocale),
                            )}
                          />
                        </Link>
                      ) : (
                        <FormattedAmount
                          text={eventsCount.toLocaleString(
                            numberFormatLocale(formatLocale),
                          )}
                        />
                      )}
                    </HubOverviewStat>
                  ) : null}
                  {showNetFlow ? (
                    <HubOverviewStat label={copy.detail.netFlow}>
                      <span
                        className={cn(
                          account.netFlowEur >= 0
                            ? "text-foreground"
                            : "text-[var(--captain-crimson)]",
                        )}
                      >
                        <FormattedAmount
                          text={formatSignedMoney(
                            account.netFlowEur,
                            baseCode,
                            formatLocale,
                          )}
                        />
                      </span>
                    </HubOverviewStat>
                  ) : null}
                  {showCostBasisBlock ? (
                    <HubOverviewStat
                      label={copy.detail.costBasis}
                      tip={
                        showCostEstimateTip
                          ? {
                              text: copy.detail.costBasisEstimateTip,
                              ariaLabel: copy.detail.costBasisEstimateTip,
                            }
                          : undefined
                      }
                    >
                      <FormattedAmount
                        text={formatMoney(
                          account.costBasisBase,
                          baseCode,
                          true,
                          formatLocale,
                        )}
                      />
                    </HubOverviewStat>
                  ) : null}
                  {showCostBasisBlock &&
                  accountHubShowUnrealizedPnl(unrealizedVsCost) &&
                  unrealizedVsCost != null ? (
                    <HubOverviewStat
                      label={copy.detail.unrealizedVsCost}
                      tip={{
                        text: isBtcWallet
                          ? copy.detail.unrealizedPnlTipWatch
                          : copy.detail.unrealizedPnlTip,
                        ariaLabel: isBtcWallet
                          ? copy.detail.unrealizedPnlTipWatch
                          : copy.detail.unrealizedPnlTip,
                      }}
                    >
                      <span
                        className={cn(
                          unrealizedVsCost > 0
                            ? "text-[var(--captain-gold)]"
                            : "text-[var(--captain-crimson)]",
                        )}
                      >
                        <FormattedAmount
                          text={formatSignedMoney(
                            unrealizedVsCost,
                            baseCode,
                            formatLocale,
                          )}
                        />
                      </span>
                    </HubOverviewStat>
                  ) : null}
                </dl>
              ) : null}
            </section>

            {hasIdentity ? (
              <section
                className="accounts-hub-section space-y-2.5"
                aria-label={copy.detail.identity}
              >
                <p className="bridge-section-label">{copy.detail.identity}</p>
                <dl className="space-y-2 text-sm">
                  {showInstitution && institutionName ? (
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">
                        {copy.detail.institution}
                      </dt>
                      <dd className="min-w-0 text-pretty text-right font-medium text-foreground">
                        {institutionName}
                      </dd>
                    </div>
                  ) : null}
                  {showIbanInDetails && account.iban ? (
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">
                        {copy.detail.ibanMasked}
                      </dt>
                      <dd className="font-mono text-right text-sm tabular-nums text-foreground">
                        {maskIban(account.iban) ??
                          (account.ibanLast4
                            ? `···· ${account.ibanLast4}`
                            : "—")}
                      </dd>
                    </div>
                  ) : null}
                  {showAccountExternalRef && account.externalRef ? (
                    <div
                      className={cn(
                        longExternalRef
                          ? "space-y-1.5"
                          : "flex justify-between gap-3",
                      )}
                    >
                      <dt className="shrink-0 text-muted-foreground">
                        {copy.detail.externalRef}
                      </dt>
                      <dd
                        className={cn(
                          "min-w-0 font-mono text-sm text-foreground",
                          longExternalRef
                            ? "break-all rounded-md border border-border/40 bg-muted/15 px-2.5 py-2 [overflow-wrap:anywhere] select-all"
                            : "truncate text-right",
                        )}
                        title={account.externalRef}
                      >
                        {account.externalRef}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            ) : null}

            <AccountHubTreasurySection
              account={account}
              portfolioBase={baseCode}
            />

            {accountHubShowsBtcWatchStatus(account.accountType) ? (
              <section
                className="accounts-hub-section"
                aria-label={copy.detail.eyebrow}
              >
                <BtcWatchStatus
                  accountId={account.id}
                  chain={btcWalletChainOrBitcoin(account.network)}
                  onAccountsChanged={onAccountsChanged}
                  onConnectionChange={(connected) => {
                    setBtcWatchState({
                      accountId: account.id,
                      connected,
                    });
                  }}
                />
              </section>
            ) : null}

            {chrome.showBankAis ? (
              <section
                className="accounts-hub-section"
                aria-label={copy.detail.eyebrow}
              >
                <BankAisStatus
                  accountId={account.id}
                  hostAccount={account}
                  initialAis={initialAis}
                  onAccountsChanged={onAccountsChanged}
                  mergeAccountsLabel={
                    showMergeMenu ? copy.merge.menu : undefined
                  }
                  onMergeAccounts={
                    showMergeMenu
                      ? () => {
                          setMergePartnerId(null);
                          setMergeOpen(true);
                        }
                      : undefined
                  }
                  onRequestMerge={(partnerId) => {
                    setMergePartnerId(partnerId);
                    setMergeOpen(true);
                  }}
                />
              </section>
            ) : null}

            {chrome.showEmptyHint ? (
              <p className="accounts-hub-hint accounts-hub-hint--accent captain-type-meta leading-relaxed text-muted-foreground">
                {copy.emptyHintForAccount(account.accountType, {
                  hasBtcWatchConnection,
                })}
              </p>
            ) : null}

            {endwertDepot ? (
              <AccountEndwertLines
                account={account}
                baseCurrency={baseCode}
                onAccountsChanged={onAccountsChanged}
              />
            ) : null}

            {endwertDepot ? null : (
              <section className="accounts-hub-section space-y-2.5">
                <p className="bridge-section-label">
                  {copy.detail.quickActions}
                </p>
                <div className="grid gap-2">
                  {chrome.showCashPage ? (
                    <AccountsHubActionButton
                      actionVariant="secondary"
                      leading={<Wallet className="size-4" />}
                      trailing={<ArrowRight className="size-4" />}
                      render={<Link href={cashHref} />}
                      data-testid="account-hub-open-cash"
                    >
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span>{copy.detail.openCash}</span>
                        <span className="captain-type-meta font-normal text-muted-foreground">
                          {copy.detail.openCashHint}
                        </span>
                      </span>
                    </AccountsHubActionButton>
                  ) : null}
                  {chrome.showBooking && bookingAction ? (
                    <AccountsHubActionButton
                      actionVariant="secondary"
                      leading={navActionIcon(bookingAction.id)}
                      trailing={<ArrowRight className="size-4" />}
                      render={<Link href={bookingAction.href} />}
                      data-testid="account-hub-add-booking"
                    >
                      {bookingAction.id === "enter_statement"
                        ? copy.navActionLabel("enter_statement")
                        : isMembershipAccountType(account.accountType) &&
                            fundingAction
                          ? fundingAction.label
                          : copy.navActionLabel("add_booking")}
                    </AccountsHubActionButton>
                  ) : null}
                  {chrome.showOpeningBalance && fundingAction ? (
                    <AccountsHubActionButton
                      actionVariant="secondary"
                      leading={primaryActionIcon(account.accountType)}
                      trailing={<ArrowRight className="size-4" />}
                      render={<Link href={fundingAction.href} />}
                    >
                      {fundingAction.label}
                    </AccountsHubActionButton>
                  ) : null}
                  {otherNavActions
                    .filter(
                      (action) =>
                        chrome.showWithdrawal ||
                        action.id !== "record_withdrawal",
                    )
                    .map((action) => (
                      <AccountsHubActionButton
                        key={action.id}
                        actionVariant="secondary"
                        leading={navActionIcon(action.id)}
                        trailing={<ArrowRight className="size-4" />}
                        render={<Link href={action.href} />}
                      >
                        {action.id === "record_withdrawal" &&
                        isMembershipAccountType(account.accountType)
                          ? copy.detail.recordRepayment
                          : copy.navActionLabel(action.id)}
                      </AccountsHubActionButton>
                    ))}
                  {chrome.showStatement ? (
                    <ExportPdfButton
                      variant="row"
                      label={copy.statement.action}
                      onExport={() => setStatementAccountId(account.id)}
                      testId="account-hub-statement"
                    />
                  ) : null}
                </div>
              </section>
            )}
          </div>

          <SheetFooter className="accounts-hub-footer shrink-0 gap-3 border-t border-border/30 px-6 py-4 md:px-7 sm:flex-col sm:items-stretch">
            {/* Gold “Bearbeiten” — same CTA language as Fleet position sheet edit. */}
            {chrome.showEdit ? (
              <AccountsHubActionButton
                type="button"
                actionVariant="primary"
                leading={<Pencil className="size-4" />}
                onClick={() => {
                  setHubOpen(false);
                  onEdit(account);
                }}
              >
                {copy.detail.editAccount}
              </AccountsHubActionButton>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <AccountMergeSheet
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        source={account}
        candidates={mergeCandidates}
        preferredPartnerId={mergePartnerId}
        onCompleted={(result) => {
          if (result?.dropAccountId === account.id) setHubOpen(false);
          onOpenMergesChanged?.();
          onAccountsChanged?.();
        }}
      />
      {chrome.showStatement ? (
        <AccountStatementSheet
          key={account.id}
          open={statementOpen}
          onOpenChange={(next) => {
            if (!next) setStatementAccountId(null);
          }}
          account={account}
        />
      ) : null}
    </>
  );
}
