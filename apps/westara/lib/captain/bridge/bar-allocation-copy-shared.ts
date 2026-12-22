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

export function formatBarAllocationLine(
  treasury: BarTreasuryPct,
  template: string,
  /** Localized cash word, or smart label (EUR / Cash). Defaults to "cash". */
  cashLabel = "cash",
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  // Intl percent: de `62,0 %` (U+00A0), en-US `62.0%`.
  const fmt = (pct: number) => formatPercentPoints(pct, formatLocale);
  const line = formatFamilyWealthMessage(template, {
    equities: fmt(treasury.equitiesPct),
    cash: fmt(treasury.cashPct),
    btc: fmt(treasury.btcPct),
    cashLabel,
  });
  const xbtPct = treasury.xbtPct ?? 0;
  if (!(xbtPct > 0)) return line;
  return `${line} · ${fmt(xbtPct)} Bitcoin XBT`;
}
