"use client";

import { Copy, Loader2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { InstrumentSetupFields } from "@/components/captain/instrument-setup-fields";
import { LogbookEditTypeMenu } from "@/components/captain/logbook/logbook-edit-type-menu";
import { LogbookImportProvenance } from "@/components/captain/logbook/logbook-import-provenance";
import { LogbookTransactionFormFields } from "@/components/captain/logbook/logbook-transaction-form-fields";
import {
  LogbookTransactionImpactPreviewCard,
  LogbookTransactionMobileImpactStrip,
} from "@/components/captain/logbook/logbook-transaction-impact-preview";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { TransactionBadge } from "@/components/ui/transaction-badge";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { useLogbookRealizedPreview } from "@/hooks/use-logbook-realized-preview";
import {
  type LogbookFormAccount,
  useLogbookTransactionFormState,
} from "@/hooks/use-logbook-transaction-form-state";
import { useLogbookTransactionMutations } from "@/hooks/use-logbook-transaction-mutations";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  isBtcWalletAccountType,
  isFiatLedgerAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { formatDate, formatQty } from "@/lib/captain/core/formatters";
import type { TransactionType } from "@/lib/captain/core/types";
import {
  DEFAULT_PORTFOLIO_BASE,
  normalizeCurrencyCode,
} from "@/lib/captain/fx/fx-shared";
import type {
  InstrumentSetupInlineIssue,
  UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import {
  parseLogbookQuantity,
  parseOptionalMoney,
  parseOptionalNumber,
  parseOptionalPrice,
} from "@/lib/captain/reports/logbook-form-shared";
import {
  LOGBOOK_FORM_BTN_DESTRUCTIVE,
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import { logbookRowIsBtcWatchReconcile } from "@/lib/captain/reports/logbook-shared";
import { buildLogbookTradePreview } from "@/lib/captain/reports/logbook-trade-preview-shared";
import { cn } from "@/lib/utils";

const BTN_OUTLINE = LOGBOOK_FORM_BTN_OUTLINE;
const BTN_GOLD = LOGBOOK_FORM_BTN_GOLD;
const BTN_DESTRUCTIVE = LOGBOOK_FORM_BTN_DESTRUCTIVE;

type LogbookAccount = LogbookFormAccount;

type LogbookTransactionFormSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  transaction: LogbookRow | null;
  accounts: LogbookAccount[];
  knownInstruments: UserInstrumentRow[];
  defaultAccountId?: string;
  defaultTransactionType?: TransactionType;
  defaultSymbol?: string;
  defaultQuantity?: string;
  defaultAmountEur?: string;
  defaultNotes?: string;
  onOpenChange: (open: boolean) => void;
  onUpdated: (transaction: LogbookRow) => void;
  onCreated: (transaction: LogbookRow) => void;
  onDeleted: (transactionId: string) => void;
  /** Portfolio base from profile — drives FX preview footnote when trade currency differs. */
  baseCurrency?: string;
  /**
   * Open the page-level instrument feed sheet for an existing `user_instruments` row.
   * When omitted, known-instrument strip still shows IDs but hides the Edit action
   * (draft setup still works for unknown symbols).
   */
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
};

/**
 * Logbook trade sheet shell — open state, form values, preview rail, footer chrome.
 * Field JSX: {@link LogbookTransactionFormFields}.
 * Network/undo: {@link useLogbookTransactionMutations}.
 */
export function LogbookTransactionFormSheet({
  open,
  mode,
  transaction,
  accounts,
  knownInstruments,
  defaultAccountId,
  defaultTransactionType,
  defaultSymbol,
  defaultQuantity,
  defaultAmountEur,
  defaultNotes,
  onOpenChange,
  onUpdated,
  onCreated,
  onDeleted,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
  onConfigureFeed,
}: LogbookTransactionFormSheetProps) {
  const logbookCopy = useLogbookCopy();
  const setupCopy = useInstrumentSetupCopy();
  const formId = useId();
  const draftFeedFormId = useId();
  const isMobile = useIsMobile();
  const formatLocale = useFormatLocale();
  /**
   * Copy turns the open edit sheet into a create form with the same values.
   * Nothing is written until Save; closing the sheet ends the copy.
   */
  const [copySourceId, setCopySourceId] = useState<string | null>(null);
  if (!open && copySourceId !== null) setCopySourceId(null);
  const isCopy =
    mode === "edit" &&
    copySourceId !== null &&
    copySourceId === transaction?.id;
  const isCreate = mode === "create" || isCopy;
  /** Source row for edit only; a copy is a new row. */
  const editTransaction = isCopy ? null : transaction;
  const portfolioBase = normalizeCurrencyCode(baseCurrency);
  const [draftFeedOpen, setDraftFeedOpen] = useState(false);
  const [instrumentIssue, setInstrumentIssue] =
    useState<InstrumentSetupInlineIssue | null>(null);

  const {
    values,
    touchValues,
    markCopyDraft,
    instrumentSetup,
    setInstrumentSetup,
    lastSyncedSymbolRef,
    currencyTouchedRef,
    selectedAccount,
    selectedAccountType,
    isLedgerAccount,
    isStockSplit,
    ledgerAmountUnit,
    accountPickerOptions,
    transactionTypeOptions,
    normalizedSymbol,
    isBtcExchangeOpening,
    showInstrumentFeedUi,
    storedInstrument,
    needsInstrumentSetup,
    splitRepairHint,
    applyAccountDefaults,
    handleTransactionTypeChange,
    handleSplitQtyChange,
  } = useLogbookTransactionFormState({
    open,
    isCreate,
    transaction: editTransaction,
    accounts,
    knownInstruments,
    defaultAccountId,
    defaultTransactionType,
    defaultSymbol,
    defaultQuantity,
    defaultAmountEur,
    defaultNotes,
    portfolioBase,
    typeFilterLabel: (type, accountType) =>
      logbookCopy.ledgerTypeLabel(accountType, type),
    onSymbolSynced: () => setInstrumentIssue(null),
  });

  /**
   * Live zpub on this btc_wallet — manual rows don't own open quantity.
   * Derive “connected” from keyed status (no sync setState in effect).
   */
  const [btcWatchStatus, setBtcWatchStatus] = useState<{
    accountId: string;
    connected: boolean;
  } | null>(null);

  useEffect(() => {
    const accountId = values.accountId?.trim();
    if (!accountId || !isBtcWalletAccountType(selectedAccountType)) {
      return;
    }
    let cancelled = false;
    void fetch(
      `/api/btc-watch/status?accountId=${encodeURIComponent(accountId)}`,
    )
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          connection: { id?: string } | null;
        } | null;
      })
      .then((data) => {
        if (cancelled) return;
        setBtcWatchStatus({
          accountId,
          connected: Boolean(data?.connection),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setBtcWatchStatus({ accountId, connected: false });
      });
    return () => {
      cancelled = true;
    };
  }, [values.accountId, selectedAccountType]);

  const btcWatchConnected =
    isBtcWalletAccountType(selectedAccountType) &&
    btcWatchStatus?.accountId === values.accountId?.trim() &&
    btcWatchStatus.connected;
  const isBtcWatchReconcile = logbookRowIsBtcWatchReconcile({
    externalRef: editTransaction?.externalRef,
    notes: editTransaction?.notes,
  });

  const preview = useMemo(
    () =>
      buildLogbookTradePreview({
        transactionType: values.transactionType,
        isStockSplit,
        quantity: parseLogbookQuantity(values.quantity, selectedAccountType),
        price: parseOptionalPrice(values.price),
        amount: parseOptionalMoney(values.amountEur),
        fee: parseOptionalMoney(values.fee) ?? 0,
        tax: parseOptionalMoney(values.tax) ?? 0,
        splitFromQty: parseOptionalNumber(values.splitFromQty),
        splitToQty: parseOptionalNumber(values.splitToQty),
      }),
    [values, isStockSplit, selectedAccountType],
  );

  const {
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
  } = useLogbookRealizedPreview({
    open,
    enabled: !isLedgerAccount && !isStockSplit,
    accountId: values.accountId,
    symbol: normalizedSymbol,
    transactionType: values.transactionType,
    quantity: preview.qty,
    amountEur: preview.estAmount,
    fee: preview.fee,
    tax: preview.tax,
    transactionDate: values.transactionDate,
    excludeEventId: editTransaction?.id ?? null,
    tradeCurrency: values.currency,
    portfolioBase,
    externalRef: editTransaction?.externalRef,
  });

  const {
    saving,
    deleteDialogOpen,
    setDeleteDialogOpen,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateMatches,
    setDuplicateMatches,
    setPendingCreateBody,
    handleSubmit,
    handleDelete,
    confirmDuplicateCreate,
  } = useLogbookTransactionMutations({
    values,
    selectedAccountType,
    selectedAccountNetwork: selectedAccount?.network,
    portfolioBase,
    isCreate,
    isBtcExchangeOpening,
    transaction: editTransaction,
    needsInstrumentSetup,
    instrumentSetup,
    normalizedSymbol,
    onCreated,
    onUpdated,
    onDeleted,
    onOpenChange,
    onInstrumentIssue: setInstrumentIssue,
  });

  /** Prefill a create form from this row. No request until Save. */
  function handleCopy() {
    if (!transaction) return;
    markCopyDraft();
    setInstrumentIssue(null);
    setCopySourceId(transaction.id);
  }

  const sheetTitle = logbookCopy.formTitle(
    selectedAccountType,
    isCreate,
    values.transactionType,
    selectedAccount?.network,
  );
  const cashBooking = isFiatLedgerAccountType(selectedAccountType);
  const typeFieldAria = cashBooking
    ? logbookCopy.form.aria.bookingType
    : logbookCopy.form.aria.transactionType;

  /** Create-mode subtitle only — edit title is the account kind (booking vs trade). */
  const createSubtitle = useMemo(() => {
    if (!isCreate) return null;
    if (isLedgerAccount) {
      const parts: string[] = [
        logbookCopy.ledgerCreateBreadcrumb(
          selectedAccountType,
          selectedAccount?.network,
        ),
        logbookCopy.ledgerTypeLabel(
          selectedAccountType,
          values.transactionType,
        ),
      ];
      if (selectedAccount?.name) parts.push(selectedAccount.name);
      return parts.join(" · ");
    }
    const parts: string[] = [logbookCopy.form.titles.logNewTransaction];
    if (normalizedSymbol) parts.push(normalizedSymbol);
    parts.push(logbookCopy.typeFilterLabel(values.transactionType));
    if (selectedAccount?.name) parts.push(selectedAccount.name);
    return parts.join(" · ");
  }, [
    isCreate,
    isLedgerAccount,
    selectedAccountType,
    normalizedSymbol,
    values.transactionType,
    selectedAccount,
    logbookCopy,
  ]);

  const impactPreviewProps = {
    preview,
    transactionType: values.transactionType,
    currency: values.currency,
    portfolioBase,
    normalizedSymbol,
    accountName: selectedAccount?.name,
    accountType: selectedAccountType,
    isLedgerAccount,
    isStockSplit,
    isBtcExchangeOpening,
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
    transactionDate: values.transactionDate,
    ledgerQuantityFieldLabel: logbookCopy.ledgerQuantityFieldLabel(
      selectedAccountType,
      values.currency,
      selectedAccount?.network,
    ),
    ledgerBaseValueLabel: logbookCopy.ledgerBaseValueLabel(portfolioBase),
    network: selectedAccount?.network,
    lockedFxRate: editTransaction?.fxRate ?? null,
  } as const;

  const previewCard = (
    <LogbookTransactionImpactPreviewCard {...impactPreviewProps} />
  );
  const mobileImpactStrip = (
    <LogbookTransactionMobileImpactStrip {...impactPreviewProps} />
  );

  const saveLabel = isLedgerAccount
    ? isCreate
      ? logbookCopy.form.actions.save
      : logbookCopy.form.actions.saveChanges
    : isBtcExchangeOpening && isCreate
      ? logbookCopy.form.actions.saveOpeningBalance
      : isCreate
        ? logbookCopy.form.actions.logTrade
        : logbookCopy.form.actions.saveChanges;

  const saveButton = (visibilityClass?: string) => (
    <button
      type="submit"
      form={formId}
      className={cn(BTN_GOLD, "min-w-[7.5rem] shrink-0", visibilityClass)}
      disabled={saving}
    >
      {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {saveLabel}
    </button>
  );

  const primaryActions = (visibilityClass?: string) => (
    <div className={cn("flex shrink-0 items-center gap-2", visibilityClass)}>
      <button
        type="button"
        className={BTN_OUTLINE}
        disabled={saving}
        onClick={() => onOpenChange(false)}
      >
        {logbookCopy.form.actions.cancel}
      </button>
      {saveButton()}
    </div>
  );

  const footerActions = (
    <div className="captain-trade-chrome w-full">
      <div className="captain-trade-chrome-main pr-8 md:pr-0">
        <div
          className={cn(
            "flex w-full flex-col gap-2 sm:flex-row sm:items-center",
            isCreate ? "sm:justify-end" : "sm:justify-between",
          )}
        >
          {!isCreate ? (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                className={cn(
                  BTN_OUTLINE,
                  "h-10 min-h-10 w-full gap-2 sm:w-auto",
                )}
                disabled={saving}
                onClick={handleCopy}
              >
                <Copy className="size-4" aria-hidden />
                {logbookCopy.form.actions.copy}
              </button>
              <button
                type="button"
                className={cn(
                  BTN_DESTRUCTIVE,
                  "h-10 min-h-10 w-full gap-2 sm:w-auto",
                )}
                disabled={saving}
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="size-4" aria-hidden />
                {logbookCopy.form.actions.delete}
              </button>
            </div>
          ) : null}
          <CaptainDecisionRow className="md:hidden">
            <button
              type="button"
              className={cn(BTN_OUTLINE, "captain-touch h-11 min-h-11 w-full")}
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {logbookCopy.form.actions.cancel}
            </button>
            {saveButton("captain-touch h-11 min-h-11 w-full")}
          </CaptainDecisionRow>
        </div>
      </div>
      <aside
        className="captain-trade-chrome-rail hidden md:flex"
        aria-label={logbookCopy.form.aria.formActions}
      >
        {primaryActions()}
      </aside>
    </div>
  );

  if (accounts.length === 0) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          dismiss="drag"
          data-testid="logbook-trade-sheet-empty-accounts"
          className="captain-sheet captain-trade-sheet w-full border-l border-[var(--captain-gold)]/15 bg-card"
        >
          <div className="px-6 py-5">
            <SheetTitle>{logbookCopy.form.emptyAccounts.title}</SheetTitle>
            <SheetDescription className="mt-2">
              {logbookCopy.form.emptyAccounts.description}
            </SheetDescription>
            <a
              href="/accounts"
              className="mt-4 inline-flex min-h-10 items-center text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
            >
              {logbookCopy.form.emptyAccounts.cta}
            </a>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          dismiss="drag"
          showCloseButton={!isMobile}
          data-testid="logbook-trade-sheet"
          className="captain-sheet captain-trade-sheet captain-position-sheet flex w-full flex-col overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0"
        >
          <header className="sticky top-0 z-10 shrink-0 border-b border-border/30 bg-card px-6 pt-7 pb-5 md:px-7 md:py-6">
            <div className="flex items-start justify-between gap-3 md:pr-12">
              <div className="min-w-0 flex-1 space-y-1">
                {isCreate ? (
                  <>
                    <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg">
                      {sheetTitle}
                    </SheetTitle>
                    <p
                      className={cn(
                        "text-sm leading-snug text-muted-foreground",
                        !isBtcExchangeOpening && "md:truncate",
                      )}
                    >
                      {isBtcExchangeOpening
                        ? logbookCopy.formDescription(
                            selectedAccountType,
                            true,
                            values.transactionType,
                          )
                        : createSubtitle}
                    </p>
                  </>
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
                    <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg">
                      {sheetTitle}
                    </SheetTitle>
                    {isBtcWatchReconcile ? (
                      <TransactionBadge
                        type="adjustment"
                        label={logbookCopy.balanceAdjustment}
                        size="md"
                      />
                    ) : isMobile ? null : (
                      <LogbookEditTypeMenu
                        value={values.transactionType}
                        options={transactionTypeOptions}
                        onChange={handleTransactionTypeChange}
                        disabled={saving}
                        ariaLabel={typeFieldAria}
                      />
                    )}
                  </div>
                )}
              </div>
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    type="button"
                    className="captain-sheet-header-close captain-touch inline-flex size-11 shrink-0 items-center justify-center rounded-full md:hidden"
                  />
                }
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">
                  {cashBooking
                    ? logbookCopy.form.aria.closeBookingEditor
                    : logbookCopy.form.aria.closeEditor}
                </span>
              </SheetClose>
            </div>
            {isMobile && !isCreate && !isBtcWatchReconcile ? (
              <div className="mt-3 space-y-1.5">
                <p className="captain-field-label">
                  {logbookCopy.form.sections.type}
                </p>
                <LogbookEditTypeMenu
                  density="touch"
                  value={values.transactionType}
                  options={transactionTypeOptions}
                  onChange={handleTransactionTypeChange}
                  disabled={saving}
                  ariaLabel={typeFieldAria}
                />
              </div>
            ) : null}
            {!isCreate ? (
              <SheetDescription className="sr-only">
                {sheetTitle}
              </SheetDescription>
            ) : null}
          </header>

          <div className="captain-trade-body">
            <div className="captain-trade-form-scroll overflow-x-clip overflow-y-auto px-6 py-5 [scrollbar-width:thin] md:px-7 md:py-6">
              {!isCreate && editTransaction ? (
                <div className="mb-6 space-y-2">
                  <LogbookImportProvenance
                    hasImportHash={editTransaction.hasImportHash}
                    externalRef={editTransaction.externalRef}
                    labels={logbookCopy.form.provenance}
                  />
                  {isBtcWatchReconcile ? (
                    <p
                      className="captain-type-meta leading-relaxed text-muted-foreground"
                      data-testid="logbook-btc-watch-reconcile-hint"
                    >
                      {logbookCopy.balanceAdjustmentHelp}{" "}
                      <Link
                        href="/help?item=bitcoin-watch-reconcile"
                        className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
                      >
                        {logbookCopy.balanceAdjustmentHelpLink}
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}
              <LogbookTransactionFormFields
                formId={formId}
                values={values}
                touchValues={touchValues}
                saving={saving}
                isLedgerAccount={isLedgerAccount}
                isStockSplit={isStockSplit}
                isBtcExchangeOpening={isBtcExchangeOpening}
                isCreate={isCreate}
                selectedAccountType={selectedAccountType}
                walletNetwork={selectedAccount?.network}
                portfolioBase={portfolioBase}
                ledgerAmountUnit={ledgerAmountUnit}
                accountPickerOptions={accountPickerOptions}
                transactionTypeOptions={transactionTypeOptions}
                knownInstruments={knownInstruments}
                splitRepairHint={splitRepairHint}
                previewQty={preview.qty}
                applyAccountDefaults={applyAccountDefaults}
                handleTransactionTypeChange={handleTransactionTypeChange}
                handleSplitQtyChange={handleSplitQtyChange}
                handleSubmit={handleSubmit}
                lastSyncedSymbolRef={lastSyncedSymbolRef}
                currencyTouchedRef={currencyTouchedRef}
                lockedFxRate={editTransaction?.fxRate ?? null}
                btcWatchManualWarn={
                  !isBtcWatchReconcile && btcWatchConnected
                    ? logbookCopy.form.watchOnlyManualWarn
                    : null
                }
                hideNotesField={isBtcWatchReconcile}
                showInstrumentFeedUi={showInstrumentFeedUi}
                storedInstrument={storedInstrument}
                draftInstrumentSetup={instrumentSetup}
                onInstrumentSetupChange={setInstrumentSetup}
                onConfigureFeed={
                  storedInstrument && onConfigureFeed
                    ? () => onConfigureFeed(storedInstrument)
                    : undefined
                }
                onSetupDraftFeed={
                  !storedInstrument &&
                  showInstrumentFeedUi &&
                  normalizedSymbol.length > 0
                    ? () => setDraftFeedOpen(true)
                    : undefined
                }
                showTypeInForm={isCreate}
                instrumentIssueMessage={
                  instrumentIssue ? setupCopy.setupIssue(instrumentIssue) : null
                }
              />
            </div>
            {!isMobile ? (
              <aside className="captain-preview-rail captain-preview-rail--calm hidden overflow-y-auto px-4 py-8 md:block md:px-5">
                <div className="captain-preview-rail-inner space-y-5">
                  {previewCard}
                </div>
              </aside>
            ) : null}
          </div>

          {mobileImpactStrip}

          <div className="shrink-0 space-y-2 border-t border-border/30 bg-card py-5 md:py-6">
            {footerActions}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={draftFeedOpen} onOpenChange={setDraftFeedOpen}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          dismiss="drag"
          data-testid="logbook-draft-feed-sheet"
          className="captain-sheet flex w-full flex-col overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0 sm:max-w-md"
        >
          <header className="shrink-0 border-b border-border/30 px-6 py-5">
            <SheetTitle className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight">
              {setupCopy.sheetTitle}
            </SheetTitle>
            <SheetDescription className="mt-1 text-sm text-muted-foreground">
              {setupCopy.stripMissingHint}
            </SheetDescription>
          </header>
          <div className="flex-1 overflow-y-auto px-6 py-6">
            {normalizedSymbol.length > 0 ? (
              <InstrumentSetupFields
                formId={draftFeedFormId}
                displaySymbol={normalizedSymbol}
                instrumentName={values.name}
                values={instrumentSetup}
                onChange={(next) => {
                  setInstrumentSetup(next);
                  setInstrumentIssue(null);
                }}
                disabled={saving}
                showIntro={false}
              />
            ) : null}
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/30 px-6 py-4">
            <button
              type="button"
              className={BTN_OUTLINE}
              disabled={saving}
              onClick={() => setDraftFeedOpen(false)}
            >
              {setupCopy.cancel}
            </button>
            <button
              type="button"
              className={cn(BTN_GOLD, "min-w-[7rem]")}
              disabled={saving}
              onClick={() => setDraftFeedOpen(false)}
            >
              {setupCopy.stripDone}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <CaptainConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={
          cashBooking
            ? logbookCopy.form.deleteBooking.title
            : logbookCopy.form.delete.title
        }
        description={
          cashBooking
            ? logbookCopy.form.deleteBooking.description
            : logbookCopy.form.delete.description
        }
        confirmLabel={
          cashBooking
            ? logbookCopy.form.deleteBooking.confirm
            : logbookCopy.form.delete.confirm
        }
        cancelLabel={
          cashBooking
            ? logbookCopy.form.deleteBooking.cancel
            : logbookCopy.form.delete.cancel
        }
        variant="destructive"
        loading={saving}
        onConfirm={() => void handleDelete()}
      />

      <CaptainConfirmDialog
        open={duplicateDialogOpen}
        onOpenChange={(nextOpen) => {
          setDuplicateDialogOpen(nextOpen);
          if (!nextOpen) {
            setPendingCreateBody(null);
            setDuplicateMatches([]);
          }
        }}
        title={logbookCopy.form.duplicateDialog.title}
        description={
          <span className="block space-y-2 text-left">
            <span className="block">
              {cashBooking
                ? logbookCopy.form.duplicateDialog.descriptionBooking
                : logbookCopy.form.duplicateDialog.description}
            </span>
            {duplicateMatches.slice(0, 3).map((match) => (
              <span
                key={match.id}
                className="block font-mono text-xs tabular-nums text-foreground"
              >
                <FormattedNumericText
                  text={logbookCopy.form.duplicateDialog.matchLine({
                    symbol: match.symbol,
                    type: match.transactionType,
                    date: formatDate(match.transactionDate, formatLocale),
                    qty: formatQty(match.quantity, formatLocale),
                  })}
                />
                {match.hasImportHash
                  ? logbookCopy.form.toast.possibleDuplicateImported
                  : ""}
              </span>
            ))}
          </span>
        }
        confirmLabel={logbookCopy.form.duplicateDialog.confirm}
        cancelLabel={logbookCopy.form.duplicateDialog.cancel}
        loading={saving}
        onConfirm={confirmDuplicateCreate}
      />
    </>
  );
}
