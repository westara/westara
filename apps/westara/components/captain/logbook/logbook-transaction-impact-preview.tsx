"use client";

import type { ReactNode } from "react";

function previewAccountTitle(
  accountName: string | null | undefined,
  displayName: (name: string) => string,
  fallback: string,
): string {
  if (!accountName) return fallback;
  return displayName(accountName);
}

import { useMemo } from "react";

import { LogbookRealizedPnlDisplay } from "@/components/captain/logbook-realized-pnl";
import { AmountDisplay } from "@/components/ui/amount-display";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { PreviewCard } from "@/components/ui/preview-card";
import { TransactionBadge } from "@/components/ui/transaction-badge";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { cashLedgerNeedsBaseAmountField } from "@/lib/captain/accounts/account-currency-shared";
import { btcWalletLedgerSymbol } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  formatLedgerBtcUnitPricePreview,
  isBtcWalletAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  formatDate,
  formatMoney,
  formatQty,
  formatUnitPrice,
} from "@/lib/captain/core/formatters";
import type { TransactionType } from "@/lib/captain/core/types";
import { formatBtcOpeningPreviewRows } from "@/lib/captain/reports/logbook-btc-opening-shared";
import type { LogbookRealizedPreview } from "@/lib/captain/reports/logbook-realized-shared";
import type { LogbookTradePreview } from "@/lib/captain/reports/logbook-trade-preview-shared";
import { buildLogbookFxSettlementPreview } from "@/lib/captain/reports/transaction-fx-shared";

export type LogbookTransactionImpactPreviewProps = {
  preview: LogbookTradePreview;
  transactionType: TransactionType | string;
  currency: string;
  portfolioBase: string;
  normalizedSymbol: string;
  accountName: string | null | undefined;
  accountType: string | null | undefined;
  isLedgerAccount: boolean;
  isStockSplit: boolean;
  isBtcExchangeOpening: boolean;
  isRealizedExit: boolean;
  realizedPreview: LogbookRealizedPreview | null;
  positionEventsLoading: boolean;
  positionEventsError: boolean;
  transactionDate: string;
  ledgerQuantityFieldLabel: string;
  ledgerBaseValueLabel: string;
  /** `btc_wallet` chain. Blank stays SHA-256 / BTC. */
  network?: string | null;
  /** Locked historical FX when editing a non-base trade (native → base). */
  lockedFxRate?: number | null;
};

function opticalMoney(text: string) {
  return <FormattedAmount text={text} />;
}

function ledgerPreviewUnit(
  accountType: string | null | undefined,
  network?: string | null,
): string {
  const booked = btcWalletLedgerSymbol(accountType, network);
  return booked === "BTCB2" ? "Bitcoin XBT" : "BTC";
}

function formatLedgerPreviewAmount(
  amount: number | null,
  accountType: string | null | undefined,
  currency: string,
  formatLocale: string,
  network?: string | null,
): ReactNode {
  if (amount == null) return "—";
  if (isBtcWalletAccountType(accountType)) {
    return (
      <>
        <FormattedAmount text={formatQty(amount, formatLocale)} />{" "}
        {ledgerPreviewUnit(accountType, network)}
      </>
    );
  }
  return opticalMoney(formatMoney(amount, currency, true, formatLocale));
}

