/** Client-safe sticky bar treasury allocation label. */

import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import {
  DEFAULT_FORMAT_LOCALE,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";

export type BarTreasuryPct = {
  equitiesPct: number;
  cashPct: number;
  btcPct: number;
  /** BLAKE2b XBT. Omitted or zero draws no slice. */
  xbtPct?: number;
  /** Distinct cash ISO codes — drives smart cash word in the allocation line. */
  cashCurrencies?: string[];
};

/** The bar shows one Bitcoin share: Bitcoin BTC and Bitcoin XBT together. */
export function barTreasuryWithOneBitcoin(
  treasury: BarTreasuryPct,
): BarTreasuryPct {
  return {
    ...treasury,
    btcPct: treasury.btcPct + Math.max(0, treasury.xbtPct ?? 0),
    xbtPct: 0,
  };
}

/** The book holds Bitcoin XBT only: its one share must name the coin. */
export function isBarXbtOnly(treasury: BarTreasuryPct): boolean {
  return (treasury.xbtPct ?? 0) > 0 && treasury.btcPct === 0;
}

/**
 * "Bitcoin" is the same Latin word in every locale's line: the last one
 * becomes "Bitcoin XBT" unless it already names a coin.
 */
function nameXbtOnlyShare(line: string): string {
  const last = [...line.matchAll(/(?<![A-Za-z])Bitcoin(?![A-Za-z])/g)].at(-1);
  if (last?.index == null) return line;
  const end = last.index + "Bitcoin".length;
  if (/^ (?:XBT|BTC)(?![A-Za-z])/.test(line.slice(end))) return line;
  return `${line.slice(0, end)} XBT${line.slice(end)}`;
}

const ALLOCATION_SEGMENT_SEPARATOR = " · ";

function isZeroPercentPoints(pct: number): boolean {
  return !Number.isFinite(pct) || Math.round(pct * 10) <= 0;
}

function activeAllocationTemplate(
  template: string,
  treasury: BarTreasuryPct,
  combinedBtcPct: number,
): string {
  const segments = template.split(ALLOCATION_SEGMENT_SEPARATOR);
  if (segments.length <= 1) return template;
  const kept = segments.filter((segment) => {
    if (segment.includes("{equities}")) {
      return !isZeroPercentPoints(treasury.equitiesPct);
    }
    if (segment.includes("{cash}")) {
      return !isZeroPercentPoints(treasury.cashPct);
    }
    if (segment.includes("{btc}")) {
      return !isZeroPercentPoints(combinedBtcPct);
    }
    return true;
  });
  return kept.length > 0 ? kept.join(ALLOCATION_SEGMENT_SEPARATOR) : template;
}

export function formatBarAllocationLine(
  treasury: BarTreasuryPct,
  template: string,
  /** Localized cash word, or smart label (EUR / Cash). Defaults to "cash". */
  cashLabel = "cash",
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  // Intl percent: de `62,0 %` (U+00A0), en-US `62.0%`.
  const fmt = (pct: number) => formatPercentPoints(pct, formatLocale);
  const combinedBtcPct = barTreasuryWithOneBitcoin(treasury).btcPct;
  const activeTemplate = activeAllocationTemplate(
    template,
    treasury,
    combinedBtcPct,
  );
  const line = formatFamilyWealthMessage(activeTemplate, {
    equities: fmt(treasury.equitiesPct),
    cash: fmt(treasury.cashPct),
    btc: fmt(combinedBtcPct),
    cashLabel,
  });
  return isBarXbtOnly(treasury) ? nameXbtOnlyShare(line) : line;
}

/**
 * The two coins behind the one share, for the tooltip and screen readers.
 * Null while the book holds one coin only.
 */
export function formatBarBitcoinSplit(
  treasury: BarTreasuryPct,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string | null {
  const xbtPct = treasury.xbtPct ?? 0;
  if (!(xbtPct > 0) || !(treasury.btcPct > 0)) return null;
  const fmt = (pct: number) => formatPercentPoints(pct, formatLocale);
  return `Bitcoin BTC ${fmt(treasury.btcPct)}, Bitcoin XBT ${fmt(xbtPct)}`;
}
