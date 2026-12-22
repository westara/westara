import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/captain/btc-watch/esplora-url-guard", () => ({
  assertEsploraHostIsPublic: vi.fn(async (baseUrl: string) => {
    const host = new URL(baseUrl).hostname;
    if (host === "rejected.example" || host === "127.0.0.1") {
      throw new Error("SSRF_BLOCKED");
    }
  }),
}));

import { assertEsploraHostIsPublic } from "@/lib/captain/btc-watch/esplora-url-guard";
import { logger } from "@/lib/logger";

import { isEsploraBalanceBusyError } from "./esplora-balance-busy-shared";
import { createEsploraIndexer } from "./esplora-client";

const ENV = "BTC_ESPLORA_FAILOVER_URLS";
const ADDRESS = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
const UTXO = [
  {
    txid: "aa",
    vout: 1,
    value: 1500,
    status: { confirmed: true, block_time: 1_700_000_000 },
  },
];

function busy(): Response {
  return new Response("busy", {
    status: 429,
    headers: { "retry-after": "0" },
  });
}

function utxos(): Response {
  return new Response(JSON.stringify(UTXO), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("createEsploraIndexer platform failover", () => {
  const calls: string[] = [];
  let previous: string | undefined;

  async function defaultFetch(input: RequestInfo | URL): Promise<Response> {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://one.example/api")) return busy();
    if (url.startsWith("https://two.example/api")) return utxos();
    throw new Error(`unexpected fetch ${url}`);
  }

  const fetchMock = vi.fn(defaultFetch);

  beforeEach(() => {
    calls.length = 0;
    fetchMock.mockImplementation(defaultFetch);
    previous = process.env[ENV];
    process.env[ENV] = [
      "https://rejected.example/api",
      "https://two.example/api",
      "https://127.0.0.1/api",
      "https://user:secret@three.example/api",
    ].join(",");
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env[ENV];
    else process.env[ENV] = previous;
    vi.unstubAllGlobals();
  });

  function indexer() {
    return createEsploraIndexer("https://one.example/api", {
      platformFailover: true,
      runId: "run-failover",
    });
  }

  it("uses host 2 after host 1 exhausts 429 retries", async () => {
    const rows = await indexer().getAddressUtxos(ADDRESS);
    expect(rows).toEqual([
      {
        txid: "aa",
        vout: 1,
        valueSats: 1500,
        status: { confirmed: true, blockTime: 1_700_000_000 },
      },
    ]);
    const one = calls.filter((url) => url.startsWith("https://one.example/"));
    const two = calls.filter((url) => url.startsWith("https://two.example/"));
    expect(one).toHaveLength(4);
    expect(two).toHaveLength(1);
    expect(calls.join(" ")).not.toMatch(
      /rejected\.example|127\.0\.0\.1|secret|@/,
    );
  });

  it("keeps the next get on the host that recovered", async () => {
    const client = indexer();
    await client.getAddressUtxos(ADDRESS);
    calls.length = 0;
    await client.getAddressUtxos(ADDRESS);
    expect(calls.every((url) => url.startsWith("https://two.example/"))).toBe(
      true,
    );
    expect(calls.length).toBeGreaterThan(0);
    const logged = vi
      .mocked(logger.info)
      .mock.calls.map((call) => JSON.stringify(call));
    expect(logged.some((line) => line.includes("two.example"))).toBe(true);
    expect(logged.join("\n")).not.toMatch(/secret|127\.0\.0\.1/);
    const warned = vi
      .mocked(logger.warn)
      .mock.calls.map((call) => JSON.stringify(call));
    expect(warned.some((line) => line.includes("rejected.example"))).toBe(true);
  });

  it("surfaces the busy error when every approved host is busy", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return busy();
    });
    let caught: unknown;
    try {
      await indexer().getAddressUtxos(ADDRESS);
    } catch (err) {
      caught = err;
    }
    expect((caught as Error).message).toBe("ESPLORA_HTTP_429");
    expect(isEsploraBalanceBusyError(caught)).toBe(true);
    expect(calls.some((url) => url.startsWith("https://two.example/"))).toBe(
      true,
    );
    expect(calls.join(" ")).not.toMatch(
      /rejected\.example|127\.0\.0\.1|secret/,
    );
  });

  it("hops when host 1 returns invalid JSON", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://one.example/")) {
        return new Response("not-json", { status: 200 });
      }
      return utxos();
    });
    const rows = await indexer().getAddressUtxos(ADDRESS);
    expect(rows[0]?.valueSats).toBe(1500);
    expect(calls.some((url) => url.startsWith("https://one.example/"))).toBe(
      true,
    );
    expect(calls.some((url) => url.startsWith("https://two.example/"))).toBe(
      true,
    );
  });

  it("hops when host 1 returns HTTP 404", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://one.example/")) {
        return new Response("missing", { status: 404 });
      }
      return utxos();
    });
    const rows = await indexer().getAddressUtxos(ADDRESS);
    expect(rows[0]?.valueSats).toBe(1500);
    const one = calls.filter((url) => url.startsWith("https://one.example/"));
    expect(one).toHaveLength(1);
    expect(calls.some((url) => url.startsWith("https://two.example/"))).toBe(
      true,
    );
  });

  it("leaves a captain custom indexer on one host", async () => {
    delete process.env[ENV];
    const custom = createEsploraIndexer("https://one.example/api");
    await expect(custom.getAddressUtxos(ADDRESS)).rejects.toThrow(
      "ESPLORA_HTTP_429",
    );
    expect(calls.every((url) => url.startsWith("https://one.example/"))).toBe(
      true,
    );
    expect(calls).toHaveLength(4);
  });
});

