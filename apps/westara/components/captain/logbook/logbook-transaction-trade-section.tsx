import { useMemo, useState } from "react";

import { InstrumentIsinSuggest } from "@/components/captain/instrument/instrument-isin-suggest";
import { IsinFieldMark } from "@/components/captain/instrument/isin-field-mark";
import { LogbookTypeControl } from "@/components/captain/logbook/logbook-edit-type-menu";
import {
  LogbookKnownInstrumentStrip,
  LogbookMissingInstrumentStrip,
} from "@/components/captain/logbook-known-instrument-strip";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { GermanNumberInput } from "@/components/ui/german-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SmartFormSection } from "@/components/ui/smart-form-section";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  isBtcWalletAccountType,
  isCashAccountType,
  isFiatLedgerAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  formatInstrumentIdsLine,
  symbolIdentifierKindHint,
} from "@/lib/captain/core/identity-shared";
import {
  parseGermanMoneyInput,
  parseGermanPriceInput,
} from "@/lib/captain/core/number-input-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { LOGBOOK_E2E } from "@/lib/captain/logbook/e2e-contract-shared";
import { applyIsinSuggestion } from "@/lib/captain/pricing/instrument-isin-suggest-shared";
import type {
  InstrumentSetupValues,
  UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import { formatBtcQuantityAsSats } from "@/lib/captain/reports/logbook-btc-opening-shared";
import {
  LOGBOOK_CURRENCY_OPTIONS,
  LOGBOOK_NAME_MAX_LENGTH,
  type LogbookFormValues,
} from "@/lib/captain/reports/logbook-form-shared";
import {
  applyLogbookSellNetProceeds,
  applyLogbookTradeMath,
  deriveLogbookSellNetProceeds,
  type LogbookSellNetErrorCode,
} from "@/lib/captain/reports/logbook-trade-math-shared";
import {
  formatLockedFxRateLabel,
  logbookTradeUsesLockedFx,
} from "@/lib/captain/reports/transaction-fx-shared";
import { cn } from "@/lib/utils";

import {
  FIELD_GRID,
  FIELD_STACK,
  INPUT_CLS,
  type LogbookBooleanRef,
  type LogbookTouchValues,
  type LogbookTransactionTypeOption,
  SELECT_CLS,
} from "./logbook-transaction-form-fields-shared";

export function LogbookTransactionTradeSection({
  formId,
  values,
  touchValues,
  saving,
  isStockSplit,
  isBtcExchangeOpening,
  isCreate,
  selectedAccountType,
  portfolioBase,
  transactionTypeOptions,
  knownInstruments,
  splitRepairHint,
  previewQty,
  handleTransactionTypeChange,
  handleSplitQtyChange,
  currencyTouchedRef,
  lockedFxRate,
  showInstrumentFeedUi,
  storedInstrument,
  draftInstrumentSetup,
  onInstrumentSetupChange,
  onConfigureFeed,
  onSetupDraftFeed,
  showTypeInForm,
  instrumentIssueMessage,
}: {
  formId: string;
  values: LogbookFormValues;
  touchValues: LogbookTouchValues;
  saving: boolean;
  isStockSplit: boolean;
  isBtcExchangeOpening: boolean;
  isCreate: boolean;
  selectedAccountType: string | null | undefined;
  portfolioBase: string;
  transactionTypeOptions: LogbookTransactionTypeOption[];
  knownInstruments: UserInstrumentRow[];
  splitRepairHint: string | null;
  previewQty: number | null;
  handleTransactionTypeChange: (next: TransactionType) => void;
  handleSplitQtyChange: (
    field: "splitFromQty" | "splitToQty",
    next: string,
  ) => void;
  currencyTouchedRef: LogbookBooleanRef;
  lockedFxRate: number | null;
  showInstrumentFeedUi: boolean;
  storedInstrument: UserInstrumentRow | null;
  draftInstrumentSetup: InstrumentSetupValues | null;
  onInstrumentSetupChange?: (next: InstrumentSetupValues) => void;
  onConfigureFeed?: () => void;
  onSetupDraftFeed?: () => void;
  showTypeInForm: boolean;
  instrumentIssueMessage: string | null;
}) {
  const logbookCopy = useLogbookCopy();

  const showLockedFx =
    !isCreate &&
    !isBtcExchangeOpening &&
    logbookTradeUsesLockedFx(values.currency, portfolioBase);
  const lockedFxLabel = showLockedFx
    ? formatLockedFxRateLabel(lockedFxRate, values.currency, portfolioBase)
    : null;

  // Equities: amount/fee/tax are native trade-currency cash. Cash multi-fiat +
  // BTC wallet / BTC exchange opening: form amount is portfolio-base total.
  const formMoneyIsPortfolioBase =
    isBtcExchangeOpening ||
    isBtcWalletAccountType(selectedAccountType) ||
    (isFiatLedgerAccountType(selectedAccountType) &&
      (values.currency || "").toUpperCase() !== portfolioBase.toUpperCase());
  const formMoneyCurrencyCode = formMoneyIsPortfolioBase
    ? portfolioBase
    : values.currency?.trim().toUpperCase() || portfolioBase;
  const priceCurrencyCode = isBtcExchangeOpening
    ? portfolioBase
    : values.currency?.trim().toUpperCase() || portfolioBase;

  // Sell net proceeds is a form helper (not stored). A typed net stays pinned
  // while the amount is the one it produced; fee/tax edits keep the net and
  // recompute the amount. Editing quantity, price or amount drops the pin and
  // the field shows amount - fee - tax again.
  const showNetProceeds =
    values.transactionType === "sell" &&
    !isStockSplit &&
    !isBtcExchangeOpening &&
    !formMoneyIsPortfolioBase;
  const [netPin, setNetPin] = useState<{
    net: string;
    amountEur: string;
    fee: string;
    tax: string;
    error: LogbookSellNetErrorCode | null;
  } | null>(null);
  const activeNetPin =
    netPin &&
    netPin.amountEur === values.amountEur &&
    netPin.fee === values.fee &&
    netPin.tax === values.tax
      ? netPin
      : null;
  const netProceedsValue = activeNetPin
    ? activeNetPin.net
    : deriveLogbookSellNetProceeds(values);

  function handleNetProceedsChange(nextNet: string) {
    const result = applyLogbookSellNetProceeds(values, nextNet);
    if (!result.ok) {
      setNetPin({
        net: nextNet,
        amountEur: values.amountEur,
        fee: values.fee,
        tax: values.tax,
        error: result.code,
      });
      return;
    }
    setNetPin({
      net: nextNet,
      amountEur: result.fields.amountEur,
      fee: values.fee,
      tax: values.tax,
      error: null,
    });
    touchValues((prev) => ({ ...prev, ...result.fields }));
  }

  function handleFeeTaxChange(field: "fee" | "tax", next: string) {
    const pinned = activeNetPin;
    if (pinned && !pinned.error && pinned.net.trim()) {
      const result = applyLogbookSellNetProceeds(
        { ...values, [field]: next },
        pinned.net,
      );
      if (result.ok) {
        setNetPin({
          ...pinned,
          amountEur: result.fields.amountEur,
          [field]: next,
        });
        touchValues((prev) => ({ ...prev, [field]: next, ...result.fields }));
        return;
      }
      setNetPin({ ...pinned, [field]: next, error: result.code });
    }
    touchValues((prev) => ({ ...prev, [field]: next }));
  }

  const netProceedsError =
    activeNetPin?.error === "invalidNetProceeds"
      ? logbookCopy.form.fields.netProceedsInvalid
      : activeNetPin?.error === "netProceedsTooLow"
        ? logbookCopy.form.fields.netProceedsTooLow
        : null;

  const symbolIdHint = useMemo(
    () => symbolIdentifierKindHint(values.symbol),
    [values.symbol],
  );

  const instrumentIdsLine = useMemo(() => {
    if (storedInstrument) {
      return formatInstrumentIdsLine({
        wkn: storedInstrument.wkn,
        isin: storedInstrument.isin,
      });
    }
    if (draftInstrumentSetup) {
      return formatInstrumentIdsLine({
        wkn: draftInstrumentSetup.wkn,
        isin: draftInstrumentSetup.isin,
      });
    }
    return null;
  }, [storedInstrument, draftInstrumentSetup]);

  const tradeTypeControl = showTypeInForm ? (
    <div className={FIELD_STACK}>
      <p className="captain-field-label">{logbookCopy.form.sections.type}</p>
      <LogbookTypeControl
        ariaLabel={
          isCashAccountType(selectedAccountType)
            ? logbookCopy.form.aria.bookingType
            : logbookCopy.form.aria.transactionType
        }
        options={transactionTypeOptions}
        value={values.transactionType}
        onChange={handleTransactionTypeChange}
        disabled={saving}
      />
    </div>
  ) : null;

  const tradeDateField = (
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
  );

  /**
   * Identity: Datum | Ticker on row 1 (both short), Name full-width on row 2.
   * BTC opening keeps date alone, then locked BTC chip.
   */
  const tradeIdentityBlock = isBtcExchangeOpening ? (
    <div className="space-y-5">
      {tradeDateField}
      <div className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/30 px-4 py-3">
        <span className="font-mono text-base font-semibold tracking-tight">
          BTC
        </span>
        <span className="text-sm text-muted-foreground">
          {logbookCopy.form.fields.btcOpeningAsset}
        </span>
      </div>
      <input
        type="hidden"
        name="symbol"
        value="BTC"
        data-testid={LOGBOOK_E2E.symbolInput}
      />
    </div>
  ) : (
    <div className="space-y-5">
      <div className={FIELD_GRID}>
        {tradeDateField}
        <div className={FIELD_STACK}>
          <Label htmlFor={`${formId}-symbol`} className="captain-field-label">
            {logbookCopy.form.fields.symbol}
          </Label>
          <Input
            id={`${formId}-symbol`}
            data-testid={LOGBOOK_E2E.symbolInput}
            value={values.symbol}
            onChange={(event) =>
              touchValues((prev) => ({
                ...prev,
                symbol: event.target.value.toUpperCase(),
              }))
            }
            list={`${formId}-symbol-suggestions`}
            maxLength={32}
            disabled={saving}
            required
            className={cn(INPUT_CLS, "font-mono uppercase")}
            aria-describedby={
              symbolIdHint || instrumentIdsLine
                ? `${formId}-symbol-id-hint`
                : undefined
            }
          />
          <datalist id={`${formId}-symbol-suggestions`}>
            {knownInstruments.map((instrument) => (
              <option
                key={instrument.symbol}
                value={instrument.symbol}
                label={`${instrument.symbol} · ${instrument.pricingTicker}`}
              />
            ))}
          </datalist>
        </div>
      </div>
      <div className={FIELD_STACK}>
        <Label htmlFor={`${formId}-name`} className="captain-field-label">
          {logbookCopy.form.fields.name}
        </Label>
        <Input
          id={`${formId}-name`}
          value={values.name}
          onChange={(event) =>
            touchValues((prev) => ({ ...prev, name: event.target.value }))
          }
          placeholder={logbookCopy.form.fields.namePlaceholder}
          maxLength={LOGBOOK_NAME_MAX_LENGTH}
          disabled={saving}
          className={INPUT_CLS}
        />
        {showInstrumentFeedUi ? (
          <div className={FIELD_GRID}>
            <div className={FIELD_STACK}>
              <Label htmlFor={`${formId}-wkn`} className="captain-field-label">
                {logbookCopy.form.fields.wkn}
              </Label>
              <Input
                id={`${formId}-wkn`}
                data-testid={LOGBOOK_E2E.wknInput}
                value={draftInstrumentSetup?.wkn ?? ""}
                onChange={(event) => {
                  if (!draftInstrumentSetup || !onInstrumentSetupChange) return;
                  onInstrumentSetupChange({
                    ...draftInstrumentSetup,
                    wkn: event.target.value.toUpperCase(),
                  });
                }}
                maxLength={6}
                disabled={saving || !onInstrumentSetupChange}
                placeholder={logbookCopy.form.fields.wknPlaceholder}
                className={cn(INPUT_CLS, "font-mono uppercase")}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                translate="no"
              />
            </div>
            <div className={FIELD_STACK}>
              <Label htmlFor={`${formId}-isin`} className="captain-field-label">
                {logbookCopy.form.fields.isin}
              </Label>
              <div className="relative">
                <Input
                  id={`${formId}-isin`}
                  data-testid={LOGBOOK_E2E.isinInput}
                  value={draftInstrumentSetup?.isin ?? ""}
                  onChange={(event) => {
                    if (!draftInstrumentSetup || !onInstrumentSetupChange)
                      return;
                    onInstrumentSetupChange({
                      ...draftInstrumentSetup,
                      isin: event.target.value.toUpperCase(),
                    });
                  }}
                  maxLength={12}
                  disabled={saving || !onInstrumentSetupChange}
                  placeholder={logbookCopy.form.fields.isinPlaceholder}
                  className={cn(
                    INPUT_CLS,
                    "font-mono uppercase",
                    parsePublishedIsin(draftInstrumentSetup?.isin) && "pr-12",
                  )}
                  spellCheck={false}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  translate="no"
                />
                <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center">
                  <IsinFieldMark
                    key={draftInstrumentSetup?.isin ?? ""}
                    isin={draftInstrumentSetup?.isin ?? ""}
                    symbol={values.symbol}
                    name={values.name}
                    wkn={draftInstrumentSetup?.wkn}
                    pricingTicker={draftInstrumentSetup?.pricingTicker}
                  />
                </span>
              </div>
              {draftInstrumentSetup && onInstrumentSetupChange ? (
                <InstrumentIsinSuggest
                  name={values.name}
                  wkn={draftInstrumentSetup.wkn}
                  listing={draftInstrumentSetup.pricingTicker}
                  symbol={values.symbol}
                  currentIsin={draftInstrumentSetup.isin}
                  disabled={saving}
                  onApply={(suggestion) =>
                    onInstrumentSetupChange(
                      applyIsinSuggestion(draftInstrumentSetup, suggestion),
                    )
                  }
                />
              ) : null}
            </div>
          </div>
        ) : instrumentIdsLine || symbolIdHint ? (
          <p
            id={`${formId}-symbol-id-hint`}
            className="captain-type-meta font-mono tracking-wide text-muted-foreground/80"
          >
            {instrumentIdsLine
              ? instrumentIdsLine
              : symbolIdHint?.kind === "wkn"
                ? logbookCopy.form.fields.symbolWknHint
                : logbookCopy.form.fields.symbolIsinHint}
          </p>
        ) : null}
      </div>
    </div>
  );

  const tradeFinancialsBlock = isStockSplit ? (
    <div className="space-y-4">
      {splitRepairHint ? (
        <p className="text-sm text-amber-800 dark:text-amber-200">
          {splitRepairHint}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {logbookCopy.form.split.intro}
      </p>
      <div className={FIELD_GRID}>
        <div className={FIELD_STACK}>
          <Label
            htmlFor={`${formId}-split-from`}
            className="captain-field-label"
          >
            {logbookCopy.form.fields.sharesBefore}
          </Label>
          <GermanNumberInput
            id={`${formId}-split-from`}
            value={values.splitFromQty}
            onChange={(next) => handleSplitQtyChange("splitFromQty", next)}
            maxFractionDigits={8}
            trimTrailingZeros
            grouping={false}
            disabled={saving}
            required
            placeholder={logbookCopy.form.split.placeholderBefore}
            className={cn(INPUT_CLS, "text-base")}
          />
        </div>
        <div className={FIELD_STACK}>
          <Label htmlFor={`${formId}-split-to`} className="captain-field-label">
            {logbookCopy.form.fields.sharesAfter}
          </Label>
          <GermanNumberInput
            id={`${formId}-split-to`}
            value={values.splitToQty}
            onChange={(next) => handleSplitQtyChange("splitToQty", next)}
            maxFractionDigits={8}
            trimTrailingZeros
            grouping={false}
            disabled={saving}
            required
            placeholder={logbookCopy.form.split.placeholderAfter}
            className={cn(INPUT_CLS, "text-base")}
          />
        </div>
      </div>
    </div>
  ) : (
    <div className="space-y-5">
      <div className={FIELD_GRID}>
        <div className={FIELD_STACK}>
          <Label htmlFor={`${formId}-quantity`} className="captain-field-label">
            {isBtcExchangeOpening
              ? logbookCopy.form.btcOpening.quantity
              : logbookCopy.form.fields.quantity}
          </Label>
          <div className="relative">
            <GermanNumberInput
              id={`${formId}-quantity`}
              aria-describedby={
                isBtcExchangeOpening
                  ? `${formId}-btc-opening-hint ${formId}-btc-sats-hint`
                  : undefined
              }
              value={values.quantity}
              onChange={(nextQuantity) => {
                touchValues((prev) => ({
                  ...prev,
                  ...applyLogbookTradeMath(prev, "quantity", {
                    quantity: nextQuantity,
                  }),
                }));
              }}
              maxFractionDigits={8}
              trimTrailingZeros
              grouping={false}
              disabled={saving}
              required
              placeholder={isBtcExchangeOpening ? "1,5" : undefined}
              className={cn(
                INPUT_CLS,
                "text-base",
                isBtcExchangeOpening && "pr-14",
              )}
            />
            {isBtcExchangeOpening ? (
              <span
                className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-mono text-sm text-muted-foreground"
                aria-hidden
              >
                BTC
              </span>
            ) : null}
          </div>
          {isBtcExchangeOpening && formatBtcQuantityAsSats(previewQty) ? (
            <p
              id={`${formId}-btc-sats-hint`}
              className="captain-type-meta text-muted-foreground/70"
            >
              ≈ {formatBtcQuantityAsSats(previewQty)}
            </p>
          ) : null}
        </div>
        {!isBtcExchangeOpening ? (
          <div className={FIELD_STACK}>
            <Label
              htmlFor={`${formId}-currency`}
              className="captain-field-label"
            >
              {logbookCopy.form.fields.currency}
            </Label>
            <select
              id={`${formId}-currency`}
              value={values.currency}
              onChange={(event) => {
                currencyTouchedRef.current = true;
                touchValues((prev) => ({
                  ...prev,
                  currency: event.target.value,
                }));
              }}
              disabled={saving}
              className={cn(SELECT_CLS, "text-base")}
            >
              {LOGBOOK_CURRENCY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <MoneyAmountField
          id={`${formId}-price`}
          label={
            isBtcExchangeOpening
              ? logbookCopy.form.btcOpening.price(portfolioBase)
              : logbookCopy.form.fields.price
          }
          currencyCode={priceCurrencyCode}
          currencySymbol={moneyCurrencySymbol(priceCurrencyCode)}
          showCurrencyInLabel={false}
          labelClassName="captain-field-label"
          value={values.price}
          onChange={(nextPrice) =>
            touchValues((prev) => ({
              ...prev,
              ...applyLogbookTradeMath(prev, "price", {
                price: nextPrice,
              }),
            }))
          }
          maxFractionDigits={6}
          minFractionDigits={0}
          trimTrailingZeros
          parseValue={parseGermanPriceInput}
          placeholder={isBtcExchangeOpening ? "40.000,00" : "0,00"}
          disabled={saving}
        />
        <div className={FIELD_STACK}>
          <MoneyAmountField
            id={`${formId}-amount`}
            label={
              isBtcExchangeOpening
                ? logbookCopy.form.btcOpening.total(portfolioBase)
                : logbookCopy.form.fields.amount
            }
            currencyCode={formMoneyCurrencyCode}
            currencySymbol={moneyCurrencySymbol(formMoneyCurrencyCode)}
            showCurrencyInLabel={false}
            labelClassName="captain-field-label"
            value={values.amountEur}
            onChange={(nextAmount) =>
              touchValues((prev) => ({
                ...prev,
                ...applyLogbookTradeMath(prev, "amount", {
                  amountEur: nextAmount,
                }),
              }))
            }
            disabled={saving}
            required
            placeholder={isBtcExchangeOpening ? "60.000,00" : undefined}
            aria-describedby={
              isBtcExchangeOpening
                ? `${formId}-btc-opening-hint`
                : showLockedFx ||
                    logbookTradeUsesLockedFx(values.currency, portfolioBase)
                  ? `${formId}-amount-fx-hint`
                  : undefined
            }
          />
          {logbookTradeUsesLockedFx(values.currency, portfolioBase) &&
          !isBtcExchangeOpening ? (
            <p
              id={`${formId}-amount-fx-hint`}
              className="captain-type-meta text-muted-foreground"
            >
              {lockedFxLabel
                ? logbookCopy.form.fields.fxLocked(lockedFxLabel)
                : logbookCopy.form.fields.amountNativeHint}
            </p>
          ) : null}
        </div>
        {isBtcExchangeOpening ? (
          <p
            id={`${formId}-btc-opening-hint`}
            className="captain-type-meta text-muted-foreground/70 md:col-span-2"
          >
            {logbookCopy.form.btcOpening.hint(portfolioBase)}
          </p>
        ) : null}
        <MoneyAmountField
          id={`${formId}-fee`}
          label={logbookCopy.form.fields.fee}
          currencyCode={formMoneyCurrencyCode}
          currencySymbol={moneyCurrencySymbol(formMoneyCurrencyCode)}
          showCurrencyInLabel={false}
          labelClassName="captain-field-label"
          value={values.fee}
          onChange={(nextFee) => handleFeeTaxChange("fee", nextFee)}
          placeholder={logbookCopy.form.ledger.zeroPlaceholder}
          disabled={saving}
        />
        <MoneyAmountField
          id={`${formId}-tax`}
          label={logbookCopy.form.fields.tax}
          currencyCode={formMoneyCurrencyCode}
          currencySymbol={moneyCurrencySymbol(formMoneyCurrencyCode)}
          showCurrencyInLabel={false}
          labelClassName="captain-field-label"
          value={values.tax}
          onChange={(nextTax) => handleFeeTaxChange("tax", nextTax)}
          placeholder={logbookCopy.form.ledger.zeroPlaceholder}
          disabled={saving}
        />
        {showNetProceeds ? (
          <div className={FIELD_STACK}>
            <MoneyAmountField
              id={`${formId}-net-proceeds`}
              data-testid="logbook-sell-net-proceeds"
              label={logbookCopy.form.fields.netProceeds}
              currencyCode={formMoneyCurrencyCode}
              currencySymbol={moneyCurrencySymbol(formMoneyCurrencyCode)}
              showCurrencyInLabel={false}
              labelClassName="captain-field-label"
              value={netProceedsValue}
              onChange={handleNetProceedsChange}
              parseValue={parseGermanMoneyInput}
              placeholder={logbookCopy.form.ledger.zeroPlaceholder}
              disabled={saving}
              aria-invalid={netProceedsError ? true : undefined}
              aria-describedby={
                netProceedsError
                  ? `${formId}-net-proceeds-error`
                  : `${formId}-net-proceeds-hint`
              }
            />
            {netProceedsError ? (
              <p
                id={`${formId}-net-proceeds-error`}
                role="alert"
                className="captain-type-meta text-destructive"
              >
                {netProceedsError}
              </p>
            ) : (
              <p
                id={`${formId}-net-proceeds-hint`}
                className="captain-type-meta text-muted-foreground"
              >
                {logbookCopy.form.fields.netProceedsHint}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Handel — core trade data first (import-shaped) */}
      <SmartFormSection
        title={logbookCopy.form.sections.trade}
        variant="minimal"
      >
        {tradeTypeControl}

        {tradeIdentityBlock}

        {tradeFinancialsBlock}
      </SmartFormSection>

      {showInstrumentFeedUi && values.symbol.trim().length > 0 ? (
        <SmartFormSection
          title={logbookCopy.form.sections.priceListing}
          variant="minimal"
        >
          {storedInstrument ? (
            <LogbookKnownInstrumentStrip
              instrument={storedInstrument}
              onConfigureFeed={onConfigureFeed}
              disabled={saving}
            />
          ) : onSetupDraftFeed ? (
            <LogbookMissingInstrumentStrip
              isin={draftInstrumentSetup?.isin}
              wkn={draftInstrumentSetup?.wkn}
              pricingTicker={draftInstrumentSetup?.pricingTicker}
              onSetup={onSetupDraftFeed}
              disabled={saving}
            />
          ) : null}
          {instrumentIssueMessage ? (
            <p
              role="alert"
              data-testid="logbook-instrument-issue"
              className="mt-3 text-sm leading-relaxed text-amber-800 dark:text-amber-200"
            >
              {instrumentIssueMessage}
            </p>
          ) : null}
        </SmartFormSection>
      ) : null}
    </>
  );
}