function realizedPreviewValue(
  realizedPreview: LogbookRealizedPreview | null,
  positionEventsLoading: boolean,
  positionEventsError: boolean,
  fields: {
    realizedPnlHint: string;
    realizedUnavailable: string;
    realizedLoadError: string;
    realizedClippedHint: string;
    realizedBasisUnknown: string;
    realizedCurrencyDeferred: string;
    realizedNoLotsAsOfDate: string;
  },
  formatLocale: string,
): ReactNode {
  if (positionEventsLoading) {
    return (
      <span className="block w-full text-right text-base tabular-nums text-muted-foreground">
        …
      </span>
    );
  }
  if (positionEventsError) {
    return (
      <span
        className="block w-full max-w-[11rem] text-right text-sm leading-snug text-muted-foreground"
        title={fields.realizedLoadError}
      >
        {fields.realizedLoadError}
      </span>
    );
  }
  if (realizedPreview?.status === "currency_deferred") {
    return (
      <span
        className="block w-full max-w-[11rem] text-right text-sm leading-snug text-muted-foreground"
        title={fields.realizedCurrencyDeferred}
      >
        {fields.realizedCurrencyDeferred}
      </span>
    );
  }
  if (realizedPreview?.realized != null) {
    return (
      <span className="flex w-full min-w-[7.5rem] flex-col items-end gap-0.5 text-right">
        <LogbookRealizedPnlDisplay
          realized={realizedPreview.realized}
          size="md"
          align="right"
          showPct
          pctLayout="stack"
          formatLocale={formatLocale}
          className="justify-end"
        />
        {realizedPreview.clipped ? (
          <span
            className="max-w-[11rem] text-right text-xs font-normal leading-snug text-muted-foreground"
            title={fields.realizedClippedHint}
          >
            {fields.realizedClippedHint}
          </span>
        ) : null}
      </span>
    );
  }
  if (realizedPreview?.status === "basis_unknown") {
    return (
      <span
        className="block w-full max-w-[11rem] text-right text-sm leading-snug text-muted-foreground"
        title={fields.realizedBasisUnknown}
      >
        {fields.realizedBasisUnknown}
      </span>
    );
  }
  if (realizedPreview?.status === "no_lots_as_of_date") {
    return (
      <span
        className="block w-full max-w-[11rem] text-right text-sm leading-snug text-muted-foreground"
        title={fields.realizedNoLotsAsOfDate}
      >
        {fields.realizedNoLotsAsOfDate}
      </span>
    );
  }
  return (
    <span
      className="block w-full text-right text-sm text-muted-foreground"
      title={fields.realizedPnlHint}
    >
      {fields.realizedUnavailable}
    </span>
  );
}

function useImpactPreviewChrome(props: LogbookTransactionImpactPreviewProps) {
  const logbookCopy = useLogbookCopy();
  const formatLocale = useFormatLocale();
  const {
    preview,
    currency,
    portfolioBase,
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
    isBtcExchangeOpening,
    lockedFxRate = null,
  } = props;

  const fxSettlement = useMemo(
    () =>
      buildLogbookFxSettlementPreview({
        currency,
        portfolioBase,
        estAmount: preview.estAmount,
        fee: preview.fee,
        tax: preview.tax,
        cashImpact: preview.cashImpact,
        fxRate: lockedFxRate,
      }),
    [currency, portfolioBase, preview, lockedFxRate],
  );

  const previewTotalRows = useMemo((): {
    label: string;
    value: ReactNode;
    changeKey: string;
    emphasize?: boolean;
  }[] => {
    const amountLabel = isRealizedExit
      ? logbookCopy.form.fields.tradeValue
      : logbookCopy.form.fields.amount;

    const rows: {
      label: string;
      value: ReactNode;
      changeKey: string;
      emphasize?: boolean;
    }[] = [
      {
        label: amountLabel,
        changeKey: `amount-${preview.estAmount ?? "empty"}`,
        value:
          preview.estAmount != null
            ? opticalMoney(
                formatMoney(preview.estAmount, currency, true, formatLocale),
              )
            : "—",
        emphasize: !isRealizedExit && !fxSettlement.applies,
      },
    ];

    if (preview.fee > 0) {
      rows.push({
        label: logbookCopy.form.fields.fee,
        changeKey: `fee-${preview.fee}`,
        value: opticalMoney(
          formatMoney(preview.fee, currency, true, formatLocale),
        ),
      });
    }

    if (preview.tax > 0) {
      rows.push({
        label: logbookCopy.form.fields.tax,
        changeKey: `tax-${preview.tax}`,
        value: opticalMoney(
          formatMoney(preview.tax, currency, true, formatLocale),
        ),
      });
    }

    rows.push({
      label: logbookCopy.form.fields.netCash,
      changeKey: `cash-${preview.cashImpact ?? "empty"}`,
      value:
        preview.cashImpact != null ? (
          // Decision on the md+ rail — 14px floor. Phone strip uses size lg.
          <AmountDisplay
            value={preview.cashImpact}
            currency={currency}
            size="md"
            className="text-sm font-semibold"
          />
        ) : (
          "—"
        ),
      emphasize: !isRealizedExit && !fxSettlement.applies,
    });

    if (fxSettlement.applies && fxSettlement.fxRateLabel) {
      rows.push({
        label: logbookCopy.form.fields.fxRate,
        changeKey: `fx-${fxSettlement.fxRateLabel}`,
        value: (
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedNumericText text={fxSettlement.fxRateLabel} />
          </span>
        ),
      });
    }

    if (fxSettlement.applies && fxSettlement.cashImpactBase != null) {
      rows.push({
        label: logbookCopy.form.fields.netCashBase(portfolioBase),
        changeKey: `cash-base-${fxSettlement.cashImpactBase}`,
        value: (
          // Decision on the md+ rail — portfolio-base net cash, 14px floor.
          <AmountDisplay
            value={fxSettlement.cashImpactBase}
            currency={portfolioBase}
            size="md"
            className="text-sm font-semibold"
          />
        ),
        emphasize: !isRealizedExit,
      });
    }

    if (isRealizedExit) {
      const realizedKey =
        realizedPreview?.realized != null
          ? `realized-${realizedPreview.realized.netEur}-${realizedPreview.status}`
          : positionEventsLoading
            ? "realized-loading"
            : positionEventsError
              ? "realized-error"
              : `realized-${realizedPreview?.status ?? "empty"}`;
      rows.push({
        label: logbookCopy.form.fields.realizedPnl,
        changeKey: realizedKey,
        value: realizedPreviewValue(
          realizedPreview,
          positionEventsLoading,
          positionEventsError,
          logbookCopy.form.fields,
          formatLocale,
        ),
        emphasize: true,
      });
    }

    return rows;
  }, [
    preview,
    currency,
    portfolioBase,
    formatLocale,
    logbookCopy,
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
    fxSettlement,
  ]);

  const previewFooter = useMemo(() => {
    if (isBtcExchangeOpening) {
      return {
        text: logbookCopy.form.btcOpening.previewFooter,
        variant: "default" as const,
      };
    }
    if (!fxSettlement.applies) return null;
    if (fxSettlement.fxRate != null) {
      return {
        text: logbookCopy.form.footer.convertedOnSaveWithRate,
        variant: "default" as const,
      };
    }
    return {
      text: logbookCopy.form.footer.convertedOnSave(portfolioBase),
      variant: "default" as const,
    };
  }, [isBtcExchangeOpening, portfolioBase, fxSettlement, logbookCopy]);

  const btcOpeningPreview = useMemo(
    () =>
      formatBtcOpeningPreviewRows({
        quantity: preview.qty,
        price: preview.price,
        total: preview.estAmount,
        baseCurrency: portfolioBase,
        formatLocale,
      }),
    [preview, portfolioBase, formatLocale],
  );

  return {
    logbookCopy,
    formatLocale,
    previewTotalRows,
    previewFooter,
    btcOpeningPreview,
    fxSettlement,
  };
}

