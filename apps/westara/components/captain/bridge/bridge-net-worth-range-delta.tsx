"use client";

import { useSyncExternalStore } from "react";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useUebersichtCopy } from "@/hooks/use-uebersicht-copy";
import {
  BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  type BridgeNetWorthTrend,
  bridgeNetWorthTodayYmd,
  readBridgeNetWorthWindow,
  resolveBridgeNetWorthWindow,
  subscribeBridgeNetWorthWindow,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  formatUebersichtDeltaAmount,
  formatUebersichtDeltaPct,
  formatUebersichtRangeLabel,
  summarizeUebersichtRange,
  uebersichtDeltaTone,
} from "@/lib/captain/bridge/uebersicht-header-shared";
import { cn } from "@/lib/utils";

/**
 * Change over the range picked on the chart, beside the wealth figure:
 * “−16.640 € · ▼5,2 % seit 01.07.2026”. Names the first recorded day when the
 * history is shorter than the range. When amounts are hidden, only the % stays.
 */
export function BridgeNetWorthRangeDelta({
  trend,
}: {
  trend: BridgeNetWorthTrend | null;
}) {
  const copy = useUebersichtCopy();
  const formatLocale = useFormatLocale();
  const { currency } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const storedWindow = useSyncExternalStore(
    subscribeBridgeNetWorthWindow,
    readBridgeNetWorthWindow,
    () => BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  );
  if (!trend) return null;
  const todayYmd = bridgeNetWorthTodayYmd();
  const summary = summarizeUebersichtRange(
    trend,
    resolveBridgeNetWorthWindow(trend, storedWindow, todayYmd),
    todayYmd,
  );
  const text = summary
    ? formatUebersichtDeltaPct(summary.pct, formatLocale)
    : null;
  if (!summary || !text) return null;
  const tone = uebersichtDeltaTone(summary.pct, summary.amount);
  const amountText =
    !amountsHidden && tone !== "flat"
      ? formatUebersichtDeltaAmount(summary.amount, currency, formatLocale)
      : null;

  return (
    <p className="bridge-wealth-hero__range">
      <span
        className={cn(
          "bridge-wealth-hero__range-pct font-mono tabular-nums",
          tone === "gain" && "captain-text-gain",
          tone === "loss" && "captain-text-loss",
        )}
        translate="no"
        data-uebersicht-delta="range"
      >
        {amountText ? (
          <>
            <FormattedAmount text={amountText} zero="figure" />
            <span className="bridge-wealth-hero__delta-sep" aria-hidden>
              ·
            </span>
          </>
        ) : null}
        {tone === "flat" ? (
          <span className="captain-amount-copy">{text}</span>
        ) : (
          <FormattedAmount text={text} zero="figure" />
        )}
      </span>{" "}
      <span>{formatUebersichtRangeLabel(summary, copy, formatLocale)}</span>
    </p>
  );
}
