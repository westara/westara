"use client";

import { Bitcoin, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type CSSProperties, useSyncExternalStore } from "react";
import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import {
  BRIDGE_RECENT_TRADES_FILTER_DEFAULT,
  type BridgeRecentActivityRow,
  type BridgeRecentActivitySnapshot,
  bridgeRecentActivityTileCategory,
  bridgeRecentBookingAmountText,
  bridgeTradeMark,
  formatBridgeRecentActivityWhisper,
  isBridgeTradeExecutionType,
  readBridgeRecentTradesFilter,
  subscribeBridgeRecentTradesFilter,
  writeBridgeRecentTradesFilter,
} from "@/lib/captain/bridge/bridge-recent-activity-shared";
import {
  bridgeTradeQuantityUnit,
  formatBridgeTradeAmountLabel,
  formatBridgeTradePriceLabel,
  formatBridgeTradeQuantityLabel,
  formatBridgeTradeSubline,
} from "@/lib/captain/bridge/bridge-trade-display-shared";

import { isUncategorizedBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import { WESTARA_CATEGORY_TILE_DESIGN } from "@/lib/captain/budget/budget-category-tiles-shared";
import { formatBudgetInboxDayMeta } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type BridgeRecentActivityProps = {
  snapshot: BridgeRecentActivitySnapshot;
  /** Bookings stay with the household. Trades sit beside Allokation. */
  variant?: "mixed" | "bookings" | "trades";
  /**
   * Vermögen dashboard (2026-12-21, mockup F): a trade's quiet line
   * says only what and when („Verkauf · 16.12.“); shares, price and depot
   * stay in the hover title and the spoken name.
   */
  leanTrades?: boolean;
};

/** Quiet wash onto the card: BTC keeps orange, XBT keeps navy, equities stay neutral Espresso. */
function tradePlateStyle(
  tint: string,
  tone: "btc" | "xbt" | "equity",
): CSSProperties | undefined {
  if (tone === "equity") return undefined;
  const tile = WESTARA_CATEGORY_TILE_DESIGN;
  return {
    backgroundColor: `color-mix(in srgb, ${tint} ${tile.washMixPct}%, var(--card))`,
  };
}

function BridgeTradeMarkTile({ symbol }: { symbol: string }) {
  const mark = bridgeTradeMark(symbol);
  return (
    <span
      className={cn(
        "bridge-trade-mark",
        mark.tone === "btc" && "bridge-trade-mark--btc",
        mark.tone === "xbt" && "bridge-trade-mark--xbt",
        mark.tone === "equity" && "bridge-trade-mark--equity",
      )}
      style={tradePlateStyle(mark.tint, mark.tone)}
      aria-hidden
    >
      {mark.tone === "btc" ? (
        <Bitcoin className="bridge-trade-mark__btc" strokeWidth={1.75} />
      ) : (
        mark.letters
      )}
    </span>
  );
}

function BookingPersonPill({
  initials,
  name,
}: {
  initials: string;
  name: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        className="bridge-recent-activity-avatar"
        aria-label={name}
      >
        {initials}
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}

/** Income green; normal expenses stay neutral with the minus sign (not red). */
function amountToneClass(amount: number): string {
  if (amount > 0) return CAPTAIN_STATUS_POSITIVE_TEXT;
  return "text-foreground";
}

function tradeSublineParts(
  row: BridgeRecentActivityRow,
  input: {
    typeLabel: string;
    sharesLabel: string;
    atLabel: string;
    formatLocale: string;
    fallbackCurrency: string;
    dateLabel: string | null;
  },
) {
  const quantityLabel = formatBridgeTradeQuantityLabel({
    quantity: row.quantity,
    unit: bridgeTradeQuantityUnit(
      row.symbol ?? row.displayTicker ?? "",
      input.sharesLabel,
    ),
    formatLocale: input.formatLocale,
  });
  const priceLabel = formatBridgeTradePriceLabel({
    price: row.unitPrice,
    currency: row.tradeCurrency ?? input.fallbackCurrency,
    formatLocale: input.formatLocale,
  });
  const shared = {
    typeLabel: input.typeLabel,
    atLabel: input.atLabel,
    personLabel: row.personLabel,
    brokerLabel: row.accountName,
    dateLabel: input.dateLabel,
  };
  return {
    full: { ...shared, quantityLabel, priceLabel },
    masked: { ...shared, quantityLabel: null, priceLabel: null },
  };
}

function TradeInstrumentTitle({
  ticker,
  name,
  fallback,
}: {
  ticker: string;
  name: string;
  fallback: string;
}) {
  if (ticker && name) {
    return (
      <>
        <span className="bridge-allocation-legend-name__ticker text-muted-foreground">
          {ticker}
        </span>
        <span className="bridge-allocation-legend-name__rest">{name}</span>
      </>
    );
  }
  return ticker || name || fallback;
}

export function BridgeRecentActivity({
  snapshot,
  variant = "mixed",
  leanTrades = false,
}: BridgeRecentActivityProps) {
  const copy = useBridgeCopy();
  const { categoryLabel } = useBudgetCopy();
  const tReview = useTranslations("budget.review");
  const { signed, currency } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  const formatLocale = useFormatLocale();
  const charts = copy.charts;
  const tradesFilter = useSyncExternalStore(
    subscribeBridgeRecentTradesFilter,
    readBridgeRecentTradesFilter,
    () => BRIDGE_RECENT_TRADES_FILTER_DEFAULT,
  );
  const tradeExecutions = snapshot.tradeExecutions ?? [];
  const hasMixedTradeTypes =
    variant === "trades" &&
    tradeExecutions.length > 0 &&
    snapshot.trades.some((row) => !isBridgeTradeExecutionType(row.detail));
  const activeTrades =
    hasMixedTradeTypes && tradesFilter === "trades"
      ? tradeExecutions
      : snapshot.trades;
  const rows =
    variant === "bookings"
      ? snapshot.bookings
      : variant === "trades"
        ? activeTrades
        : snapshot.rows;
  const title =
    variant === "bookings"
      ? charts.recentBookings
      : variant === "trades"
        ? charts.recentTrades
        : charts.recentActivity;
  const aria =
    variant === "bookings"
      ? charts.recentBookingsAria
      : variant === "trades"
        ? charts.recentTradesAria
        : charts.recentActivityAria;
  const headingId = `bridge-recent-activity-heading-${variant}`;
  const allLabel = copy.kpi.accountsAll;
  const allHref =
    variant === "bookings"
      ? snapshot.actualsHref
      : variant === "trades"
        ? snapshot.logbookHref
        : null;

  const emptyTrades = rows.length === 0 && variant === "trades";
  if (rows.length === 0 && !emptyTrades) return null;

  return (
    <section
      className={cn(
        "bridge-panel bridge-recent-activity-section",
        emptyTrades && "bridge-recent-activity-section--empty",
      )}
      aria-labelledby={headingId}
      data-bridge-recent-activity={variant}
    >
      <div className="bridge-instrument-header w-full">
        <div className="bridge-instrument-header__copy">
          <p
            className="bridge-section-label bridge-instrument-header__title"
            id={headingId}
          >
            {title}
          </p>
          <p className="sr-only">{aria}</p>
        </div>
        {allHref && !emptyTrades ? (
          <div className="bridge-instrument-header__mode bridge-recent-activity-header-tools">
            {hasMixedTradeTypes ? (
              <>
                <BridgeInstrumentModeToggle
                  className="bridge-recent-activity-filter"
                  ariaLabel={charts.recentTradesFilterAria}
                  value={tradesFilter}
                  onChange={writeBridgeRecentTradesFilter}
                  options={[
                    { id: "trades", label: charts.recentTradesFilterTrades },
                    { id: "all", label: allLabel },
                  ]}
                />
                <Link
                  href={allHref}
                  className="bridge-recent-activity-link bridge-recent-activity-link--icon captain-focus-ring"
                  aria-label={charts.recentActivityViewLogbook}
                  title={charts.recentActivityViewLogbook}
                >
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </>
            ) : (
              <Link
                href={allHref}
                className="bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
              >
                {allLabel}
              </Link>
            )}
          </div>
        ) : null}
      </div>

      {emptyTrades ? (
        <div className="bridge-recent-activity-empty">
          <p className="bridge-recent-activity-empty__copy captain-type-meta">
            {charts.recentTradesEmpty}
          </p>
          <div className="bridge-recent-activity-empty__rows" aria-hidden>
            {(["a", "b", "c"] as const).map((id) => (
              <div key={id} className="bridge-recent-activity-empty__row">
                <span className="bridge-recent-activity-empty__mark" />
                <span className="bridge-recent-activity-empty__title" />
                <span className="bridge-recent-activity-empty__amount" />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {emptyTrades ? null : (
        <ul
          className={cn(
            "bridge-recent-activity-list",
            variant === "trades" && "bridge-recent-activity-list--trades",
          )}
        >
          {rows.map((row) => {
            const isTrade = row.kind === "logbook";
            const detail =
              row.kind === "actuals"
                ? categoryLabel(row.detail)
                : charts.recentActivityType(row.detail);
            const amountLabel = isTrade
              ? formatBridgeTradeAmountLabel(row.amount, currency, formatLocale)
              : signed(row.amount);
            const dayMeta =
              row.kind === "actuals"
                ? formatBudgetInboxDayMeta(row.date, formatLocale)
                : formatDate(row.date, formatLocale);
            const tradeParts = isTrade
              ? tradeSublineParts(row, {
                  typeLabel: detail,
                  sharesLabel: charts.recentTradeShares,
                  atLabel: charts.recentTradeAt,
                  formatLocale,
                  fallbackCurrency: currency,
                  dateLabel: dayMeta === "—" ? null : dayMeta,
                })
              : null;
            const tradeSublineFull = tradeParts
              ? formatBridgeTradeSubline(tradeParts.full)
              : null;
            const tradeSublineVisual = tradeParts
              ? formatBridgeTradeSubline(
                  amountsHidden ? tradeParts.masked : tradeParts.full,
                )
              : null;
            const subline = isTrade
              ? leanTrades
                ? [detail, dayMeta === "—" ? null : dayMeta]
                    .filter(Boolean)
                    .join(" · ")
                : tradeSublineVisual
              : formatBridgeRecentActivityWhisper(detail, dayMeta);
            // Say what is missing: the row opens the booking to set it.
            const asksCategory =
              row.kind === "actuals" &&
              isUncategorizedBudgetCategory(row.detail);
            const personName = row.personLabel?.trim() || "";
            const showPersonPill =
              variant === "bookings" &&
              row.kind === "actuals" &&
              snapshot.showPersonPills &&
              Boolean(row.personInitials?.trim()) &&
              Boolean(personName);
            const spokenTrade =
              [row.displayTicker, row.displayName].filter(Boolean).join(" ") ||
              row.title;
            const openAria = isTrade
              ? [
                  charts.recentActivityOpenAria(spokenTrade),
                  // Eye on: no raw amount in the link name.
                  amountsHidden ? tradeSublineVisual : tradeSublineFull,
                  amountsHidden ? amountHiddenLabel : amountLabel,
                ]
                  .filter(Boolean)
                  .join(". ")
              : showPersonPill
                ? `${charts.recentActivityOpenAria(row.title)}. ${personName}`
                : charts.recentActivityOpenAria(row.title);
            const bookingAmount =
              variant === "bookings" && !isTrade
                ? bridgeRecentBookingAmountText(amountLabel)
                : null;
            return (
              <li key={row.id}>
                <Link
                  href={row.href}
                  className="bridge-recent-activity-row captain-focus-ring"
                  aria-label={openAria}
                >
                  <span className="bridge-recent-activity-icon">
                    {isTrade ? (
                      <BridgeTradeMarkTile
                        symbol={row.symbol || row.displayTicker || row.title}
                      />
                    ) : (
                      <BudgetCategoryTile
                        category={bridgeRecentActivityTileCategory(row)}
                        flow={
                          row.kind === "actuals"
                            ? row.amount > 0
                              ? "income"
                              : "expense"
                            : undefined
                        }
                      />
                    )}
                  </span>
                  <p className="bridge-recent-activity-title">
                    {isTrade ? (
                      <TradeInstrumentTitle
                        ticker={row.displayTicker ?? ""}
                        name={row.displayName ?? ""}
                        fallback={row.title}
                      />
                    ) : (
                      row.title
                    )}
                  </p>
                  <p
                    className={cn(
                      "bridge-recent-activity-amount tabular-nums",
                      isTrade
                        ? "bridge-recent-activity-amount--plain"
                        : variant === "bookings"
                          ? null
                          : "font-mono",
                      !amountsHidden &&
                        (isTrade
                          ? !isBridgeTradeExecutionType(row.detail)
                            ? "text-muted-foreground"
                            : row.amount > 0
                              ? "bridge-recent-activity-amount--inflow"
                              : "text-foreground"
                          : amountToneClass(row.amount)),
                      amountsHidden && "text-muted-foreground",
                    )}
                    translate={isTrade ? "no" : undefined}
                  >
                    {amountsHidden ? (
                      <BridgePrivacyDots text={amountLabel} />
                    ) : isTrade ? (
                      amountLabel
                    ) : bookingAmount != null ? (
                      bookingAmount
                    ) : (
                      <FormattedAmount
                        text={amountLabel}
                        announce={false}
                        zero="figure"
                      />
                    )}
                  </p>
                  {subline ? (
                    <p
                      className={cn(
                        "bridge-recent-activity-meta captain-type-meta",
                        isTrade && "tabular-nums",
                      )}
                      title={
                        (amountsHidden
                          ? tradeSublineVisual
                          : tradeSublineFull) || subline
                      }
                      translate={isTrade ? "no" : undefined}
                    >
                      {asksCategory ? (
                        <>
                          <span className="text-[var(--gold-text)]">
                            {tReview("choose")}
                          </span>
                          {dayMeta === "—" ? null : ` · ${dayMeta}`}
                        </>
                      ) : (
                        subline
                      )}
                    </p>
                  ) : null}
                  {showPersonPill ? (
                    <BookingPersonPill
                      initials={row.personInitials ?? ""}
                      name={personName}
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {variant === "mixed" ? (
        <p className="bridge-recent-activity-footer">
          {snapshot.hasActuals ? (
            <Link
              href={snapshot.actualsHref}
              className="bridge-recent-activity-link captain-focus-ring"
            >
              {charts.recentActivityViewActuals}
            </Link>
          ) : null}
          {snapshot.hasActuals && snapshot.hasLogbook ? (
            <span className="bridge-recent-activity-footer-sep" aria-hidden>
              ·
            </span>
          ) : null}
          {snapshot.hasLogbook ? (
            <Link
              href={snapshot.logbookHref}
              className="bridge-recent-activity-link captain-focus-ring"
            >
              {charts.recentActivityViewLogbook}
            </Link>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}