/** Desktop impact card for the form sheet preview rail. */
export function LogbookTransactionImpactPreviewCard(
  props: LogbookTransactionImpactPreviewProps,
) {
  const {
    preview,
    transactionType,
    currency,
    portfolioBase,
    normalizedSymbol,
    accountName,
    accountType,
    isLedgerAccount,
    isStockSplit,
    isBtcExchangeOpening,
    transactionDate,
    ledgerQuantityFieldLabel,
    ledgerBaseValueLabel,
    network,
  } = props;

  const {
    logbookCopy,
    formatLocale,
    previewTotalRows,
    previewFooter,
    btcOpeningPreview,
  } = useImpactPreviewChrome(props);

  if (isLedgerAccount) {
    const isBtcWallet = isBtcWalletAccountType(accountType);
    const unitPricePreview = isBtcWallet
      ? formatLedgerBtcUnitPricePreview({
          btcAmount: preview.qty,
          fiatTotal: preview.estAmount,
          baseCurrency: portfolioBase,
          formatLocale,
        })
      : null;

    return (
      <PreviewCard
        variant="impact"
        title={logbookCopy.form.preview.summary}
        floating={false}
        className="captain-preview-card--calm p-5"
        hero={
          <div className="space-y-2">
            <p className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight">
              {previewAccountTitle(
                accountName,
                logbookCopy.accountDisplayName,
                "—",
              )}
            </p>
            <TransactionBadge
              type={transactionType}
              label={logbookCopy.typeFilterLabel(transactionType)}
              size="sm"
            />
          </div>
        }
        rows={[
          {
            label: ledgerQuantityFieldLabel,
            changeKey: `ledger-qty-${preview.qty ?? "empty"}`,
            value:
              preview.qty != null
                ? formatLedgerPreviewAmount(
                    preview.qty,
                    accountType,
                    currency,
                    formatLocale,
                    network,
                  )
                : "—",
          },
          {
            label: ledgerBaseValueLabel,
            changeKey: `ledger-base-${preview.estAmount ?? "empty"}`,
            value:
              preview.estAmount != null
                ? opticalMoney(
                    formatMoney(
                      preview.estAmount,
                      portfolioBase,
                      true,
                      formatLocale,
                    ),
                  )
                : "—",
          },
          ...(unitPricePreview
            ? [
                {
                  label: logbookCopy.ledgerPricePerBtcLabel(
                    portfolioBase,
                    network,
                  ),
                  changeKey: `ledger-per-btc-${unitPricePreview.pricePerBtc ?? "empty"}`,
                  value: opticalMoney(unitPricePreview.formatted),
                },
              ]
            : []),
          {
            label: logbookCopy.form.fields.date,
            changeKey: `cash-date-${transactionDate}`,
            value: transactionDate ? (
              <FormattedDate text={formatDate(transactionDate, formatLocale)} />
            ) : (
              "—"
            ),
          },
        ]}
      />
    );
  }

  if (isStockSplit) {
    return (
      <PreviewCard
        variant="impact"
        title={logbookCopy.form.preview.splitPreview}
        floating={false}
        className="captain-preview-card--calm p-5"
        hero={
          <div className="space-y-2">
            <p className="truncate font-mono text-base tracking-tight">
              {normalizedSymbol || "—"}
            </p>
            <TransactionBadge
              type="stock_split"
              label={logbookCopy.typeFilterLabel("stock_split")}
              size="sm"
            />
          </div>
        }
        rows={[
          {
            label: logbookCopy.form.fields.shares,
            changeKey: `split-${preview.splitFrom ?? "x"}-${preview.splitTo ?? "x"}`,
            value:
              preview.splitFrom != null && preview.splitTo != null ? (
                <>
                  <FormattedAmount
                    text={formatQty(preview.splitFrom, formatLocale)}
                  />
                  {" → "}
                  <FormattedAmount
                    text={formatQty(preview.splitTo, formatLocale)}
                  />
                </>
              ) : (
                "—"
              ),
          },
          {
            label: logbookCopy.form.fields.ratio,
            changeKey: `ratio-${preview.splitLabel ?? "empty"}`,
            value: preview.splitLabel ?? "—",
          },
        ]}
        totalRows={[
          {
            label: logbookCopy.form.fields.netCash,
            changeKey: "cash-0",
            value: opticalMoney(formatMoney(0, currency, true, formatLocale)),
            emphasize: true,
          },
        ]}
        footer={logbookCopy.form.split.previewFooter}
        footerVariant="default"
      />
    );
  }

  if (isBtcExchangeOpening) {
    return (
      <PreviewCard
        variant="impact"
        title={logbookCopy.form.preview.openingBalance}
        floating={false}
        className="captain-preview-card--calm p-5"
        hero={
          <div className="space-y-2">
            <p className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight">
              {previewAccountTitle(
                accountName,
                logbookCopy.accountDisplayName,
                "—",
              )}
            </p>
            <TransactionBadge
              type="opening_balance"
              label={logbookCopy.typeFilterLabel("opening_balance")}
              size="sm"
            />
          </div>
        }
        rows={[
          {
            label: logbookCopy.form.btcOpening.quantity,
            changeKey: `btc-open-qty-${preview.qty ?? "empty"}`,
            value: opticalMoney(btcOpeningPreview.quantity),
          },
          ...(btcOpeningPreview.sats
            ? [
                {
                  label: logbookCopy.form.fields.satoshis,
                  changeKey: `btc-open-sats-${btcOpeningPreview.sats}`,
                  value: opticalMoney(btcOpeningPreview.sats),
                },
              ]
            : []),
          {
            label: logbookCopy.form.btcOpening.price(portfolioBase),
            changeKey: `btc-open-price-${preview.price ?? "empty"}`,
            value: opticalMoney(btcOpeningPreview.price),
          },
        ]}
        totalRows={[
          {
            label: logbookCopy.form.btcOpening.total(portfolioBase),
            changeKey: `btc-open-total-${preview.estAmount ?? "empty"}`,
            value: opticalMoney(btcOpeningPreview.total),
            emphasize: true,
          },
        ]}
        footer={previewFooter?.text}
        footerVariant={previewFooter?.variant ?? "default"}
      />
    );
  }

  return (
    <PreviewCard
      variant="impact"
      title={logbookCopy.form.preview.impactPreview}
      floating={false}
      className="captain-preview-card--calm p-5"
      hero={
        <div className="space-y-2">
          <p className="truncate font-mono text-base tracking-tight">
            {normalizedSymbol || "—"}
          </p>
          <TransactionBadge
            type={transactionType}
            label={logbookCopy.typeFilterLabel(transactionType)}
            size="sm"
          />
        </div>
      }
      rows={[
        {
          label: logbookCopy.form.fields.quantity,
          changeKey: `qty-${preview.qty ?? "empty"}`,
          value:
            preview.qty != null ? (
              <FormattedAmount text={formatQty(preview.qty, formatLocale)} />
            ) : (
              "—"
            ),
        },
        {
          label: logbookCopy.form.fields.price,
          changeKey: `price-${preview.price ?? "empty"}`,
          value:
            preview.price != null
              ? opticalMoney(
                  formatUnitPrice(preview.price, currency, formatLocale),
                )
              : "—",
        },
      ]}
      totalRows={previewTotalRows}
      footer={previewFooter?.text}
      footerVariant={previewFooter?.variant ?? "default"}
    />
  );
}

