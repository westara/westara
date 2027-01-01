import { describe, expect, it } from "vitest";

import { isEsploraBalanceBusyError } from "./esplora-balance-busy-shared";
import {
  buildPlatformEsploraFailoverUrls,
  createEsploraFailoverSession,
  isBitcoinEsploraFallbackError,
  isXbtEsploraFallbackError,
  PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  runEsploraWithFailover,
  XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
} from "./esplora-failover-shared";

const HOST_A = "https://mempool.space/api";
const HOST_B = "https://blockstream.info/api";
const HOST_C = "https://mempool.emzy.de/api";

describe("buildPlatformEsploraFailoverUrls", () => {
  it("orders primary then the public tail, once per host", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "https://mempool.space/api/",
      }),
    ).toEqual([...PLATFORM_ESPLORA_FAILOVER_DEFAULTS]);
    expect(buildPlatformEsploraFailoverUrls({ primary: HOST_B })).toEqual([
      HOST_B,
      HOST_A,
      HOST_C,
    ]);
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "https://esplora.example/api",
      }),
    ).toEqual(["https://esplora.example/api", HOST_A, HOST_B, HOST_C]);
  });

  it("lets BTC_ESPLORA_FAILOVER_URLS replace the tail", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: HOST_A,
        failoverUrlsEnv:
          " https://blockstream.info/api , https://esplora.example/api ",
      }),
    ).toEqual([HOST_A, HOST_B, "https://esplora.example/api"]);
  });

  it("drops private, credentialed, and plain-http tail entries", () => {
    const urls = buildPlatformEsploraFailoverUrls({
      primary: "https://user:secret@mempool.space/api",
      failoverUrlsEnv: [
        "https://10.1.2.3/api",
        "https://127.0.0.1/api",
        "https://[::1]/api",
        "https://localhost/api",
        "http://blockstream.info/api",
        "https://user:secret@blockstream.info/api",
        "https://192.168.1.1/api",
        "not a url",
      ].join(","),
    });
    expect(urls).toEqual([]);
    expect(urls.join(" ")).not.toMatch(
      /secret|127\.0\.0\.1|10\.1\.2\.3|localhost|192\.168|\[::1\]|@/,
    );
  });

  it("does not backfill public defaults when the env tail is all rejected", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: HOST_A,
        failoverUrlsEnv: "https://127.0.0.1/api, https://10.0.0.8/api",
      }),
    ).toEqual([HOST_A]);
  });

  it("keeps an http primary and still refuses it as a later duplicate", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://esplora.example/api/",
        failoverUrlsEnv:
          "http://esplora.example/api, https://blockstream.info/api",
      }),
    ).toEqual(["http://esplora.example/api", HOST_B]);
  });

  it("keeps private LAN and .local primaries when allowPrivatePrimary is true, while still blocking cloud metadata and private tail hosts", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://192.168.1.50:3006/api/",
        failoverUrlsEnv: "https://10.0.0.5/api, https://blockstream.info/api",
        allowPrivatePrimary: true,
      }),
    ).toEqual(["http://192.168.1.50:3006/api", HOST_B]);

    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "https://mempool.local/api",
        failoverUrlsEnv: "https://blockstream.info/api",
        allowPrivatePrimary: true,
      }),
    ).toEqual(["https://mempool.local/api", HOST_B]);

    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://169.254.169.254/latest/meta-data",
        failoverUrlsEnv: "https://blockstream.info/api",
        allowPrivatePrimary: true,
      }),
    ).toEqual([HOST_B]);
  });

  it("never accepts a private failover-tail entry, even with allowPrivatePrimary", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "https://mempool.space/api",
        failoverUrlsEnv:
          "http://192.168.1.60/api, https://10.0.0.5/api, https://mempool.local/api",
        allowPrivatePrimary: true,
      }),
    ).toEqual(["https://mempool.space/api"]);
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "https://mempool.space/api",
        defaults: ["https://192.168.1.60/api", HOST_B],
        allowPrivatePrimary: true,
      }),
    ).toEqual(["https://mempool.space/api", HOST_B]);
  });

  it("returns only the primary when primaryOnly is set", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://192.168.1.50:3006/api",
        failoverUrlsEnv: "https://blockstream.info/api",
        allowPrivatePrimary: true,
        primaryOnly: true,
      }),
    ).toEqual(["http://192.168.1.50:3006/api"]);
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://192.168.1.50:3006/api",
        allowPrivatePrimary: true,
        primaryOnly: true,
      }),
    ).toEqual(["http://192.168.1.50:3006/api"]);
  });

  it("returns an empty list (no public hop) when primaryOnly and the primary is rejected", () => {
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: "http://192.168.1.50:3006/api",
        primaryOnly: true,
      }),
    ).toEqual([]);
  });
});

