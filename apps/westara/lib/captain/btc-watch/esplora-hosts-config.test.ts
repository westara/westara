import { describe, expect, it } from "vitest";

import {
  BTC_ESPLORA_NO_PUBLIC_FALLBACK_ENV,
  ESPLORA_HOSTS_CONFIG,
  isEsploraNoPublicFallback,
  PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  parseEsploraFallbackHosts,
  resolveEsploraFallbackHosts,
  XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
} from "./esplora-hosts-config";

describe("esplora fallback host config", () => {
  it("keeps today's defaults when env is missing, blank, or all invalid", () => {
    expect(ESPLORA_HOSTS_CONFIG.bitcoin).toEqual([
      "https://mempool.space/api",
      "https://blockstream.info/api",
      "https://mempool.emzy.de/api",
    ]);
    expect(ESPLORA_HOSTS_CONFIG.xbt).toEqual([
      "https://mempool.guide/api",
      "https://mempool.kilombino.com/api",
    ]);
    expect(resolveEsploraFallbackHosts("bitcoin", undefined)).toEqual([
      ...PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
    ]);
    expect(resolveEsploraFallbackHosts("bitcoin", "  ")).toEqual([
      ...PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
    ]);
    expect(resolveEsploraFallbackHosts("xbt", null)).toEqual([
      ...XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
    ]);
    expect(
      resolveEsploraFallbackHosts("bitcoin", "not a url, http://nope"),
    ).toEqual([...PLATFORM_ESPLORA_FAILOVER_DEFAULTS]);
  });

  it("parses a comma-separated https override and drops http or junk", () => {
    expect(
      resolveEsploraFallbackHosts(
        "bitcoin",
        " https://esplora.example/api/ , http://blockstream.info/api, nope, https://user:secret@mempool.space/api ",
      ),
    ).toEqual(["https://esplora.example/api"]);
    expect(
      parseEsploraFallbackHosts(
        "https://a.example/api,https://a.example/api",
        PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
      ),
    ).toEqual(["https://a.example/api"]);
  });

  it("never lets XBT* fall back to a Bitcoin explorer", () => {
    expect(XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS.join(" ")).not.toMatch(
      /mempool\.space|blockstream|mempool\.emzy/,
    );
    expect(
      resolveEsploraFallbackHosts(
        "xbt",
        "https://mempool.space/api, https://blockstream.info/api, https://mempool.emzy.de/api, https://xbt-mirror.example/api",
      ),
    ).toEqual(["https://xbt-mirror.example/api"]);
    expect(
      resolveEsploraFallbackHosts(
        "xbt",
        "https://mempool.space/api, http://mempool.guide/api",
      ),
    ).toEqual([...XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS]);
  });

  it("drops a Bitcoin override host from the XBT* tail", () => {
    expect(
      resolveEsploraFallbackHosts(
        "xbt",
        "https://btc-extra.example/api, https://xbt-mirror.example/api",
        "https://btc-extra.example/api",
      ),
    ).toEqual(["https://xbt-mirror.example/api"]);
    expect(
      resolveEsploraFallbackHosts(
        "xbt",
        "https://btc-extra.example/api",
        "https://btc-extra.example/api",
        "https://indexer.example/api",
      ),
    ).toEqual([...XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS]);
    expect(
      resolveEsploraFallbackHosts(
        "xbt",
        "https://indexer.example/api, https://xbt-mirror.example/api",
        undefined,
        "https://indexer.example/api",
      ),
    ).toEqual(["https://xbt-mirror.example/api"]);
  });
});

describe("BTC_ESPLORA_NO_PUBLIC_FALLBACK", () => {
  it("names the env", () => {
    expect(BTC_ESPLORA_NO_PUBLIC_FALLBACK_ENV).toBe(
      "BTC_ESPLORA_NO_PUBLIC_FALLBACK",
    );
  });

  it.each(["true", "TRUE", " 1 ", "True"])("treats %j as on", (raw) => {
    expect(isEsploraNoPublicFallback(raw)).toBe(true);
  });

  it.each([undefined, null, "", "false", "0", "yes", "on"])(
    "treats %j as off",
    (raw) => {
      expect(isEsploraNoPublicFallback(raw)).toBe(false);
    },
  );
});