/** Mobile impact strip for the trade sheet. */
export function LogbookTransactionMobileImpactStrip(
  props: LogbookTransactionImpactPreviewProps,
) {
  const {
    preview,
    transactionType,
    currency,
    portfolioBase,
    normalizedSymbol,
    accountName,
    accountType,
    isLedgerAccount,
    isStockSplit,
    isBtcExchangeOpening,
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
    network,
  } = props;

  const { logbookCopy, formatLocale, btcOpeningPreview, fxSettlement } =
    useImpactPreviewChrome(props);

  if (isLedgerAccount) {
    const isBtcWallet = isBtcWalletAccountType(accountType);
    const unitPricePreview = isBtcWallet
      ? formatLedgerBtcUnitPricePreview({
          btcAmount: preview.qty,
          fiatTotal: preview.estAmount,
          baseCurrency: portfolioBase,
          formatLocale,
        })
      : null;
    // Multi-fiat cash + BTC: estAmount is portfolio base (never format as native USD).
    const showBaseTotal =
      isBtcWallet ||
      cashLedgerNeedsBaseAmountField(accountType, currency, portfolioBase);

    return (
      <aside
        className="captain-trade-impact-strip shrink-0 px-6 py-4 md:hidden"
        aria-live="polite"
        aria-label={logbookCopy.form.aria.ledgerEntrySummary}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="truncate text-sm font-medium text-muted-foreground">
              {previewAccountTitle(
                accountName,
                logbookCopy.accountDisplayName,
                logbookCopy.form.preview.ledgerAccount,
              )}
            </p>
            <TransactionBadge
              type={transactionType}
              label={logbookCopy.typeFilterLabel(transactionType)}
              size="sm"
            />
          </div>
          <div className="shrink-0 text-right">
            <p className="captain-type-label text-muted-foreground">
              {showBaseTotal
                ? logbookCopy.ledgerBaseValueLabel(portfolioBase)
                : logbookCopy.form.fields.amount}
            </p>
            {preview.estAmount != null ? (
              <span className="font-mono text-base font-semibold tabular-nums">
                {showBaseTotal
                  ? opticalMoney(
                      formatMoney(
                        preview.estAmount,
                        portfolioBase,
                        true,
                        formatLocale,
                      ),
                    )
                  : formatLedgerPreviewAmount(
                      preview.estAmount,
                      accountType,
                      currency,
                      formatLocale,
                      network,
                    )}
              </span>
            ) : (
              <span className="font-mono text-base text-muted-foreground">
                —
              </span>
            )}
            {unitPricePreview?.pricePerBtc != null ? (
              <p className="mt-0.5 flex flex-wrap items-baseline justify-end gap-x-1">
                <span className="captain-type-meta text-muted-foreground">
                  {logbookCopy.ledgerPricePerBtcLabel(portfolioBase, network)}
                </span>
                {/* Meaningful companion — price per BTC beside the ledger decision. */}
                <span className="font-mono text-sm tabular-nums text-muted-foreground">
                  {opticalMoney(unitPricePreview.formatted)}
                </span>
              </p>
            ) : null}
          </div>
        </div>
      </aside>
    );
  }

  if (isStockSplit) {
    return (
      <aside
        className="captain-trade-impact-strip shrink-0 px-6 py-4 md:hidden"
        aria-live="polite"
        aria-label={logbookCopy.form.aria.stockSplitSummary}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="truncate font-mono text-sm font-semibold tracking-tight">
              {normalizedSymbol || "—"}
            </p>
            <TransactionBadge
              type="stock_split"
              label={logbookCopy.typeFilterLabel("stock_split")}
              size="sm"
            />
          </div>
          <div className="shrink-0 text-right">
            <p className="captain-type-label text-muted-foreground">
              {logbookCopy.form.fields.shares}
            </p>
            <span className="font-mono text-base font-semibold tabular-nums">
              {preview.splitFrom != null && preview.splitTo != null ? (
                <>
                  <FormattedAmount
                    text={formatQty(preview.splitFrom, formatLocale)}
                  />
                  {" → "}
                  <FormattedAmount
                    text={formatQty(preview.splitTo, formatLocale)}
                  />
                </>
              ) : (
                "—"
              )}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  if (isBtcExchangeOpening) {
    return (
      <aside
        className="captain-trade-impact-strip shrink-0 px-6 py-4 md:hidden"
        aria-live="polite"
        aria-label={logbookCopy.form.aria.btcOpeningSummary}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="truncate text-sm font-medium text-muted-foreground">
              {previewAccountTitle(
                accountName,
                logbookCopy.accountDisplayName,
                logbookCopy.form.preview.btcExchange,
              )}
            </p>
            <TransactionBadge
              type="opening_balance"
              label={logbookCopy.typeFilterLabel("opening_balance")}
              size="sm"
            />
          </div>
          <div className="shrink-0 text-right">
            <p className="captain-type-label text-muted-foreground">
              {logbookCopy.form.btcOpening.total(portfolioBase)}
            </p>
            <span className="font-mono text-base font-semibold tabular-nums">
              {opticalMoney(btcOpeningPreview.total)}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="captain-trade-impact-strip shrink-0 px-6 py-4 md:hidden"
      aria-live="polite"
      aria-label={logbookCopy.form.aria.tradeImpactSummary}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="truncate font-[family-name:var(--font-captain-display)] text-sm font-semibold tracking-tight">
            {normalizedSymbol || "—"}
          </p>
          <TransactionBadge
            type={transactionType}
            label={logbookCopy.typeFilterLabel(transactionType)}
            size="sm"
          />
        </div>
        <div className="shrink-0 text-right">
          {isRealizedExit ? (
            <>
              <p className="captain-type-label text-muted-foreground">
                {logbookCopy.form.fields.realizedPnl}
              </p>
              {realizedPreviewValue(
                realizedPreview,
                positionEventsLoading,
                positionEventsError,
                logbookCopy.form.fields,
                formatLocale,
              )}
              {preview.cashImpact != null ? (
                <p className="mt-0.5 flex flex-wrap items-baseline justify-end gap-x-1 text-muted-foreground">
                  <span className="captain-type-meta">
                    {logbookCopy.form.fields.netCash}
                  </span>
                  {/* Meaningful companion — net cash under realized P&L, not the decision. */}
                  <AmountDisplay
                    value={preview.cashImpact}
                    currency={currency}
                    size="md"
                    className="inline"
                  />
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="captain-type-label text-muted-foreground">
                {fxSettlement.applies && fxSettlement.cashImpactBase != null
                  ? logbookCopy.form.fields.netCashBase(portfolioBase)
                  : logbookCopy.form.fields.netCash}
              </p>
              {fxSettlement.applies && fxSettlement.cashImpactBase != null ? (
                <>
                  {/* Decision — portfolio-base net cash. Phone floor is 16px. */}
                  <AmountDisplay
                    value={fxSettlement.cashImpactBase}
                    currency={portfolioBase}
                    size="lg"
                  />
                  {preview.cashImpact != null ? (
                    /* telemetry/FX: native cash under the base decision. Stays 12px. */
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                      {opticalMoney(
                        formatMoney(
                          preview.cashImpact,
                          currency,
                          true,
                          formatLocale,
                        ),
                      )}
                    </p>
                  ) : null}
                </>
              ) : preview.cashImpact != null ? (
                /* Decision — net cash. Phone floor is 16px. */
                <AmountDisplay
                  value={preview.cashImpact}
                  currency={currency}
                  size="lg"
                />
              ) : (
                <span className="font-mono text-base text-muted-foreground">
                  —
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
