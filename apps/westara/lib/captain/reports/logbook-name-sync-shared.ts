import { parseOptionalWkn } from "@/lib/captain/pricing/instrument-identity-shared";
import { classifyIdentifier } from "@/lib/captain/pricing/pricing-ticker-shared";

export type LinkedNameInstrumentRef = {
  symbol: string;
  wkn?: string | null;
  pricingTicker?: string | null;
};

function pricingTickerBase(ticker: string): string {
  const trimmed = ticker.trim();
  if (!trimmed) return "";
  if (trimmed.includes(":")) {
    return trimmed.split(":").pop()?.trim().toUpperCase() ?? "";
  }
  const dot = trimmed.lastIndexOf(".");
  if (dot > 0) return trimmed.slice(0, dot).toUpperCase();
  return trimmed.toUpperCase();
}

/** Symbols that should share one display name (WKN row, ticker row, linked instrument). */
export function resolveLinkedSymbolsForNameSync(
  symbolInput: string,
  instruments: LinkedNameInstrumentRef[],
  holdingSymbols: string[] = [],
): string[] {
  const root = symbolInput.trim().toUpperCase();
  if (!root) return [];

  const symbols = new Set<string>([root]);
  const holdings = new Set(
    holdingSymbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean),
  );

  const rootInstrument = instruments.find((row) => row.symbol === root);
  const rootWkn =
    parseOptionalWkn(root) ??
    parseOptionalWkn(rootInstrument?.wkn ?? "") ??
    null;

  if (rootWkn) {
    for (const row of instruments) {
      const symbol = row.symbol.trim().toUpperCase();
      if (parseOptionalWkn(row.wkn ?? "") === rootWkn) {
        symbols.add(symbol);
      }
    }
  }

  const tickerBase = pricingTickerBase(rootInstrument?.pricingTicker ?? "");
  if (tickerBase && classifyIdentifier(tickerBase) === "symbol") {
    symbols.add(tickerBase);
    if (holdings.has(tickerBase)) symbols.add(tickerBase);
  }

  if (classifyIdentifier(root) === "symbol") {
    for (const row of instruments) {
      if (pricingTickerBase(row.pricingTicker ?? "") === root) {
        symbols.add(row.symbol.trim().toUpperCase());
      }
    }
  }

  if (rootWkn) {
    for (const row of instruments) {
      if (parseOptionalWkn(row.wkn ?? "") !== rootWkn) continue;
      const base = pricingTickerBase(row.pricingTicker ?? "");
      if (base && holdings.has(base)) {
        symbols.add(base);
      }
    }
  }

  return [...symbols];
}
