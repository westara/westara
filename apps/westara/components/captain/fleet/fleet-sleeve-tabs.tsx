"use client";

import type { CSSProperties, ReactNode } from "react";

import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatMoney,
  formatPctValue,
  formatSignedPct,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import type { FleetAllocationSegment } from "@/lib/captain/fleet/fleet-hero-shared";
import {
  type FleetViewMode,
  fleetPnlClass,
} from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";

type SleeveSegmentStyle = CSSProperties & {
  "--fleet-sleeve-share"?: number;
};

export type FleetSleeveFilterItem = {
  id: FleetViewMode;
  title: string;
  /** Share of the book. Alle has none. */
  weightPct?: number;
  /** Sleeve value in the base currency. Shown on hover. */
  marketValue?: number | null;
  shortcut?: string;
};

/**
 * Where the money sits, as one thin bar. A picture, not a control: it lives in
 * the Holdings answer card, and the sleeve tabs carry the same shares as text.
 */
export function FleetAllocBar({
  segments,
}: {
  segments: readonly FleetAllocationSegment[];
}) {
  if (segments.length < 2) return null;
  return (
    <div className="fleet-alloc-bar" aria-hidden data-testid="fleet-alloc-bar">
      {segments.map((segment) => (
        <span
          key={segment.id}
          className="fleet-alloc-bar__seg"
          data-sleeve={segment.id}
          style={
            {
              "--fleet-sleeve-share": segment.weightPct,
            } as SleeveSegmentStyle
          }
        />
      ))}
    </div>
  );
}

/**
 * Facts under the selected sleeve. Each fact stays on one line; the row
 * wraps only at ` · `.
 */
function SleeveDetailSeg({
  children,
  sepAfter = false,
}: {
  children: ReactNode;
  sepAfter?: boolean;
}) {
  return (
    <span className="fleet-sleeve-detail__seg">
      {children}
      {sepAfter ? (
        <span className="fleet-sleeve-detail__dot" aria-hidden>
          {" · "}
        </span>
      ) : null}
    </span>
  );
}

/** One grey line under the bar. Absent for Alle. */
export type FleetSleeveDetailLine = {
  /** Null when a sleeve total is incomplete (a line has no base amount). */
  marketValue: number | null;
  quantityLabel?: string;
  /** Signed day move. Omitted from the line when null. */
  dayChange?: number | null;
  /** Day move as a percent of yesterday’s sleeve value. */
  dayChangePct?: number | null;
  unrealizedPnl?: number | null;
  unrealizedPct?: number | null;
};

type FleetSleeveTabsProps = {
  items: readonly FleetSleeveFilterItem[];
  active: FleetViewMode;
  detail: FleetSleeveDetailLine | null;
  baseCurrency: string;
  onChange: (mode: FleetViewMode) => void;
};

export function FleetSleeveTabs({
  items,
  active,
  detail,
  baseCurrency,
  onChange,
}: FleetSleeveTabsProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const hero = fleetCopy.hero;

  if (items.length === 0) return null;

  const whole = (value: number) =>
    formatMoney(value, portfolioBase, false, formatLocale);
  const signedWhole = (value: number, pct?: number | null) => {
    const amount = value > 0 ? `+${whole(value)}` : whole(value);
    const text =
      pct == null
        ? amount
        : `${amount} (${formatSignedPct(pct, formatLocale)})`;
    return protectNumericDisplay(text);
  };

  const sleeves = items.filter((item) => item.id !== "all");
  if (sleeves.length === 0) return null;

  const detailAmount =
    detail?.marketValue == null ? null : whole(detail.marketValue);
  const detailPlain = !detail
    ? null
    : [
        detailAmount,
        detail.quantityLabel ?? null,
        detail.dayChange != null
          ? `${fleetCopy.sectionDayChange} ${signedWhole(detail.dayChange, detail.dayChangePct)}`
          : null,
        detail.unrealizedPnl != null
          ? `${fleetCopy.statusStrip.unrealizedPnl} ${signedWhole(detail.unrealizedPnl, detail.unrealizedPct)}`
          : null,
      ]
        .filter((part): part is string => Boolean(part))
        .join(" · ");

  const tabTitle = (item: FleetSleeveFilterItem) =>
    [
      item.marketValue == null ? null : whole(item.marketValue),
      item.shortcut ?? null,
    ]
      .filter((part): part is string => Boolean(part))
      .join(" · ") || undefined;

  return (
    <div className="fleet-sleeve-filter min-w-0">
      <fieldset
        className="fleet-sleeve-tabs"
        aria-label={hero.sleeveFilterAria}
        data-testid="fleet-sleeve-tabs"
      >
        {items.map((item) => {
          const selected = item.id === active;
          const weightText =
            item.weightPct == null
              ? null
              : formatPctValue(item.weightPct, formatLocale);
          const label = weightText ? `${item.title} ${weightText}` : item.title;
          return (
            <button
              key={item.id}
              type="button"
              id={`fleet-sleeve-tab-${item.id}`}
              aria-pressed={selected}
              aria-controls={`fleet-sleeve-panel-${item.id}`}
              aria-label={
                selected && detailPlain ? `${label}. ${detailPlain}` : label
              }
              title={tabTitle(item)}
              data-testid={`fleet-sleeve-tab-${item.id}`}
              data-sleeve={item.id}
              className="fleet-sleeve-tab captain-focus-ring"
              onClick={() =>
                onChange(selected && item.id !== "all" ? "all" : item.id)
              }
            >
              {item.id === "all" ? null : (
                <span className="fleet-sleeve-tab__dot" aria-hidden />
              )}
              <span className="fleet-sleeve-tab__name">{item.title}</span>
              {weightText ? (
                <span className="fleet-sleeve-tab__share font-mono tabular-nums">
                  <FormattedAmount text={weightText} />
                </span>
              ) : null}
            </button>
          );
        })}
      </fieldset>
      {detail ? (
        <p
          className="fleet-sleeve-detail captain-type-meta"
          data-testid="fleet-sleeve-detail"
        >
          {detail.marketValue == null ? null : (
            <SleeveDetailSeg
              sepAfter={
                detail.quantityLabel != null ||
                detail.dayChange != null ||
                detail.unrealizedPnl != null
              }
            >
              <FormattedAmount
                text={whole(detail.marketValue)}
                zero="figure"
                announce={false}
              />
            </SleeveDetailSeg>
          )}
          {detail.quantityLabel ? (
            <SleeveDetailSeg
              sepAfter={
                detail.dayChange != null || detail.unrealizedPnl != null
              }
            >
              <FormattedNumericText
                text={detail.quantityLabel}
                announce={false}
              />
            </SleeveDetailSeg>
          ) : null}
          {detail.dayChange != null ? (
            <SleeveDetailSeg sepAfter={detail.unrealizedPnl != null}>
              {fleetCopy.sectionDayChange}{" "}
              <span className={fleetPnlClass(detail.dayChange)}>
                <FormattedNumericText
                  text={signedWhole(detail.dayChange, detail.dayChangePct)}
                  zero="figure"
                  announce={false}
                />
              </span>
            </SleeveDetailSeg>
          ) : null}
          {detail.unrealizedPnl != null ? (
            <SleeveDetailSeg>
              {fleetCopy.statusStrip.unrealizedPnl}{" "}
              <span className={fleetPnlClass(detail.unrealizedPnl)}>
                <FormattedNumericText
                  text={signedWhole(detail.unrealizedPnl, detail.unrealizedPct)}
                  zero="figure"
                  announce={false}
                />
              </span>
            </SleeveDetailSeg>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
