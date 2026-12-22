import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  HOLDING_LOGO_MISS_CACHE_CONTROL,
  HOLDING_LOGO_MISSING_MS,
  HOLDING_LOGO_READY_MS,
  holdingLogoCacheControl,
  holdingLogoCacheFresh,
  holdingLogoCacheKey,
  holdingLogoIsRemote,
  holdingLogoSrc,
  parseHoldingLogoCrypto,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";

const APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

const ISIN = "IE00B4L5Y983";

describe("resolveHoldingLogo", () => {
  it("draws Bitcoin locally and keeps other coins on Logo.dev", () => {
    expect(
      resolveHoldingLogo({ symbol: "BTC", assetClass: "bitcoin" }),
    ).toEqual({ kind: "bitcoin", lines: 1 });
    expect(
      resolveHoldingLogo({ symbol: "XBT", assetClass: "bitcoin" }),
    ).toEqual({ kind: "bitcoin", lines: 1 });
    expect(
      resolveHoldingLogo({ symbol: "BTC.CFD", assetClass: "bitcoin" }),
    ).toEqual({ kind: "bitcoin", lines: 1 });
    expect(
      resolveHoldingLogo({ symbol: "ETH.CFD", assetClass: "bitcoin" }),
    ).toEqual({ kind: "crypto", symbol: "ETH" });
    expect(
      resolveHoldingLogo({ symbol: "BTCB2", assetClass: "bitcoin" }),
    ).toEqual({ kind: "bitcoin", lines: 2 });
    expect(resolveHoldingLogo({ symbol: "BIP110" })).toEqual({
      kind: "bitcoin",
      lines: 2,
    });
    expect(resolveHoldingLogo({ symbol: "XBTUSD" })).toEqual({
      kind: "bitcoin",
      lines: 2,
    });
    expect(holdingLogoSrc(resolveHoldingLogo({ symbol: "XBTUSD" }))).toBeNull();
    expect(
      holdingLogoIsRemote(
        resolveHoldingLogo({ symbol: "BTC", assetClass: "bitcoin" }),
      ),
    ).toBe(false);
  });

  it("does not treat a bare symbol as a coin", () => {
    expect(resolveHoldingLogo({ symbol: "BTC" })).toEqual({
      kind: "initials",
      letters: "BT",
    });
    expect(resolveHoldingLogo({ symbol: "XBT" })).toEqual({
      kind: "initials",
      letters: "XB",
    });
    expect(parseHoldingLogoCrypto("BTCB2")).toBeNull();
    expect(parseHoldingLogoCrypto("xbt")).toBe("BTC");
  });

  it("maps a coin pair to the base symbol and keeps a fork local", () => {
    expect(parseHoldingLogoCrypto("BTC")).toBe("BTC");
    expect(parseHoldingLogoCrypto("XBT")).toBe("BTC");
    expect(parseHoldingLogoCrypto("BTC.CFD")).toBe("BTC");
    expect(parseHoldingLogoCrypto("ETH")).toBe("ETH");
    expect(parseHoldingLogoCrypto("ETH-EUR")).toBe("ETH");
    expect(parseHoldingLogoCrypto("eth/eur")).toBe("ETH");
    expect(parseHoldingLogoCrypto("ETHEUR")).toBe("ETH");
    expect(parseHoldingLogoCrypto("BTCEUR")).toBe("BTC");
    expect(parseHoldingLogoCrypto("BTC-EUR")).toBe("BTC");
    expect(parseHoldingLogoCrypto("ETHUSDT")).toBe("ETH");
    expect(parseHoldingLogoCrypto("SOL-USD")).toBe("SOL");
    expect(parseHoldingLogoCrypto("USDT")).toBe("USDT");
    expect(parseHoldingLogoCrypto("BTCB2")).toBeNull();
    expect(parseHoldingLogoCrypto("BIP110")).toBeNull();
    expect(parseHoldingLogoCrypto("XBT*")).toBeNull();
    expect(parseHoldingLogoCrypto("XBTUSD")).toBeNull();
    expect(
      resolveHoldingLogo({ symbol: "ETH-EUR", assetClass: "bitcoin" }),
    ).toEqual({ kind: "crypto", symbol: "ETH" });
    expect(
      resolveHoldingLogo({ symbol: "BTCEUR", assetClass: "crypto" }),
    ).toEqual({ kind: "bitcoin", lines: 1 });
    expect(resolveHoldingLogo({ symbol: "BTCB2" })).toEqual({
      kind: "bitcoin",
      lines: 2,
    });
  });

  it("uses the crypto symbol even when the coin row also has an ISIN", () => {
    expect(
      resolveHoldingLogo({
        symbol: "ETH",
        assetClass: "bitcoin",
        isin: "US0000000001",
      }),
    ).toEqual({ kind: "crypto", symbol: "ETH" });
    expect(
      resolveHoldingLogo({
        symbol: "LINK",
        assetClass: "us_equity",
        name: "Interlink Electronics",
      }),
    ).toEqual({ kind: "initials", letters: "IE" });
    expect(
      resolveHoldingLogo({ symbol: "LINK", assetClass: "bitcoin" }),
    ).toEqual({ kind: "crypto", symbol: "LINK" });
  });

  it("looks up a stock or ETF by ISIN and ignores the ticker and the name", () => {
    const mark = resolveHoldingLogo({
      symbol: "EUNL",
      name: "iShares Core MSCI World",
      isin: ` ${ISIN.toLowerCase()} `,
      assetClass: "etf",
    });
    expect(mark).toEqual({ kind: "isin", isin: ISIN });
    expect(holdingLogoIsRemote(mark)).toBe(true);
    expect(holdingLogoSrc(mark)).toBe(`/api/logos/isin/${ISIN}`);
    expect(
      resolveHoldingLogo({
        symbol: "EUNL",
        name: "iShares Core MSCI World",
        instrumentIsin: ISIN,
        assetClass: "etf",
      }),
    ).toEqual({ kind: "isin", isin: ISIN });
    expect(
      resolveHoldingLogo({
        symbol: "AAPL",
        name: "Apple",
        assetClass: "us_equity",
      }),
    ).toEqual({ kind: "initials", letters: "AP" });
    expect(
      resolveHoldingLogo({
        symbol: "SAP.DE",
        name: "SAP",
        assetClass: "eu_equity",
      }),
    ).toEqual({ kind: "initials", letters: "SA" });
    expect(
      resolveHoldingLogo({
        symbol: "DN3",
        name: "METAPLANET INC. REGISTERED SHARES O.N.",
        isin: "XXXMETA0DNH7",
        wkn: "A0DNH7",
        pricingTicker: "XETR:DN3",
        assetClass: "eu_equity",
      }),
    ).toEqual({ kind: "isin", isin: "JP3481200008" });
    expect(
      resolveHoldingLogo({
        symbol: "TSLA",
        name: "TESLA INC. REGISTERED SHARES DL-,001",
        wkn: "A1CX3T",
        pricingTicker: "TL0.F",
        assetClass: "eu_equity",
      }),
    ).toEqual({ kind: "ticker", ticker: "TL0.F" });
    expect(holdingLogoSrc({ kind: "ticker", ticker: "TL0.F" })).toBe(
      "/api/logos/ticker/TL0~F",
    );
    expect(
      resolveHoldingLogo({
        symbol: "NVIDIA",
        name: "NVIDIA CORP. REGISTERED SHARES DL-,001",
        isin: "XXXNVI918422",
        wkn: "918422",
        pricingTicker: "NVD.F",
        assetClass: "eu_equity",
      }),
    ).toEqual({ kind: "ticker", ticker: "NVD.F" });
    expect(
      resolveHoldingLogo({
        symbol: "NVIDIA",
        name: "NVIDIA CORP. REGISTERED SHARES",
        assetClass: "us_equity",
      }),
    ).toEqual({ kind: "initials", letters: "NR" });
  });

  it("falls back to initials and skips cash", () => {
    expect(
      resolveHoldingLogo({
        symbol: "ZZZZ",
        name: "Zimmer Biomet",
        assetClass: "us_equity",
      }),
    ).toEqual({ kind: "initials", letters: "ZB" });
    expect(
      resolveHoldingLogo({
        symbol: "EUR",
        assetClass: "cash",
        name: "Euro",
        isin: ISIN,
      }),
    ).toEqual({ kind: "none" });
    expect(holdingLogoSrc({ kind: "initials", letters: "ZB" })).toBeNull();
    expect(holdingLogoSrc({ kind: "none" })).toBeNull();
    expect(holdingLogoSrc({ kind: "crypto", symbol: "ETH" })).toBe(
      "/api/logos/crypto/ETH",
    );
    expect(holdingLogoSrc({ kind: "bitcoin", lines: 1 })).toBeNull();
  });

  it("remembers a file for a week and a miss for an hour", () => {
    const now = 1_700_000_000_000;
    expect(HOLDING_LOGO_MISSING_MS).toBe(60 * 60 * 1000);
    expect(holdingLogoCacheFresh("ready", now - 1_000, now)).toBe(true);
    expect(
      holdingLogoCacheFresh("ready", now - HOLDING_LOGO_READY_MS, now),
    ).toBe(false);
    expect(
      holdingLogoCacheFresh("missing", now - HOLDING_LOGO_MISSING_MS + 1, now),
    ).toBe(true);
    expect(
      holdingLogoCacheFresh("missing", now - HOLDING_LOGO_MISSING_MS, now),
    ).toBe(false);
    expect(holdingLogoCacheKey({ kind: "isin", value: "us0378331005" })).toBe(
      "isin:US0378331005",
    );
    expect(holdingLogoCacheKey({ kind: "crypto", value: "xbt" })).toBe(
      "crypto:BTC",
    );
    expect(holdingLogoCacheKey({ kind: "crypto", value: "BTCB2" })).toBeNull();
    expect(holdingLogoCacheKey({ kind: "ticker", value: "TL0~F" })).toBe(
      "ticker:TL0.F",
    );
    expect(holdingLogoCacheKey({ kind: "isin", value: "XXXMETA0DNH7" })).toBe(
      null,
    );
    expect(holdingLogoCacheControl("ready")).toContain("s-maxage=604800");
    expect(holdingLogoCacheControl("missing")).toBe(
      HOLDING_LOGO_MISS_CACHE_CONTROL,
    );
    expect(holdingLogoCacheControl("missing")).toBe("private, max-age=300");
    expect(holdingLogoCacheControl("missing")).not.toContain("s-maxage");
    expect(holdingLogoCacheControl("missing")).not.toContain(
      "stale-while-revalidate",
    );
  });
});

