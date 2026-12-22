"use client";

import { Bitcoin } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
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
  type BridgeRecentActivityRow,
  type BridgeRecentActivitySnapshot,
  bridgeRecentActivityTileCategory,
  bridgeRecentBookingAmountText,
  bridgeTradeMark,
  formatBridgeRecentActivityWhisper,
} from "@/lib/captain/bridge/bridge-recent-activity-shared";
import {
  bridgeTradeQuantityUnit,
  formatBridgeTradeAmountLabel,
  formatBridgeTradePriceLabel,
  formatBridgeTradeQuantityLabel,
  formatBridgeTradeSubline,
} from "@/lib/captain/bridge/bridge-trade-display-shared";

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

/** Same wash as a category tile, onto the card so the plate is not a hole. */
function tradePlateStyle(tint: string, tone: "btc" | "equity"): CSSProperties {
  const tile = WESTARA_CATEGORY_TILE_DESIGN;
  const backgroundColor = `color-mix(in srgb, ${tint} ${tile.washMixPct}%, var(--card))`;
  if (tone === "btc") return { backgroundColor };
  return {
    backgroundColor,
    color: `color-mix(in srgb, ${tint} ${tile.glyphMixPct}%, var(--foreground))`,
  };
}

function BridgeTradeMarkTile({ symbol }: { symbol: string }) {
  const mark = bridgeTradeMark(symbol);
  return (
    <span
      className={cn(
        "bridge-trade-mark",
        mark.tone === "btc" && "bridge-trade-mark--btc",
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
  const { signed, currency } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  const formatLocale = useFormatLocale();
  const charts = copy.charts;
  const rows =
    variant === "bookings"
      ? snapshot.bookings
      : variant === "trades"
        ? snapshot.trades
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
          <Link
            href={allHref}
            className="bridge-instrument-header__mode bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
          >
            {allLabel}
          </Link>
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
                ? formatBudgetInboxDayMeta(row.date)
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
                        symbol={row.displayTicker || row.symbol || row.title}
                      />
                    ) : (
                      <BudgetCategoryTile
                        category={bridgeRecentActivityTileCategory(row)}
                        plate="card"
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
                          ? "text-foreground"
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
                      {subline}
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
