"use client";

import { useEffect, useState } from "react";

import { CashBalanceHistoryChart } from "@/components/captain/fleet/cash-balance-history-chart";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { formatSignedPct } from "@/lib/captain/core/formatters";
import {
  buildCashBalanceHistory,
  type CashBalancePoint,
  cashBalancePeriodChange,
  ensureCashBalanceChartPoints,
} from "@/lib/captain/fleet/fleet-cash-balance-history-shared";
import { fetchFleetPositionClient } from "@/lib/captain/fleet/fleet-position-client-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

type AccountCashBalanceChartProps = {
  accountId: string;
  /** Account currency: the ledger symbol and the chart label. */
  currency: string;
  /**
   * Saldo in `currency`, drawn while loading or when the ledger has no cash
   * book yet. NaN draws nothing (only a home-currency figure is known).
   */
  balance: number;
};

const HUB_CHART_CLASS = "h-[14rem] w-full";

type CashBalanceFetch = {
  forKey: string;
  points: CashBalancePoint[];
};

/**
 * The Finanzwerte Bargeldkonto saldo, inside the Konto sheet.
 * The hero above is the balance; this is only the 90-day path.
 * Loading is the request key vs the settled payload, so the effect
 * never calls setState synchronously.
 */
export function AccountCashBalanceChart({
  accountId,
  currency,
  balance,
}: AccountCashBalanceChartProps) {
  const fleetCopy = useFleetCopy();
  const cashCopy = fleetCopy.sheet.cash;
  const requestKey = `${accountId}:${currency}`;
  const [fetchState, setFetchState] = useState<CashBalanceFetch | null>(null);
  const shownBalance =
    Number.isFinite(balance) && balance !== 0
      ? buildCashBalanceHistory([], { currentBalance: balance })
      : [];

  useEffect(() => {
    let cancelled = false;
    void fetchFleetPositionClient({
      symbol: currency,
      assetClass: "cash",
      accountId,
    })
      .then((data) => {
        if (cancelled) return;
        setFetchState({
          forKey: requestKey,
          points: data.balanceHistory ?? [],
        });
      })
      .catch(() => {
        if (cancelled) return;
        setFetchState({ forKey: requestKey, points: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, currency, requestKey]);

  const points = fetchState?.forKey === requestKey ? fetchState.points : null;
  const loading = points === null;

  const ledgerPoints = ensureCashBalanceChartPoints(points ?? []);
  const ledgerHasSaldo = ledgerPoints.some((point) => point.balance !== 0);
  const chartPoints = !loading && ledgerHasSaldo ? ledgerPoints : shownBalance;
  const periodChange = cashBalancePeriodChange(chartPoints);
  if (!loading && chartPoints.length === 0) return null;

  return (
    <section
      className="accounts-hub-section space-y-3"
      aria-label={cashCopy.balanceSection}
    >
      <div>
        <p className="bridge-section-label">{cashCopy.balanceSection}</p>
        {periodChange != null ? (
          <p
            className={cn(
              "mt-1 font-mono text-sm tabular-nums",
              fleetPnlClass(periodChange * 100),
            )}
          >
            <FormattedNumericText
              zero="figure"
              text={cashCopy.periodChange(formatSignedPct(periodChange * 100))}
            />
          </p>
        ) : null}
      </div>
      <CashBalanceHistoryChart
        points={chartPoints}
        currency={currency}
        balanceLabel={cashCopy.chartBalance}
        loading={loading && chartPoints.length === 0}
        chartClassName={HUB_CHART_CLASS}
      />
    </section>
  );
}