describe("runEsploraWithFailover", () => {
  it("retries the same logical get on the next host after a busy error", async () => {
    const session = createEsploraFailoverSession([HOST_A, HOST_B, HOST_C]);
    const seen: string[] = [];
    const switches: string[] = [];
    const value = await runEsploraWithFailover(
      session,
      async (base) => {
        seen.push(base);
        if (base === HOST_A) throw new Error("ESPLORA_HTTP_429");
        return "utxos";
      },
      ({ fromHost, toHost }) => {
        switches.push(`${fromHost}->${toHost}`);
      },
    );
    expect(value).toBe("utxos");
    expect(seen).toEqual([HOST_A, HOST_B]);
    expect(switches).toEqual(["mempool.space->blockstream.info"]);
    expect(session.activeIndex).toBe(1);

    const again = await runEsploraWithFailover(session, async (base) => base);
    expect(again).toBe(HOST_B);
  });

  it("hops on 5xx and abort the same way as 429", async () => {
    for (const message of ["ESPLORA_HTTP_500", "ESPLORA_HTTP_503"]) {
      const session = createEsploraFailoverSession([HOST_A, HOST_B]);
      const seen: string[] = [];
      await runEsploraWithFailover(session, async (base) => {
        seen.push(base);
        if (base === HOST_A) throw new Error(message);
        return "ok";
      });
      expect(seen).toEqual([HOST_A, HOST_B]);
    }
    const aborted = new Error("The operation was aborted");
    aborted.name = "AbortError";
    const session = createEsploraFailoverSession([HOST_A, HOST_B]);
    const seen: string[] = [];
    await runEsploraWithFailover(session, async (base) => {
      seen.push(base);
      if (base === HOST_A) throw aborted;
      return "ok";
    });
    expect(seen).toEqual([HOST_A, HOST_B]);
  });

  it("hops when undici reports fetch failed", async () => {
    const session = createEsploraFailoverSession([HOST_A, HOST_B]);
    const seen: string[] = [];
    const result = await runEsploraWithFailover(session, async (base) => {
      seen.push(base);
      if (base === HOST_A) throw new TypeError("fetch failed");
      return "ok";
    });
    expect(result).toBe("ok");
    expect(seen).toEqual([HOST_A, HOST_B]);
  });

  it("rethrows the busy error when every host is busy", async () => {
    const session = createEsploraFailoverSession([HOST_A, HOST_B]);
    const seen: string[] = [];
    let caught: unknown;
    try {
      await runEsploraWithFailover(session, async (base) => {
        seen.push(base);
        throw new Error("ESPLORA_HTTP_429");
      });
    } catch (err) {
      caught = err;
    }
    expect(seen).toEqual([HOST_A, HOST_B]);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("ESPLORA_HTTP_429");
    // Balance sync soft-fails this; a non-busy error becomes INDEXER_UNRELIABLE.
    expect(isEsploraBalanceBusyError(caught)).toBe(true);
    expect(session.activeIndex).toBe(1);
  });

  it("does not hop on hard errors", async () => {
    const hard = [
      "ESPLORA_JSON_INVALID",
      "ESPLORA_RESPONSE_TOO_LARGE",
      "ESPLORA_REDIRECT_BLOCKED",
      "ESPLORA_TIP_INVALID",
      "SSRF_BLOCKED",
    ];
    for (const message of hard) {
      const session = createEsploraFailoverSession([HOST_A, HOST_B]);
      const seen: string[] = [];
      await expect(
        runEsploraWithFailover(session, async (base) => {
          seen.push(base);
          throw new Error(message);
        }),
      ).rejects.toThrow(message);
      expect(seen).toEqual([HOST_A]);
      expect(session.activeIndex).toBe(0);
    }
  });

  it("hops a SHA-256 mirror on 4xx or invalid JSON", async () => {
    for (const message of ["ESPLORA_HTTP_404", "ESPLORA_JSON_INVALID"]) {
      const session = createEsploraFailoverSession([HOST_A, HOST_B]);
      const seen: string[] = [];
      const result = await runEsploraWithFailover(
        session,
        async (base) => {
          seen.push(base);
          if (base === HOST_A) throw new Error(message);
          return "ok";
        },
        undefined,
        isBitcoinEsploraFallbackError,
      );
      expect(result).toBe("ok");
      expect(seen).toEqual([HOST_A, HOST_B]);
      expect(session.activeIndex).toBe(1);
    }
  });

  it("keeps a SHA-256 mirror put on redirect, oversized body, and SSRF", async () => {
    for (const message of [
      "ESPLORA_REDIRECT_BLOCKED",
      "ESPLORA_RESPONSE_TOO_LARGE",
      "SSRF_BLOCKED",
    ]) {
      const session = createEsploraFailoverSession([HOST_A, HOST_B]);
      const seen: string[] = [];
      await expect(
        runEsploraWithFailover(
          session,
          async (base) => {
            seen.push(base);
            throw new Error(message);
          },
          undefined,
          isBitcoinEsploraFallbackError,
        ),
      ).rejects.toThrow(message);
      expect(seen).toEqual([HOST_A]);
      expect(session.activeIndex).toBe(0);
    }
  });
});

const XBT_PRIMARY = "https://xbt.westara.io/api";
const XBT_GUIDE = "https://mempool.guide/api";
const XBT_KILO = "https://mempool.kilombino.com/api";

