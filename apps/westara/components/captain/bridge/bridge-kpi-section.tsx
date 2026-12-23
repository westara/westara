"use client";

import { Eye, EyeOff, Info } from "lucide-react";
import Link from "next/link";
import {
  Fragment,
  type ReactNode,
  useId,
  useState,
  useSyncExternalStore,
} from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { BridgeTreasurySection } from "@/components/captain/bridge/bridge-treasury-section";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useUebersichtCopy } from "@/hooks/use-uebersicht-copy";
import { joinBridgeDayDriverSymbols } from "@/lib/captain/bridge/bridge-day-drivers-copy-shared";
import {
  type BridgeKpiData,
  quotedBridgeDayChange,
  resolveBridgeDayDriverItems,
} from "@/lib/captain/bridge/bridge-shared";
import type { CashSnapshotMove } from "@/lib/captain/bridge/cash-snapshot-move-shared";
import {
  BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  type BridgeNetWorthTrend,
  bridgeNetWorthTodayYmd,
  readBridgeNetWorthWindow,
  resolveBridgeNetWorthWindow,
  subscribeBridgeNetWorthWindow,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  type PendingSettlementSnapshot,
  pendingSettlementWhisperKind,
  shouldShowBookedSalesStillHeld,
  shouldShowPendingSettlementWhisper,
} from "@/lib/captain/bridge/pending-settlement-shared";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  formatUebersichtDeltaAmount,
  formatUebersichtDeltaPct,
  formatUebersichtDriversLine,
  formatUebersichtRangeLabel,
  summarizeUebersichtRange,
  UEBERSICHT_DAY_DRIVERS_MAX,
  type UebersichtDeltaTone,
  uebersichtDeltaTone,
} from "@/lib/captain/bridge/uebersicht-header-shared";
import { isFormattedNumericZero } from "@/lib/captain/core/formatted-amount-shared";
import {
  formatMoney,
  formatPercentPoints,
  formatSignedMoney,
  formatSignedMoneyCompact,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

export type { BridgeKpiData };

type BridgeKpiSectionProps = {
  data: BridgeKpiData;
  /** Compact EUR labels (no decimals) — marketing previews in narrow panels. */
  compactNumbers?: boolean;
  /** Hide equities / cash / BTC breakdown — slimmer marketing hero preview. */
  showTreasury?: boolean;
  /** Tighter vertical rhythm (e.g. landing hero with treasury always on). */
  density?: "default" | "compact";
  className?: string;
  /** Overlay only — does not change headline AUM. */
  pendingSettlement?: PendingSettlementSnapshot | null;
  /** Giro snapshot move. Does not change Tag. */
  cashSnapshotMove?: CashSnapshotMove | null;
  /** Right under the total: an account it leaves out, or its day. */
  underTotal?: ReactNode;
  /** Book chart — sits directly under the wealth total. */
  afterHero?: ReactNode;
  /**
   * Übersicht wealth hero: “Vermögen” + eye above the gold total.
   * Marketing previews leave this off.
   */
  showAmountToggle?: boolean;
  /** Replaces “Vermögen” when the line is Haushalt or Anlagen. */
  eyebrow?: string;
  /** Stock P&L. Off for the household cash line. */
  showPnl?: boolean;
  /** Phone: snapshot menu shares the Vermögen line. Desktop keeps the page header. */
  labelEnd?: ReactNode;
  /**
   * Übersicht: the wealth series behind the range chips. Line 2 under the
   * hero reads the selected range % (“▼5,4 % im Zeitraum”).
   */
  rangeTrend?: BridgeNetWorthTrend | null;
};

/** Small deltas: AA gold (--gold-text) up, muted brick (--loss-muted) down. */
const DELTA_TONE_CLASS: Record<UebersichtDeltaTone, string> = {
  gain: "captain-text-gain",
  loss: "captain-text-loss",
  flat: "bridge-wealth-hero__period-flat",
};

/**
 * Signed % in the pre-#330 form: ▲/▼ replaces the sign visually and the
 * screen reader hears the signed text (“−5,4 %”). A flat `0,0 %` stays
 * plain copy: no sign, no arrow (exceptZero).
 */
function DeltaPct({ text, tone }: { text: string; tone: UebersichtDeltaTone }) {
  if (tone === "flat") {
    return <span className="captain-amount-copy">{text}</span>;
  }
  return <FormattedAmount text={text} zero="figure" />;
}

function WealthPnlFigure({
  label,
  value,
  hint,
  tone,
  title,
  masked = false,
}: {
  label: string;
  value: string;
  hint?: string | null;
  tone?: "gold" | "crimson" | "muted";
  title?: string;
  /** Übersicht eye — hide the euro (and the hover title); the % stays visible. */
  masked?: boolean;
}) {
  return (
    <div className="bridge-wealth-pnl__item" title={masked ? undefined : title}>
      <p className="captain-type-label text-muted-foreground">{label}</p>
      <p
        className={cn(
          "bridge-wealth-pnl__value font-mono tabular-nums",
          !masked && tone === "gold" && "captain-text-gold",
          !masked && tone === "crimson" && "captain-text-crimson",
          (masked || tone === "muted") && "text-muted-foreground",
        )}
        translate="no"
      >
        {masked ? (
          <>
            <BridgePrivacyDots text={value} />
            {hint ? (
              <>
                <span className="bridge-wealth-hero__delta-sep">·</span>
                <FormattedAmount text={hint} />
              </>
            ) : null}
          </>
        ) : (
          <>
            <FormattedAmount text={value} zero="figure" />
            {hint ? (
              <>
                <span className="bridge-wealth-hero__delta-sep">·</span>
                <FormattedAmount text={hint} />
              </>
            ) : null}
          </>
        )}
      </p>
    </div>
  );
}

export function BridgeKpiSection({
  data,
  compactNumbers = false,
  showTreasury = true,
  density = "default",
  className,
  pendingSettlement = null,
  cashSnapshotMove = null,
  underTotal = null,
  afterHero = null,
  showAmountToggle = false,
  eyebrow,
  showPnl = true,
  labelEnd = null,
  rangeTrend = null,
}: BridgeKpiSectionProps) {
  const copy = useBridgeCopy();
  const [todayOpen, setTodayOpen] = useState(false);
  const todayPanelId = `bridge-hero-today-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const uebersicht = useUebersichtCopy();
  const storedWindow = useSyncExternalStore(
    subscribeBridgeNetWorthWindow,
    readBridgeNetWorthWindow,
    () => BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  );
  const formatLocale = useFormatLocale();
  const [amountsHidden, setAmountsHidden] = useBridgeWealthAmountsHidden();
  const maskAmounts = showAmountToggle && amountsHidden;
  const quotedDay = quotedBridgeDayChange(data.dayChange, data.dayChangePct);
  const showDayChange = quotedDay != null;
  const dayUp = quotedDay != null && quotedDay.dayChange >= 0;
  const baseCurrency = data.baseCurrency ?? "EUR";
  const preciseMoney = !compactNumbers;
  const isCompact = density === "compact";
  const dayDriverItems = data.dayDrivers
    ? resolveBridgeDayDriverItems(data.dayDrivers).slice(0, 3)
    : [];
  const dayDriversLine = joinBridgeDayDriverSymbols(
    dayDriverItems.map((item) => item.symbol),
  );
  // HMR-safe: totalAum may briefly be a string mid-reload while a chunk still
  // calls it as totalAum(baseCurrency) — accept both shapes.
  const totalAumLabel =
    typeof copy.kpi.totalAum === "function"
      ? copy.kpi.totalAum(baseCurrency)
      : String(copy.kpi.totalAum);

  const openPnl = data.openPnl ?? null;
  const openPnlPct = data.openPnlPct ?? null;
  const hasOpenPnl = openPnl != null && openPnlPct != null;

  const realizedYtdPnl = data.realizedYtdPnl ?? null;
  const realizedYtdPct = data.realizedYtdPct ?? null;
  const realizedYtdYear = data.realizedYtdYear ?? null;
  const realizedAllTimePnl = data.realizedAllTimePnl ?? null;
  const realizedAllTimePct = data.realizedAllTimePct ?? null;
  const realizedSellCount = data.realizedSellCount ?? null;
  const hasRealized = realizedYtdPnl != null && realizedAllTimePnl != null;
  const hasPnlActivity =
    data.positionCount > 0 ||
    (realizedSellCount ?? 0) > 0 ||
    (realizedYtdPnl != null && realizedYtdPnl !== 0);
  const realizedLabel =
    realizedYtdYear != null
      ? copy.kpi.realizedYear(realizedYtdYear)
      : copy.kpi.realized;
  const realizedYtdPctLabel =
    hasRealized && realizedSellCount != null && realizedSellCount > 0
      ? realizedYtdPct != null
        ? formatSignedPct(realizedYtdPct, formatLocale)
        : null
      : null;
  const realizedYtdPctHint =
    realizedYtdPctLabel && !isFormattedNumericZero(realizedYtdPctLabel)
      ? realizedYtdPctLabel
      : null;
  const realizedAllTimeAmount =
    hasRealized && realizedSellCount != null && realizedSellCount > 0
      ? formatSignedMoneyCompact(realizedAllTimePnl, baseCurrency, formatLocale)
      : null;
  const realizedAllTimePctLabel =
    realizedAllTimePct != null
      ? formatSignedPct(realizedAllTimePct, formatLocale)
      : null;
  const realizedAllTimeCaption =
    realizedAllTimeAmount == null
      ? undefined
      : realizedAllTimePctLabel
        ? `${copy.kpi.realizedAllTimeLabel}: ${realizedAllTimeAmount} · ${realizedAllTimePctLabel}`
        : `${copy.kpi.realizedAllTimeLabel}: ${realizedAllTimeAmount}`;
  const openPctLabel = hasOpenPnl
    ? formatSignedPct(openPnlPct, formatLocale)
    : null;
  const openPctHint =
    openPctLabel && !isFormattedNumericZero(openPctLabel) ? openPctLabel : null;
  const dayAmountLabel = quotedDay
    ? formatSignedMoneyCompact(quotedDay.dayChange, baseCurrency, formatLocale)
    : null;
  const dayPctLabel = quotedDay
    ? formatSignedPct(quotedDay.dayChangePct, formatLocale)
    : null;

  // Übersicht header (PREMIUM-PASS 19.11): Heute line as before, then the
  // selected range % on its own small line. The range amount is not shown.
  const todayYmd = bridgeNetWorthTodayYmd();
  const rangeSummary =
    showAmountToggle && rangeTrend
      ? summarizeUebersichtRange(
          rangeTrend,
          resolveBridgeNetWorthWindow(rangeTrend, storedWindow, todayYmd),
          todayYmd,
        )
      : null;
  const rangePctText = rangeSummary
    ? formatUebersichtDeltaPct(rangeSummary.pct, formatLocale)
    : null;
  const rangeTone = rangeSummary
    ? uebersichtDeltaTone(rangeSummary.pct, rangeSummary.amount)
    : "flat";
  const todayPctText = quotedDay
    ? formatUebersichtDeltaPct(quotedDay.dayChangePct, formatLocale)
    : null;
  const todayAmountText = quotedDay
    ? formatUebersichtDeltaAmount(
        quotedDay.dayChange,
        baseCurrency,
        formatLocale,
      )
    : null;
  const todayTone = quotedDay
    ? uebersichtDeltaTone(quotedDay.dayChangePct, quotedDay.dayChange)
    : "flat";
  const headerDrivers = dayDriverItems.slice(0, UEBERSICHT_DAY_DRIVERS_MAX);
  // Screen readers: “Treiber heute: AMZN, GOOG”; the visible text stays as before.
  const headerDriversLine = formatUebersichtDriversLine(
    uebersicht.drivers,
    headerDrivers.map((item) => item.symbol),
  );

  const showUnsettled = shouldShowPendingSettlementWhisper(pendingSettlement);
  const unsettledKind = pendingSettlement
    ? pendingSettlementWhisperKind(pendingSettlement)
    : null;
  const unsettledAmount =
    showUnsettled && pendingSettlement
      ? formatMoney(
          Math.abs(pendingSettlement.unsettledCashDelta),
          baseCurrency,
          preciseMoney,
          formatLocale,
        )
      : null;
  const unsettledLine =
    unsettledAmount && unsettledKind === "buy"
      ? copy.kpi.unsettledCashBuy(unsettledAmount)
      : unsettledAmount && unsettledKind === "sell"
        ? copy.kpi.unsettledCashSell(unsettledAmount)
        : unsettledAmount && unsettledKind === "net"
          ? copy.kpi.unsettledCashNet(unsettledAmount)
          : null;
  const showBookedSale = shouldShowBookedSalesStillHeld(pendingSettlement);
  const bookedSales = pendingSettlement?.bookedSalesStillHeld ?? [];
  const bookedSaleAmount = showBookedSale
    ? formatMoney(
        pendingSettlement?.bookedSalesStillHeldAmount ?? 0,
        baseCurrency,
        preciseMoney,
        formatLocale,
      )
    : null;
  const bookedSaleSymbol =
    bookedSales.length === 1 ? bookedSales[0]?.symbol.trim() : "";
  const bookedSaleLine =
    bookedSaleAmount && bookedSaleSymbol
      ? copy.kpi.bookedSaleStillHeld(bookedSaleSymbol, bookedSaleAmount)
      : bookedSaleAmount
        ? copy.kpi.bookedSalesStillHeld(bookedSaleAmount)
        : null;
  const bookedSaleMaskedLine =
    bookedSaleLine && bookedSaleSymbol
      ? copy.kpi.bookedSaleStillHeld(bookedSaleSymbol, "••••")
      : bookedSaleLine
        ? copy.kpi.bookedSalesStillHeld("••••")
        : null;
  const unsettledMaskedLine =
    unsettledLine && unsettledKind === "buy"
      ? copy.kpi.unsettledCashBuy("••••")
      : unsettledLine && unsettledKind === "sell"
        ? copy.kpi.unsettledCashSell("••••")
        : unsettledLine && unsettledKind === "net"
          ? copy.kpi.unsettledCashNet("••••")
          : null;
  const cashMoveAmount = cashSnapshotMove
    ? preciseMoney
      ? formatSignedMoney(cashSnapshotMove.deltaEur, baseCurrency, formatLocale)
      : formatSignedMoneyCompact(
          cashSnapshotMove.deltaEur,
          baseCurrency,
          formatLocale,
        )
    : null;
  const cashMoveReserved =
    cashSnapshotMove?.reservedEur != null
      ? formatMoney(
          Math.abs(cashSnapshotMove.reservedEur),
          baseCurrency,
          preciseMoney,
          formatLocale,
        )
      : null;
  const cashMoveLine =
    cashMoveAmount && cashSnapshotMove
      ? cashMoveReserved
        ? copy.kpi.cashSnapshotMoveReserved(
            cashSnapshotMove.accountName,
            cashMoveAmount,
            cashMoveReserved,
          )
        : copy.kpi.cashSnapshotMove(
            cashSnapshotMove.accountName,
            cashMoveAmount,
          )
      : null;
  const cashMoveMaskedLine =
    cashMoveLine && cashSnapshotMove
      ? cashMoveReserved
        ? copy.kpi.cashSnapshotMoveReserved(
            cashSnapshotMove.accountName,
            "••••",
            "••••",
          )
        : copy.kpi.cashSnapshotMove(cashSnapshotMove.accountName, "••••")
      : null;

  const totalAumText = formatMoney(
    data.totalAum,
    baseCurrency,
    preciseMoney,
    formatLocale,
  );
  const dayTone = dayUp ? "gold" : "crimson";
  const openTone =
    hasOpenPnl && openPnl !== 0 ? (openPnl > 0 ? "gold" : "crimson") : "muted";
  const realizedTone =
    hasRealized && realizedYtdPnl !== 0
      ? realizedYtdPnl > 0
        ? "gold"
        : "crimson"
      : "muted";
  const untitled = afterHero != null;

  return (
    <div
      className={cn(
        "bridge-wealth-hero-block",
        isCompact ? "bridge-wealth-hero-block--compact" : null,
        className,
      )}
    >
      <div
        className={cn(
          "bridge-wealth-hero bridge-kpi",
          (untitled || showAmountToggle) && "bridge-wealth-hero--bare",
        )}
      >
        {showAmountToggle ? (
          <>
            <div className="bridge-wealth-hero__label-row">
              <p className="bridge-wealth-hero__eyebrow">
                {eyebrow ?? copy.kpi.wealthLabel}
              </p>
              <button
                type="button"
                className="bridge-wealth-hero__eye captain-focus-ring"
                aria-pressed={amountsHidden}
                aria-label={
                  amountsHidden ? copy.kpi.showAmount : copy.kpi.hideAmount
                }
                onClick={() => setAmountsHidden(!amountsHidden)}
              >
                {amountsHidden ? (
                  <EyeOff className="size-[1.125rem]" aria-hidden />
                ) : (
                  <Eye className="size-[1.125rem]" aria-hidden />
                )}
              </button>
              {labelEnd}
            </div>
            <p
              className="bridge-wealth-hero__value font-mono font-semibold tabular-nums tracking-tight bridge-wealth-hero__value--gold"
              translate="no"
              title={maskAmounts ? undefined : totalAumText}
            >
              {maskAmounts ? (
                <BridgePrivacyDots dots="••••••" />
              ) : (
                <FormattedAmount
                  text={totalAumText}
                  surface="hero"
                  zero="figure"
                />
              )}
            </p>
          </>
        ) : untitled ? (
          <>
            <p className="sr-only">{totalAumLabel}</p>
            <p
              className="bridge-wealth-hero__value font-mono font-semibold tabular-nums tracking-tight text-[var(--captain-gold)]"
              translate="no"
              title={totalAumText}
            >
              <FormattedAmount
                text={totalAumText}
                surface="hero"
                zero="figure"
              />
            </p>
          </>
        ) : (
          <>
            <div className="bridge-wealth-hero__label-row">
              <p className="captain-type-label text-muted-foreground">
                {totalAumLabel}
              </p>
            </div>
            <p
              className="bridge-wealth-hero__value font-mono font-semibold tabular-nums tracking-tight text-[var(--captain-gold)]"
              translate="no"
              title={totalAumText}
            >
              <FormattedAmount
                text={totalAumText}
                surface="hero"
                zero="figure"
              />
            </p>
          </>
        )}
        {underTotal}
        {/*
          Vermögen dashboard (2026-12-21, mockup F): one change line
          shows, the chip's window. „Heute“ waits behind the ⓘ on it and
          opens on hover, tap or focus; screen readers still hear it.
        */}
        <div
          className="bridge-wealth-hero__deltas"
          data-today-open={todayOpen ? "1" : undefined}
        >
          {showAmountToggle &&
          showDayChange &&
          todayAmountText &&
          todayPctText ? (
            // Line 1 as before #330: `+362 € · ▲0,1 % Heute · AMZN · GOOG`.
            <p
              id={todayPanelId}
              className={cn(
                "bridge-wealth-hero__delta font-mono font-semibold tabular-nums tracking-tight",
                DELTA_TONE_CLASS[todayTone],
              )}
              translate="no"
              data-uebersicht-delta="today"
            >
              {maskAmounts ? (
                <BridgePrivacyDots />
              ) : (
                <FormattedAmount text={todayAmountText} zero="figure" />
              )}
              <span className="bridge-wealth-hero__delta-sep" aria-hidden>
                ·
              </span>
              {/* A % is not an amount: it stays visible when the eye is on. */}
              <DeltaPct text={todayPctText} tone={todayTone} />
              <span className="bridge-wealth-hero__today captain-amount-copy">
                {copy.kpi.today}
              </span>
              {!maskAmounts && headerDriversLine ? (
                <>
                  <span
                    className="bridge-wealth-hero__delta-sep bridge-wealth-hero__drivers-sep captain-type-meta captain-amount-copy"
                    aria-hidden
                  >
                    ·
                  </span>
                  <span className="bridge-wealth-hero__drivers captain-type-meta captain-amount-copy">
                    <span className="sr-only">{headerDriversLine}</span>
                    {headerDrivers.map((item, index) => (
                      <Fragment key={item.href}>
                        {index > 0 ? (
                          <span
                            className="bridge-wealth-hero__delta-sep"
                            aria-hidden
                          >
                            ·
                          </span>
                        ) : null}
                        <Link
                          href={item.href}
                          className="bridge-wealth-hero__driver captain-focus-ring rounded-sm"
                          aria-label={copy.kpi.dayDriverOpenAria(
                            captainCoinTicker(item.symbol),
                          )}
                        >
                          {captainCoinTicker(item.symbol)}
                        </Link>
                      </Fragment>
                    ))}
                  </span>
                </>
              ) : null}
            </p>
          ) : null}
          {showAmountToggle && rangeSummary && rangePctText ? (
            // Line 2 (value map §3): `▼5,4 % im Zeitraum`. Follows the chip.
            <p
              className="bridge-wealth-hero__period font-mono"
              translate="no"
              data-uebersicht-delta="range"
            >
              {rangeTone === "flat" ? (
                <span className="bridge-wealth-hero__period-flat captain-amount-copy">
                  {rangePctText}
                </span>
              ) : (
                <span className={DELTA_TONE_CLASS[rangeTone]}>
                  <FormattedAmount text={rangePctText} zero="figure" />
                </span>
              )}
              {/* Names the window the chips set: „30 Tage“, „seit 01.07.2026“. */}
              <span className="bridge-wealth-hero__period-label font-sans">
                {formatUebersichtRangeLabel(
                  rangeSummary,
                  uebersicht,
                  formatLocale,
                )}
              </span>
              {showDayChange && todayAmountText && todayPctText ? (
                <button
                  type="button"
                  className="bridge-wealth-hero__today-toggle captain-focus-ring"
                  aria-label={copy.kpi.today}
                  aria-expanded={todayOpen}
                  aria-controls={todayPanelId}
                  onClick={() => setTodayOpen((open) => !open)}
                >
                  <Info className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
        {!showAmountToggle && showDayChange && dayAmountLabel && dayPctLabel ? (
          <p
            className={cn(
              "bridge-wealth-hero__delta font-mono font-semibold tabular-nums tracking-tight",
              !maskAmounts && dayTone === "gold" && "captain-text-gold",
              !maskAmounts && dayTone === "crimson" && "captain-text-crimson",
              maskAmounts && "text-muted-foreground",
            )}
            translate="no"
          >
            {maskAmounts ? (
              <>
                <span className="bridge-wealth-hero__mask" aria-hidden>
                  ••••
                </span>
                <span className="sr-only">
                  {dayAmountLabel} · {dayPctLabel}
                </span>
              </>
            ) : (
              <>
                <FormattedAmount text={dayAmountLabel} zero="figure" />
                <span className="bridge-wealth-hero__delta-sep">·</span>
                <FormattedAmount text={dayPctLabel} zero="figure" />
              </>
            )}
            {showAmountToggle ? (
              <span className="bridge-wealth-hero__today captain-amount-copy">
                {copy.kpi.today}
              </span>
            ) : null}
            {!maskAmounts && dayDriverItems.length > 0 ? (
              <>
                <span className="bridge-wealth-hero__delta-sep bridge-wealth-hero__drivers-sep captain-type-meta captain-amount-copy">
                  ·
                </span>
                <span className="bridge-wealth-hero__drivers captain-type-meta captain-amount-copy">
                  <span className="sr-only">
                    {copy.kpi.dayDriversAria(dayDriversLine)}
                  </span>
                  {dayDriverItems.map((item, index) => (
                    <Fragment key={item.href}>
                      {index > 0 ? (
                        <span
                          className={cn(
                            "bridge-wealth-hero__delta-sep",
                            index >= 2 && "bridge-wealth-hero__driver--extra",
                          )}
                          aria-hidden
                        >
                          ·
                        </span>
                      ) : null}
                      <Link
                        href={item.href}
                        className={cn(
                          "bridge-wealth-hero__driver captain-focus-ring rounded-sm",
                          index >= 2 && "bridge-wealth-hero__driver--extra",
                        )}
                        aria-label={copy.kpi.dayDriverOpenAria(
                          captainCoinTicker(item.symbol),
                        )}
                      >
                        {captainCoinTicker(item.symbol)}
                      </Link>
                    </Fragment>
                  ))}
                </span>
              </>
            ) : null}
          </p>
        ) : null}
        {data.fxRateMissing ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.kpi.fxMissingCount(data.fxMissingCount ?? 1)}
          </p>
        ) : null}
        {bookedSaleLine ? (
          <p
            className="captain-type-chrome text-muted-foreground"
            data-booked-sale-still-held=""
          >
            {maskAmounts ? (
              <>
                <span aria-hidden>{bookedSaleMaskedLine}</span>
                <span className="sr-only">
                  {bookedSaleSymbol
                    ? copy.kpi.bookedSaleStillHeld(
                        bookedSaleSymbol,
                        uebersicht.amountHidden,
                      )
                    : copy.kpi.bookedSalesStillHeld(uebersicht.amountHidden)}
                </span>
              </>
            ) : (
              bookedSaleLine
            )}
          </p>
        ) : null}
        {unsettledLine ? (
          <p
            className="captain-type-chrome text-muted-foreground"
            data-pending-settlement={unsettledKind ?? undefined}
          >
            {maskAmounts ? (
              <>
                <span aria-hidden>{unsettledMaskedLine}</span>
                <span className="sr-only">
                  {unsettledKind === "buy"
                    ? copy.kpi.unsettledCashBuy(uebersicht.amountHidden)
                    : unsettledKind === "sell"
                      ? copy.kpi.unsettledCashSell(uebersicht.amountHidden)
                      : copy.kpi.unsettledCashNet(uebersicht.amountHidden)}
                </span>
              </>
            ) : (
              unsettledLine
            )}
          </p>
        ) : null}
        {cashMoveLine ? (
          <p
            className="captain-type-chrome text-muted-foreground"
            data-cash-snapshot-move={cashMoveReserved ? "reserved" : "move"}
          >
            {maskAmounts ? (
              <>
                <span aria-hidden>{cashMoveMaskedLine}</span>
                <span className="sr-only">
                  {cashSnapshotMove && cashMoveReserved
                    ? copy.kpi.cashSnapshotMoveReserved(
                        cashSnapshotMove.accountName,
                        uebersicht.amountHidden,
                        uebersicht.amountHidden,
                      )
                    : copy.kpi.cashSnapshotMove(
                        cashSnapshotMove?.accountName ?? "",
                        uebersicht.amountHidden,
                      )}
                </span>
              </>
            ) : (
              cashMoveLine
            )}
          </p>
        ) : null}
      </div>

      {afterHero}

      {showTreasury && data.treasury ? (
        <BridgeTreasurySection
          treasury={data.treasury}
          preciseMoney={preciseMoney}
        />
      ) : showTreasury ? (
        <div className="bridge-wealth-sleeves">
          <ul className="bridge-wealth-sleeves__list">
            <li className="bridge-wealth-sleeves__item">
              <span className="bridge-wealth-sleeves__name">
                <span className="bridge-wealth-sleeves__label">
                  {copy.kpi.btcWeight}
                </span>
              </span>
              <span className="bridge-wealth-sleeves__figures">
                <span className="bridge-wealth-sleeves__amount font-mono font-semibold tabular-nums">
                  <FormattedAmount
                    text={formatPercentPoints(data.btcWeightPct, formatLocale)}
                  />
                </span>
              </span>
            </li>
          </ul>
        </div>
      ) : null}

      {showPnl && hasPnlActivity ? (
        <div className="bridge-wealth-pnl">
          <WealthPnlFigure
            label={copy.kpi.unrealizedPnl}
            value={
              hasOpenPnl
                ? formatSignedMoneyCompact(openPnl, baseCurrency, formatLocale)
                : "—"
            }
            hint={openPctHint}
            tone={openTone}
            title={hasOpenPnl ? undefined : copy.kpi.unrealizedPnlUnknown}
            masked={maskAmounts}
          />
          <WealthPnlFigure
            label={realizedLabel}
            value={
              hasRealized
                ? formatSignedMoneyCompact(
                    realizedYtdPnl,
                    baseCurrency,
                    formatLocale,
                  )
                : "—"
            }
            hint={realizedYtdPctHint}
            tone={realizedTone}
            title={
              realizedAllTimeCaption ??
              (hasRealized ? copy.kpi.realizedEmpty : undefined)
            }
            masked={maskAmounts}
          />
        </div>
      ) : null}
    </div>
  );
}