describe("createEsploraIndexer BLAKE2b platform host", () => {
  const xbtEnv = "XBT_ESPLORA_URL";
  const xbtHost = "https://rejected.example/api";
  let previous: string | undefined;
  const calls: string[] = [];

  beforeEach(() => {
    calls.length = 0;
    previous = process.env[xbtEnv];
    process.env[xbtEnv] = xbtHost;
    vi.mocked(assertEsploraHostIsPublic).mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => {
    if (previous === undefined) delete process.env[xbtEnv];
    else process.env[xbtEnv] = previous;
    vi.unstubAllGlobals();
  });

  it("trusts the resolved BLAKE2b platform host", async () => {
    const rows = await createEsploraIndexer(xbtHost).getAddressUtxos(ADDRESS);
    expect(rows).toEqual([]);
    expect(assertEsploraHostIsPublic).not.toHaveBeenCalled();
    expect(calls.some((url) => url.startsWith(`${xbtHost}/`))).toBe(true);
    expect(calls.join(" ")).not.toMatch(/mempool\.space/);
  });

  it("falls back with GET only after HTTP 5xx", async () => {
    const calls: Array<{ url: string; method: string; headers: Headers }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
          headers,
        });
        if (String(input).startsWith(`${xbtHost}/`)) {
          return new Response("down", { status: 502 });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const rows = await createEsploraIndexer(xbtHost, {
      xbtFailover: true,
    }).getAddressUtxos(ADDRESS);
    expect(rows).toEqual([]);
    expect(calls.map((call) => new URL(call.url).origin)).toEqual([
      "https://rejected.example",
      "https://mempool.guide",
    ]);
    for (const call of calls) {
      expect(call.method).toBe("GET");
      expect(call.headers.get("cookie")).toBeNull();
      expect(call.headers.get("authorization")).toBeNull();
      expect(call.headers.get("accept")).toBe("application/json");
    }
    expect(calls.join(" ")).not.toMatch(/mempool\.space|blockstream/);
  });

  it("asks the next Bitcoin XBT host after one hung address lookup", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith(`${xbtHost}/address/`)) {
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("The operation was aborted");
              err.name = "AbortError";
              reject(err);
            });
          });
        }
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }),
    );
    const pending = createEsploraIndexer(xbtHost, {
      xbtFailover: true,
    }).getAddressUtxos(ADDRESS);
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(pending).resolves.toEqual([]);
    expect(calls.filter((url) => url.includes("/address/"))).toEqual([
      `${xbtHost}/address/${ADDRESS}/utxo`,
      `https://mempool.guide/api/address/${ADDRESS}/utxo`,
    ]);
    vi.useRealTimers();
  });

  it("falls back with GET only after a dropped socket", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, method: init?.method ?? "GET" });
        if (url.startsWith(`${xbtHost}/`)) {
          const reset = new TypeError("fetch failed");
          (reset as TypeError & { cause?: unknown }).cause = Object.assign(
            new Error("read ECONNRESET"),
            { code: "ECONNRESET" },
          );
          throw reset;
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const rows = await createEsploraIndexer(xbtHost, {
      xbtFailover: true,
    }).getAddressUtxos(ADDRESS);
    expect(rows).toEqual([]);
    expect(calls.map((call) => new URL(call.url).origin)).toEqual([
      "https://rejected.example",
      "https://mempool.guide",
    ]);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("does not fall back on HTTP 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response("no", { status: 400 });
      }),
    );
    await expect(
      createEsploraIndexer(xbtHost, { xbtFailover: true }).getAddressUtxos(
        ADDRESS,
      ),
    ).rejects.toThrow("ESPLORA_HTTP_400");
    expect(calls.every((url) => url.startsWith(`${xbtHost}/`))).toBe(true);
  });

  it("falls back on HTTP 404 for /address and succeeds on the next host", async () => {
    const hops: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        hops.push(url);
        if (url.startsWith(`${xbtHost}/`)) {
          return new Response("missing", { status: 404 });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const rows = await createEsploraIndexer(xbtHost, {
      xbtFailover: true,
    }).getAddressUtxos(ADDRESS);
    expect(rows).toEqual([]);
    expect(hops.filter((url) => url.includes("/address/"))).toEqual([
      `${xbtHost}/address/${ADDRESS}/utxo`,
      `https://mempool.guide/api/address/${ADDRESS}/utxo`,
    ]);
    // 404 must hop, not be treated as an empty result on the first host.
    expect(hops.filter((url) => url.startsWith(`${xbtHost}/`)).length).toBe(1);
  });

  it("still checks a captain host that is not the platform base", async () => {
    await expect(
      createEsploraIndexer("https://rejected.example/custom").getAddressUtxos(
        ADDRESS,
      ),
    ).rejects.toThrow("SSRF_BLOCKED");
    expect(calls).toHaveLength(0);
    expect(assertEsploraHostIsPublic).toHaveBeenCalled();
  });
});