describe("holding logo wiring", () => {
  it("keeps the CDN URL builder on the server and the browser on this host", () => {
    const hits: string[] = [];
    walk(APP_ROOT, (file) => {
      if (!/\.(ts|tsx)$/.test(file)) return;
      const text = readFileSync(file, "utf8");
      if (text.includes("img.logo.dev/${")) {
        hits.push(path.relative(APP_ROOT, file));
      }
    });
    expect(hits.filter((file) => !file.endsWith(".test.ts")).sort()).toEqual([
      "lib/captain/merchants/logo-dev-client.ts",
    ]);

    const csp = readFileSync(path.join(APP_ROOT, "next.config.ts"), "utf8");
    expect(csp).not.toContain("img.logo.dev");
    expect(csp).toContain("img-src 'self'");

    expect(
      statSync(
        path.join(APP_ROOT, "app/api/logos/isin/[isin]/route.ts"),
      ).isFile(),
    ).toBe(true);
    expect(
      statSync(
        path.join(APP_ROOT, "app/api/logos/crypto/[symbol]/route.ts"),
      ).isFile(),
    ).toBe(true);
    expect(
      statSync(
        path.join(APP_ROOT, "app/api/logos/ticker/[ticker]/route.ts"),
      ).isFile(),
    ).toBe(true);
    expect(
      existsSync(path.join(APP_ROOT, "app/api/logos/[domain]/route.ts")),
    ).toBe(false);
  });

  it("does not give the browser a publishable key or a ticker map", () => {
    const pages = [
      "app/(captain)/fleet/page.tsx",
      "app/(ops)/ops/logos/page.tsx",
      "app/(ops)/ops/market-data/page.tsx",
      "components/captain/fleet/fleet-page-client.tsx",
      "components/captain/holdings/holding-logo.tsx",
      "components/ops/holding-logo-ops-card.tsx",
    ];
    for (const rel of pages) {
      const text = readFileSync(path.join(APP_ROOT, rel), "utf8");
      expect(text).not.toContain("logoDevPublishableKey");
      expect(text).not.toContain("useHoldingLogoToken");
      expect(text).not.toContain("pk_");
      expect(text).not.toContain("img.logo.dev");
      expect(text).not.toContain("LOGO_DEV_SECRET_KEY");
    }

    const client = readFileSync(
      path.join(APP_ROOT, "components/captain/holdings/holding-logo.tsx"),
      "utf8",
    );
    expect(client).toContain("holdingLogoSrc");
    expect(client).toContain("https://logo.dev");
    expect(client).not.toContain("process.env");
    expect(client).not.toContain("logo-dev-client");

    const shared = readFileSync(
      path.join(APP_ROOT, "lib/captain/holdings/holding-logo-shared.ts"),
      "utf8",
    );
    expect(shared).not.toContain("process.env");
    expect(shared).not.toContain("LOGO_DEV_SECRET_KEY");
    expect(shared).not.toContain("img.logo.dev");
    expect(shared).not.toContain("TICKER_DOMAINS");
    expect(shared).not.toContain("apple.com");
    expect(shared).not.toContain("ishares.com");
    expect(holdingLogoSrc({ kind: "isin", isin: ISIN })).toBe(
      `/api/logos/isin/${ISIN}`,
    );

    const server = readFileSync(
      path.join(APP_ROOT, "lib/captain/holdings/holding-logo.ts"),
      "utf8",
    );
    expect(server).toContain("lookup: query.kind");
    expect(server).not.toMatch(/lookup:\s*"domain"/);
    expect(server).not.toMatch(/lookup:\s*"ticker"/);
    expect(server).not.toMatch(/lookup:\s*"name"/);
  });
});

function walk(dir: string, visit: (file: string) => void): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else visit(full);
  }
}
