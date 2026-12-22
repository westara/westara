import { describe, expect, it } from "vitest";

import {
  isChunkLoadError,
  isVersionSkewError,
  shouldReloadForVersionSkew,
} from "./pwa-chunk-recovery-shared";

describe("isChunkLoadError", () => {
  it("matches Turbopack stale chunk failures", () => {
    expect(
      isChunkLoadError(
        { name: "ChunkLoadError" },
        "Failed to load chunk /_next/static/chunks/0otkenpgge794.js from module 481800",
      ),
    ).toBe(true);
  });

  it("ignores dev HMR chunk paths", () => {
    expect(
      isChunkLoadError(
        { name: "ChunkLoadError" },
        "Failed to load chunk /_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_1mojsay._.js",
      ),
    ).toBe(false);
  });

  it("matches a browser dynamic import that 404s after deploy", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: https://app.westara.io/_next/static/chunks/abc.js",
        ),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new TypeError("Importing a module script failed."),
        "Importing a module script failed.",
      ),
    ).toBe(true);
  });
});

describe("version skew reload", () => {
  it("treats a missing named export as skew and reloads once", () => {
    const reason = new TypeError(
      "spend.heroLegendTipOver is not a function. (In 'spend.heroLegendTipOver(name, amountText, shareLabel)', 'spend.heroLegendTipOver' is undefined)",
    );
    expect(isVersionSkewError(reason, reason.message)).toBe(true);
    expect(shouldReloadForVersionSkew(reason, reason.message, false)).toBe(
      true,
    );
    expect(shouldReloadForVersionSkew(reason, reason.message, true)).toBe(
      false,
    );
  });

  it("treats a Turbopack stale binding as skew and does not loop", () => {
    const message =
      "{imported module ./apps/westara/lib/captain/merchants/merchant-logo-shared.ts}.merchantLogoShouldRefreshMiss is not a function";
    const latch = { current: false };
    expect(shouldReloadForVersionSkew(message, message, latch.current)).toBe(
      true,
    );
    latch.current = true;
    expect(shouldReloadForVersionSkew(message, message, latch.current)).toBe(
      false,
    );
  });

  it("reloads once for a Server Action id from the previous build", () => {
    const message =
      'Failed to find Server Action "abc". This request might be from an older or newer deployment.';
    expect(shouldReloadForVersionSkew(new Error(message), message, false)).toBe(
      true,
    );
    expect(shouldReloadForVersionSkew(new Error(message), message, true)).toBe(
      false,
    );
  });

  it("ignores HMR and ordinary failures", () => {
    expect(
      isVersionSkewError(
        new TypeError("heroLegendTipOver is not a function"),
        "hot-update.js heroLegendTipOver is not a function",
      ),
    ).toBe(false);
    expect(
      shouldReloadForVersionSkew(
        new TypeError("Cannot read properties of undefined (reading 'id')"),
        "Cannot read properties of undefined (reading 'id')",
        false,
      ),
    ).toBe(false);
    expect(
      shouldReloadForVersionSkew(
        new Error("Could not load cash."),
        undefined,
        false,
      ),
    ).toBe(false);
  });
});
