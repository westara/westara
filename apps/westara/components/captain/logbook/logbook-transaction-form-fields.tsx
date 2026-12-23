"use client";

import type { LucideIcon } from "lucide-react";
import type { FormEvent, MutableRefObject, SetStateAction } from "react";
import { useState } from "react";

import {
  AccountPicker,
  type AccountPickerOption,
} from "@/components/captain/account-picker";
import { LogbookTypeControl } from "@/components/captain/logbook/logbook-edit-type-menu";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { GermanNumberInput } from "@/components/ui/german-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SmartFormSection } from "@/components/ui/smart-form-section";
import { Textarea } from "@/components/ui/textarea";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { cashLedgerNeedsBaseAmountField } from "@/lib/captain/accounts/account-currency-shared";
import {
  isBtcWalletAccountType,
  isCashAccountType,
  isFiatLedgerAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import type {
  InstrumentSetupValues,
  UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import {
  LOGBOOK_NAME_MAX_LENGTH,
  type LogbookFormValues,
  normalizeLedgerSubmitValues,
  parseLogbookQuantity,
} from "@/lib/captain/reports/logbook-form-shared";
import { cn } from "@/lib/utils";
import { LogbookTransactionAssignmentSection } from "./logbook-transaction-assignment-section";
import {
  FIELD_STACK,
  INPUT_CLS,
} from "./logbook-transaction-form-fields-shared";
import { OptionalDetailsSection } from "./logbook-transaction-optional-details";
import { LogbookTransactionOptionalSection } from "./logbook-transaction-optional-section";
import { LogbookTransactionTradeSection } from "./logbook-transaction-trade-section";

export type LogbookTransactionFormFieldsProps = {
  formId: string;
  values: LogbookFormValues;
  touchValues: (action: SetStateAction<LogbookFormValues>) => void;
  saving: boolean;
  isLedgerAccount: boolean;
  isStockSplit: boolean;
  isBtcExchangeOpening: boolean;
  isCreate: boolean;
  selectedAccountType: string | null | undefined;
  /** `btc_wallet` chain. Blank is SHA-256. */
  walletNetwork?: string | null;
  portfolioBase: string;
  ledgerAmountUnit: string;
  accountPickerOptions: AccountPickerOption[];
  transactionTypeOptions: {
    value: string;
    label: string;
    icon?: LucideIcon;
  }[];
  knownInstruments: UserInstrumentRow[];
  splitRepairHint: string | null;
  previewQty: number | null;
  applyAccountDefaults: (
    accountId: string,
    options?: { force?: boolean },
  ) => void;
  handleTransactionTypeChange: (next: TransactionType) => void;
  handleSplitQtyChange: (
    field: "splitFromQty" | "splitToQty",
    next: string,
  ) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void;
  lastSyncedSymbolRef: MutableRefObject<string>;
  currencyTouchedRef: MutableRefObject<boolean>;
  /** Locked historical FX from the row being edited (not live). */
  lockedFxRate?: number | null;
  /**
   * Soft warn when account has live watch-only — manual rows don't own open qty.
   */
  btcWatchManualWarn?: string | null;
  /** Hide the notes field (watch-only UTXO plug — copy is in the sheet). */
  hideNotesField?: boolean;
  /**
   * Equity / non-ledger: show price-listing strip under Symbol / Name.
   * Known → open feed sheet; unknown → draft listing + ISIN/WKN for this trade.
   */
  showInstrumentFeedUi?: boolean;
  storedInstrument?: UserInstrumentRow | null;
  /** Draft listing/IDs for this trade (stored or new symbol). */
  draftInstrumentSetup?: InstrumentSetupValues | null;
  onInstrumentSetupChange?: (next: InstrumentSetupValues) => void;
  onConfigureFeed?: () => void;
  onSetupDraftFeed?: () => void;
  /**
   * When false, type is edited in the sheet header (edit mode).
   * Create keeps the type field in the form. Long lists use the touch menu.
   */
  showTypeInForm?: boolean;
  /** Instrument attach validation — shown near Kurs-Listing (not only toast). */
  instrumentIssueMessage?: string | null;
};

export function LogbookTransactionFormFields(
  props: LogbookTransactionFormFieldsProps,
) {
  const logbookCopy = useLogbookCopy();

  const {
    formId,
    values,
    touchValues,
    saving,
    isLedgerAccount,
    isStockSplit,
    isBtcExchangeOpening,
    isCreate,
    selectedAccountType,
    walletNetwork,
    portfolioBase,
    ledgerAmountUnit,
    accountPickerOptions,
    transactionTypeOptions,
    knownInstruments,
    splitRepairHint,
    previewQty,
    applyAccountDefaults,
    handleTransactionTypeChange,
    handleSplitQtyChange,
    handleSubmit,
    lastSyncedSymbolRef,
    currencyTouchedRef,
    lockedFxRate = null,
    btcWatchManualWarn = null,
    hideNotesField = false,
    showInstrumentFeedUi = false,
    storedInstrument = null,
    draftInstrumentSetup = null,
    onInstrumentSetupChange,
    onConfigureFeed,
    onSetupDraftFeed,
    showTypeInForm = true,
    instrumentIssueMessage = null,
  } = props;

  const hasOptionalContent = isLedgerAccount
    ? values.name.trim().length > 0 || values.notes.trim().length > 0
    : values.exchange.trim().length > 0 || values.notes.trim().length > 0;
  /** Ledger: collapse until title/notes exist. Trades: create or filled → open. */
  const [optionalDetailsOpen, setOptionalDetailsOpen] = useState(() =>
    isLedgerAccount ? hasOptionalContent : isCreate || hasOptionalContent,
  );

  const ledgerFormFields = (
    <form
      id={formId}
      className="captain-trade-form"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <SmartFormSection
        title={logbookCopy.form.sections.account}
        variant="minimal"
      >
        <AccountPicker
          id={`${formId}-account`}
          accounts={accountPickerOptions}
          value={values.accountId}
          hideLabel
          onChange={(accountId) => {
            lastSyncedSymbolRef.current = "";
            applyAccountDefaults(accountId, { force: isCreate });
          }}
          disabled={saving}
          layout="auto"
          cardTone="light"
        />
        {btcWatchManualWarn ? (
          <p
            role="status"
            className="rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2.5 captain-type-meta leading-relaxed text-amber-900 dark:text-amber-100/90"
          >
            {btcWatchManualWarn}
          </p>
        ) : null}
      </SmartFormSection>

      {showTypeInForm ? (
        <SmartFormSection
          title={logbookCopy.form.sections.type}
          variant="minimal"
        >
          <LogbookTypeControl
            ariaLabel={
              isFiatLedgerAccountType(selectedAccountType)
                ? logbookCopy.form.aria.bookingType
                : logbookCopy.form.aria.transactionType
            }
            options={transactionTypeOptions}
            value={values.transactionType}
            onChange={(next) =>
              touchValues((prev) => ({
                ...prev,
                transactionType: next,
              }))
            }
            disabled={saving}
          />
        </SmartFormSection>
      ) : null}

      <SmartFormSection variant="minimal">
        <div className="space-y-5">
          <div className={FIELD_STACK}>
            <Label htmlFor={`${formId}-date`} className="captain-field-label">
              {logbookCopy.form.fields.date}
            </Label>
            <LocaleDateInput
              id={`${formId}-date`}
              aria-label={logbookCopy.form.fields.dateAria}
              value={values.transactionDate}
              onChange={(transactionDate) =>
                touchValues((prev) => ({
                  ...prev,
                  transactionDate,
                }))
              }
              disabled={saving}
              required
              className={INPUT_CLS}
            />
          </div>
          <div className={FIELD_STACK}>
            <Label
              htmlFor={`${formId}-quantity`}
              className="captain-field-label"
            >
              {logbookCopy.ledgerQuantityFieldLabel(
                selectedAccountType,
                values.currency,
                walletNetwork,
              )}
            </Label>
            <div className="relative">
              <GermanNumberInput
                id={`${formId}-quantity`}
                value={values.quantity}
                onChange={(nextQuantity) => {
                  touchValues((prev) =>
                    normalizeLedgerSubmitValues(
                      { ...prev, quantity: nextQuantity },
                      selectedAccountType,
                      portfolioBase,
                      walletNetwork,
                    ),
                  );
                }}
                allowNegative={
                  isCashAccountType(selectedAccountType) &&
                  values.transactionType === "opening_balance"
                }
                parseValue={(value) =>
                  parseLogbookQuantity(value, selectedAccountType)
                }
                maxFractionDigits={
                  isFiatLedgerAccountType(selectedAccountType) ? 2 : 8
                }
                trimTrailingZeros
                grouping={false}
                disabled={saving}
                required
                className={cn(INPUT_CLS, "pr-14 text-base")}
              />
              <span
                className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-mono text-sm text-muted-foreground"
                aria-hidden
              >
                {ledgerAmountUnit}
              </span>
            </div>
          </div>
          {cashLedgerNeedsBaseAmountField(
            selectedAccountType,
            values.currency,
            portfolioBase,
          ) ? (
            <div className={FIELD_STACK}>
              <MoneyAmountField
                id={`${formId}-ledger-base-value`}
                aria-label={logbookCopy.ledgerBaseValueLabel(portfolioBase)}
                aria-describedby={`${formId}-ledger-base-value-hint`}
                label={logbookCopy.ledgerBaseValueLabel(portfolioBase)}
                currencyCode={portfolioBase}
                currencySymbol={moneyCurrencySymbol(portfolioBase)}
                showCurrencyInLabel={false}
                labelClassName="captain-field-label"
                value={values.amountEur}
                onChange={(nextAmount) =>
                  touchValues((prev) => ({
                    ...prev,
                    amountEur: nextAmount,
                    // Ledger never uses unit price; keep preview free of stale quotes.
                    price: "",
                  }))
                }
                disabled={saving}
                placeholder={
                  isBtcWalletAccountType(selectedAccountType)
                    ? logbookCopy.form.ledger.totalPaidPlaceholder
                    : logbookCopy.form.ledger.zeroPlaceholder
                }
              />
              <p
                id={`${formId}-ledger-base-value-hint`}
                className="captain-type-meta leading-snug text-muted-foreground/70"
              >
                {logbookCopy.ledgerBaseValueHint(
                  selectedAccountType,
                  portfolioBase,
                  walletNetwork,
                )}
              </p>
            </div>
          ) : null}
        </div>
      </SmartFormSection>
      <OptionalDetailsSection
        open={optionalDetailsOpen}
        onOpenChange={setOptionalDetailsOpen}
        summary={logbookCopy.form.sections.moreDetails}
      >
        <div className={FIELD_STACK}>
          <Label htmlFor={`${formId}-title`} className="captain-field-label">
            {logbookCopy.form.fields.title}
          </Label>
          <Input
            id={`${formId}-title`}
            value={values.name}
            onChange={(event) =>
              touchValues((prev) => ({ ...prev, name: event.target.value }))
            }
            placeholder={logbookCopy.form.fields.titlePlaceholder}
            maxLength={LOGBOOK_NAME_MAX_LENGTH}
            disabled={saving}
            className={INPUT_CLS}
          />
        </div>
        {!hideNotesField ? (
          <div className={FIELD_STACK}>
            <Label htmlFor={`${formId}-notes`} className="captain-field-label">
              {logbookCopy.form.fields.notes}
            </Label>
            <Textarea
              id={`${formId}-notes`}
              value={values.notes}
              onChange={(event) =>
                touchValues((prev) => ({ ...prev, notes: event.target.value }))
              }
              placeholder={logbookCopy.form.fields.optional}
              maxLength={500}
              disabled={saving}
              className="captain-textarea min-h-[5.5rem] resize-none px-4 py-3"
            />
          </div>
        ) : null}
      </OptionalDetailsSection>
    </form>
  );

  const tradeFormFields = (
    <form
      id={formId}
      className="captain-trade-form"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <LogbookTransactionTradeSection
        formId={formId}
        values={values}
        touchValues={touchValues}
        saving={saving}
        isStockSplit={isStockSplit}
        isBtcExchangeOpening={isBtcExchangeOpening}
        isCreate={isCreate}
        selectedAccountType={selectedAccountType}
        portfolioBase={portfolioBase}
        transactionTypeOptions={transactionTypeOptions}
        knownInstruments={knownInstruments}
        splitRepairHint={splitRepairHint}
        previewQty={previewQty}
        handleTransactionTypeChange={handleTransactionTypeChange}
        handleSplitQtyChange={handleSplitQtyChange}
        currencyTouchedRef={currencyTouchedRef}
        lockedFxRate={lockedFxRate}
        showInstrumentFeedUi={showInstrumentFeedUi}
        storedInstrument={storedInstrument}
        draftInstrumentSetup={draftInstrumentSetup}
        onInstrumentSetupChange={onInstrumentSetupChange}
        onConfigureFeed={onConfigureFeed}
        onSetupDraftFeed={onSetupDraftFeed}
        showTypeInForm={showTypeInForm}
        instrumentIssueMessage={instrumentIssueMessage}
      />

      {/* 2. Zuordnung — account / settings */}
      <LogbookTransactionAssignmentSection
        formId={formId}
        values={values}
        saving={saving}
        isCreate={isCreate}
        accountPickerOptions={accountPickerOptions}
        applyAccountDefaults={applyAccountDefaults}
        lastSyncedSymbolRef={lastSyncedSymbolRef}
        btcWatchManualWarn={btcWatchManualWarn}
      />

      {/* 3. Optional — Börse / Notizen, collapsed on quiet edits */}
      <LogbookTransactionOptionalSection
        formId={formId}
        values={values}
        touchValues={touchValues}
        saving={saving}
        isStockSplit={isStockSplit}
        hideNotesField={hideNotesField}
        selectedAccountType={selectedAccountType}
        open={optionalDetailsOpen}
        onOpenChange={setOptionalDetailsOpen}
      />
    </form>
  );

  return isLedgerAccount ? ledgerFormFields : tradeFormFields;
}
