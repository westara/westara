"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { SheetDetailSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CashBalanceHistoryChart } from "@/components/captain/fleet/cash-balance-history-chart";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { PreviewCard } from "@/components/ui/preview-card";
import { TransactionBadge } from "@/components/ui/transaction-badge";
import type { FleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  formatDate,
  formatDateMedium,
  formatPctValue,
  formatQty,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import {
  cashBalancePeriodChange,
  ensureCashBalanceChartPoints,
} from "@/lib/captain/fleet/fleet-cash-balance-history-shared";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { buildLogbookTransactionHref } from "@/lib/captain/reports/logbook-table-shared";
import { cn } from "@/lib/utils";

const BTN_OUTLINE =
  "captain-button captain-button-outline captain-focus-ring h-10 min-h-10 gap-2 px-4";

type FleetCashPositionDetailProps = {
  row: FleetRow;
  data: PositionSheetData | null;
  loading: boolean;
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  fleetCopy: FleetCopy;
  onClose: () => void;
  reconcileHint: { message: string; tone: "info" | "warn" | "ok" } | null;
  onRebuildFromLogbook?: () => void | Promise<void>;
  rebuilding?: boolean;
};

export function FleetCashPositionSnapshotCard({
  row,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  fleetCopy,
}: Pick<
  FleetCashPositionDetailProps,
  "row" | "baseCurrency" | "fxAsOf" | "fxStale" | "fleetCopy"
>) {
  const { formatLocale } = useFormatBaseMoney();
  const cashCopy = fleetCopy.sheet.cash;
  const nativeBalance = row.marketValueNative ?? row.quantity;
  const showBaseBalance =
    row.currency.trim().toUpperCase() !== baseCurrency.trim().toUpperCase();

  return (
    <PreviewCard
      variant="impact"
      title={cashCopy.snapshotTitle}
      floating={false}
      className="captain-preview-card--calm min-w-0 p-5"
      hero={
        <div className="space-y-1.5">
          <MarketValueFxCell
            marketValue={row.marketValue}
            marketValueNative={row.marketValueNative}
            currency={row.currency}
            fxRate={row.fxRate}
            baseCurrency={baseCurrency}
            fxAsOf={fxAsOf}
            fxStale={fxStale}
            className="text-lg font-semibold"
          />
          {showBaseBalance ? (
            <p className="text-sm text-muted-foreground">
              <FormattedNumericText
                text={cashCopy.nativeBalance(
                  formatQty(nativeBalance, formatLocale),
                  row.currency,
                )}
              />
            </p>
          ) : null}
        </div>
      }
      rows={[
        {
          label: cashCopy.labels.currency,
          value: row.currency,
        },
        {
          label: cashCopy.labels.lastActivity,
          value: (
            <span className="captain-type-meta tabular-nums text-muted-foreground">
              {row.lastPurchaseDate
                ? formatDateMedium(row.lastPurchaseDate, formatLocale)
                : "—"}
            </span>
          ),
        },
        {
          label: cashCopy.labels.weight,
          value: (
            <FormattedAmount
              text={formatPctValue(row.weightPct, formatLocale)}
            />
          ),
        },
      ]}
      totalRows={[
        {
          label: cashCopy.labels.balance,
          emphasize: true,
          value: (
            <span className="font-mono text-sm font-semibold tabular-nums">
              <FormattedAmount text={formatQty(row.quantity, formatLocale)} />{" "}
              {row.symbol}
            </span>
          ),
        },
      ]}
    />
  );
}

export function FleetCashPositionScrollContent({
  row,
  data,
  loading,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  fleetCopy,
  onClose,
  reconcileHint,
  onRebuildFromLogbook,
  rebuilding = false,
}: FleetCashPositionDetailProps) {
  const cashCopy = fleetCopy.sheet.cash;
  const logbookCopy = useLogbookCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  const chartCurrency = row.currency.trim().toUpperCase() || "EUR";
  const chartData = useMemo(
    () => ensureCashBalanceChartPoints(data?.balanceHistory ?? []),
    [data?.balanceHistory],
  );
  const periodChange = cashBalancePeriodChange(chartData);

  if (loading && !data) {
    return <SheetDetailSkeleton />;
  }

  return (
    <div className="space-y-12">
      {row.consolidation || reconcileHint ? (
        <section className="space-y-3">
          {row.consolidation ? (
            <div className="px-1">
              <FleetAccountConsolidationHint
                consolidation={row.consolidation}
              />
            </div>
          ) : null}
          {reconcileHint ? (
            <div
              className={cn(
                "rounded-[calc(var(--radius)*1.05)] px-4 py-3 text-xs leading-relaxed",
                reconcileHint.tone === "warn"
                  ? "border border-amber-500/25 bg-amber-500/6 text-amber-900 dark:text-amber-100"
                  : "border border-border/40 bg-[var(--foreground-3)] text-muted-foreground",
              )}
            >
              <p>{reconcileHint.message}</p>
              {reconcileHint.tone === "warn" ? (
                <button
                  type="button"
                  className={cn(
                    BTN_OUTLINE,
                    "mt-3 inline-flex h-8 items-center gap-1.5 border-amber-500/35 px-3 text-xs",
                  )}
                  disabled={loading || rebuilding || !onRebuildFromLogbook}
                  onClick={() => void onRebuildFromLogbook?.()}
                >
                  {rebuilding ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      {fleetCopy.sheet.rebuilding}
                    </>
                  ) : (
                    fleetCopy.sheet.rebuildFromLogbook
                  )}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-4">
        <div>
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {cashCopy.balanceSection}
          </p>
          {periodChange != null ? (
            <p
              className={cn(
                "mt-1 font-mono text-sm tabular-nums",
                fleetPnlClass(periodChange * 100),
              )}
            >
              <FormattedNumericText
                zero="figure"
                text={cashCopy.periodChange(
                  formatSignedPct(periodChange * 100),
                )}
              />
            </p>
          ) : null}
        </div>
        <CashBalanceHistoryChart
          points={data?.balanceHistory ?? []}
          currency={chartCurrency}
          balanceLabel={cashCopy.chartBalance}
          loading={loading}
          empty={
            <div className="flex min-h-[17.5rem] flex-col items-center justify-center gap-2 text-center md:min-h-[20rem]">
              <MarketValueFxCell
                marketValue={row.marketValue}
                marketValueNative={row.marketValueNative}
                currency={row.currency}
                fxRate={row.fxRate}
                baseCurrency={baseCurrency}
                fxAsOf={fxAsOf}
                fxStale={fxStale}
                className="text-lg font-semibold"
              />
              <p className="max-w-[18rem] text-xs leading-relaxed text-muted-foreground">
                {cashCopy.noBalanceHistory}
              </p>
            </div>
          }
        />
      </section>

      {data?.transactions.length ? (
        <section className="space-y-3">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {cashCopy.recentMovements}
          </p>
          <ul className="captain-position-event-list">
            {data.transactions.map((tx) => (
              <li key={tx.id} className="captain-position-event-row">
                <Link
                  href={buildLogbookTransactionHref({
                    transactionId: tx.id,
                    accountId: row.accountId,
                    symbol: row.symbol,
                    transactionDate: tx.transactionDate,
                  })}
                  className="group flex items-center justify-between gap-4 px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/35"
                  onClick={onClose}
                  aria-label={fleetCopy.sheet.openLogbookEventAria(
                    tx.transactionType.replace(/_/g, " "),
                    formatDate(tx.transactionDate, formatLocale),
                  )}
                >
                  <div className="min-w-0 space-y-1.5">
                    <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
                      <FormattedDate
                        text={formatDate(tx.transactionDate, formatLocale)}
                      />
                    </p>
                    <TransactionBadge
                      type={tx.transactionType}
                      label={logbookCopy.typeFilterLabel(tx.transactionType)}
                      className="text-xs"
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-right">
                    <p className="font-mono text-sm font-semibold tabular-nums tracking-tight">
                      <FormattedAmount text={money(Number(tx.amountEur))} />
                    </p>
                    <span className="flex size-8 items-center justify-center rounded-full border border-border/50 bg-[var(--foreground-3)] transition-[border-color,transform,background-color] duration-200 group-hover:border-[var(--captain-gold)]/30 group-hover:bg-[var(--captain-gold)]/8 motion-reduce:transition-none">
                      <ArrowRight
                        className="size-3.5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--captain-gold)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                        aria-hidden
                      />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function FleetCashPositionMobileStrip({
  row,
  baseCurrency,
  fxAsOf,
  fxStale,
  fleetCopy,
}: Pick<
  FleetCashPositionDetailProps,
  "row" | "baseCurrency" | "fxAsOf" | "fxStale" | "fleetCopy"
>) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">
          {fleetCopy.sheet.cash.title(row.accountName, row.symbol)}
        </p>
        <p className="captain-position-meta truncate">{row.accountName}</p>
        <p className="mt-0.5 font-mono text-sm tabular-nums text-muted-foreground/75">
          <FormattedAmount text={formatQty(row.quantity)} /> {row.symbol}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="captain-type-label text-muted-foreground">
          {fleetCopy.sheet.cash.labels.balance}
        </p>
        <MarketValueFxCell
          marketValue={row.marketValue}
          marketValueNative={row.marketValueNative}
          currency={row.currency}
          fxRate={row.fxRate}
          baseCurrency={baseCurrency}
          fxAsOf={fxAsOf}
          fxStale={fxStale}
          className="text-sm font-semibold"
        />
      </div>
    </div>
  );
}