describe("Bitcoin XBT Esplora fallback", () => {
  it("orders xbt.westara.io, then mempool.guide, then mempool.kilombino.com", () => {
    expect(XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS).toEqual([
      XBT_GUIDE,
      XBT_KILO,
    ]);
    expect(
      buildPlatformEsploraFailoverUrls({
        primary: XBT_PRIMARY,
        defaults: XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
      }),
    ).toEqual([XBT_PRIMARY, XBT_GUIDE, XBT_KILO]);
    expect(XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS.join(" ")).not.toMatch(
      /mempool\.space|blockstream/,
    );
  });

  function hop(err: unknown) {
    const session = createEsploraFailoverSession([
      XBT_PRIMARY,
      XBT_GUIDE,
      XBT_KILO,
    ]);
    const seen: string[] = [];
    return runEsploraWithFailover(
      session,
      async (base) => {
        seen.push(base);
        if (base === XBT_PRIMARY) throw err;
        return "ok";
      },
      undefined,
      isXbtEsploraFallbackError,
    ).then((value) => ({ value, seen, index: session.activeIndex }));
  }

  it("skips a host that already hung an address lookup", async () => {
    const session = createEsploraFailoverSession([
      XBT_PRIMARY,
      XBT_GUIDE,
      XBT_KILO,
    ]);
    const seen: string[] = [];
    const timeout = new Error("The operation was aborted");
    timeout.name = "AbortError";
    await runEsploraWithFailover(
      session,
      async (base) => {
        seen.push(base);
        if (base === XBT_PRIMARY) throw timeout;
        return "first";
      },
      undefined,
      isXbtEsploraFallbackError,
    );
    await runEsploraWithFailover(
      session,
      async (base) => {
        seen.push(base);
        return "second";
      },
      undefined,
      isXbtEsploraFallbackError,
    );
    expect(seen).toEqual([XBT_PRIMARY, XBT_GUIDE, XBT_GUIDE]);
    expect(session.demotedHosts.has("xbt.westara.io")).toBe(true);
  });

  it("hops on a timeout, a dropped socket, or HTTP 5xx and stays put on 400 and 429", async () => {
    const timeout = new Error("The operation was aborted");
    timeout.name = "AbortError";
    await expect(hop(timeout)).resolves.toEqual({
      value: "ok",
      seen: [XBT_PRIMARY, XBT_GUIDE],
      index: 1,
    });
    const dropped = new TypeError("fetch failed");
    await expect(hop(dropped)).resolves.toMatchObject({
      seen: [XBT_PRIMARY, XBT_GUIDE],
    });
    await expect(hop(new Error("ESPLORA_FETCH_FAILED"))).resolves.toMatchObject(
      {
        seen: [XBT_PRIMARY, XBT_GUIDE],
      },
    );
    await expect(hop(new Error("ESPLORA_HTTP_503"))).resolves.toMatchObject({
      seen: [XBT_PRIMARY, XBT_GUIDE],
    });
    await expect(hop(new Error("ESPLORA_HTTP_500"))).resolves.toMatchObject({
      seen: [XBT_PRIMARY, XBT_GUIDE],
    });
    const reset = new Error("connect ECONNRESET");
    (reset as Error & { cause?: unknown }).cause = Object.assign(
      new Error("read ECONNRESET"),
      { code: "ECONNRESET" },
    );
    await expect(hop(reset)).resolves.toMatchObject({
      seen: [XBT_PRIMARY, XBT_GUIDE],
    });
    expect(isXbtEsploraFallbackError(reset)).toBe(true);
    await expect(hop(new Error("ESPLORA_HTTP_429"))).rejects.toThrow(
      "ESPLORA_HTTP_429",
    );
    await expect(hop(new Error("ESPLORA_HTTP_400"))).rejects.toThrow(
      "ESPLORA_HTTP_400",
    );
    await expect(hop(new Error("ESPLORA_JSON_INVALID"))).rejects.toThrow(
      "ESPLORA_JSON_INVALID",
    );
    expect(isXbtEsploraFallbackError(new Error("ESPLORA_HTTP_200"))).toBe(
      false,
    );
  });

  it("hops on HTTP 404 and succeeds on the next host", async () => {
    await expect(hop(new Error("ESPLORA_HTTP_404"))).resolves.toEqual({
      value: "ok",
      seen: [XBT_PRIMARY, XBT_GUIDE],
      index: 1,
    });
    expect(isXbtEsploraFallbackError(new Error("ESPLORA_HTTP_404"))).toBe(true);
    expect(isXbtEsploraFallbackError(new Error("ESPLORA_HTTP_400"))).toBe(
      false,
    );
  });

  it("stamps the last hostname on a 404 that exhausts the list", async () => {
    const session = createEsploraFailoverSession([XBT_PRIMARY, XBT_GUIDE]);
    let caught: unknown;
    try {
      await runEsploraWithFailover(
        session,
        async () => {
          throw new Error("ESPLORA_HTTP_404");
        },
        undefined,
        isXbtEsploraFallbackError,
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("ESPLORA_HTTP_404");
    expect((caught as Error & { host?: string }).host).toBe("mempool.guide");
    expect(JSON.stringify(caught)).not.toMatch(/bc1|xpub|https?:/);
  });
});
