/**
 * OpenFIGI mapping helpers (pure). OpenFIGI maps identifiers to listings only —
 * it never supplies prices.
 */

export type OpenFigiIdType = "ID_ISIN" | "ID_WERTPAPIER";

export type OpenFigiId = { idType: OpenFigiIdType; idValue: string };

export type OpenFigiRow = {
  ticker?: string;
  exchCode?: string;
  marketSector?: string;
  securityType?: string;
  name?: string;
};

export type OpenFigiListing = {
  /** Yahoo-style pricing ticker (SAP.DE, BNP.PA, AAPL). */
  pricingTicker: string;
  exchCode: string;
  isEu: boolean;
};

/**
 * OpenFIGI exchCode → Yahoo EU suffix, in preference order (Xetra first).
 * Same suffix set the quote router already understands.
 */
const EU_EXCH_TO_SUFFIX: ReadonlyArray<readonly [string, string]> = [
  ["GY", "DE"],
  ["GR", "DE"],
  ["GF", "F"],
  ["GH", "HM"],
  ["GM", "MU"],
  ["GS", "SG"],
  ["GD", "DU"],
  ["GB", "BE"],
  ["FP", "PA"],
  ["NA", "AS"],
  ["IM", "MI"],
  ["SW", "SW"],
  ["SE", "SW"],
  ["LN", "L"],
  ["SM", "MC"],
  ["BB", "BR"],
  ["AV", "VI"],
  ["FH", "HE"],
  ["SS", "ST"],
  ["NO", "OL"],
  ["DC", "CO"],
  ["ID", "IR"],
];

const US_EXCH = new Set(["UN", "UW", "UQ", "UA", "UP", "UR", "UF", "US"]);

const EU_RANK = new Map(EU_EXCH_TO_SUFFIX.map(([code], i) => [code, i]));
const EU_SUFFIX = new Map(EU_EXCH_TO_SUFFIX);

function cleanTicker(raw: string | undefined): string | null {
  const t = raw?.trim().toUpperCase().replace(/\//g, "-") ?? "";
  return /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(t) ? t : null;
}

/** Pick one listing: EU first (Xetra → other EU venues), then US. Equities only. */
export function pickOpenFigiListing(
  rows: ReadonlyArray<OpenFigiRow>,
): OpenFigiListing | null {
  let bestEu: { rank: number; listing: OpenFigiListing } | null = null;
  let us: OpenFigiListing | null = null;

  for (const row of rows) {
    if (row.marketSector && row.marketSector.toLowerCase() !== "equity") {
      continue;
    }
    const ticker = cleanTicker(row.ticker);
    const exch = row.exchCode?.trim().toUpperCase() ?? "";
    if (!ticker || !exch) continue;

    const suffix = EU_SUFFIX.get(exch);
    if (suffix) {
      const rank = EU_RANK.get(exch) ?? 99;
      if (!bestEu || rank < bestEu.rank) {
        bestEu = {
          rank,
          listing: {
            pricingTicker: `${ticker}.${suffix}`,
            exchCode: exch,
            isEu: true,
          },
        };
      }
    } else if (US_EXCH.has(exch) && !us) {
      us = { pricingTicker: ticker, exchCode: exch, isEu: false };
    }
  }
  return bestEu?.listing ?? us;
}

export function openFigiCacheKey(id: OpenFigiId): string {
  return `${id.idType}:${id.idValue}`;
}
