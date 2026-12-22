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
  assertEsploraHostIsPublic: vi.fn(async () => undefined),
}));

import { createEsploraIndexer, fetchEsploraAddressTxs } from "./esplora-client";

const ADDRESS = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
const HOST_ONE = "https://one.example/api";
const HOST_TWO = "https://two.example/api";
const ENV = "BTC_ESPLORA_FAILOVER_URLS";

function confirmedTx(txid: string) {
  return {
    txid,
    status: { confirmed: true, block_time: 1_700_000_000 },
    vin: [],
    vout: [],
  };
}

/** Newest first, last confirmed = `${prefix}-00`. Electrum-sized page of 10. */
function electrumPage(prefix: string) {
  return Array.from({ length: 10 }, (_, i) =>
    confirmedTx(`${prefix}-${String(9 - i).padStart(2, "0")}`),
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function statusOnly(status: number): Response {
  return new Response("no", { status });
}

function pathname(input: RequestInfo | URL): string {
  return new URL(String(input)).pathname;
}

function isFirstTxsPage(input: RequestInfo | URL): boolean {
  const path = pathname(input);
  return (
    path.endsWith("/txs") &&
    !path.includes("/txs/chain/") &&
    !isAfterTxidPage(input)
  );
}

function isAfterTxidPage(input: RequestInfo | URL): boolean {
  return new URL(String(input)).searchParams.has("after_txid");
}

function isAddressStats(input: RequestInfo | URL): boolean {
  return /\/address\/[^/]+$/.test(pathname(input));
}

function isChainPage(input: RequestInfo | URL): boolean {
  return pathname(input).includes("/txs/chain/");
}

function isUtxoPage(input: RequestInfo | URL): boolean {
  return pathname(input).endsWith("/utxo");
}

function chainTail(input: RequestInfo | URL): string {
  const path = pathname(input);
  const marker = "/txs/chain/";
  return path.slice(path.indexOf(marker) + marker.length);
}

describe("fetchEsploraAddressTxs pagination", () => {
  const calls: string[] = [];

  beforeEach(() => {
    calls.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(
    handler: (url: string) => Response | Promise<Response>,
  ): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return handler(url);
      }),
    );
  }

  it("continues through 10-tx Electrum pages until an empty page", async () => {
    const pageA = electrumPage("a");
    const pageB = electrumPage("b");
    const pageC = electrumPage("c");
    stubFetch((url) => {
      if (isFirstTxsPage(url)) return json(pageA);
      if (isChainPage(url) && chainTail(url) === "a-00") return json(pageB);
      if (isChainPage(url) && chainTail(url) === "b-00") return json(pageC);
      if (isChainPage(url) && chainTail(url) === "c-00") return json([]);
      throw new Error(`unexpected fetch ${url}`);
    });

    const rows = await fetchEsploraAddressTxs(HOST_ONE, ADDRESS);
    expect(rows.map((row) => row.txid)).toEqual(
      [...pageA, ...pageB, ...pageC].map((tx) => tx.txid),
    );
    expect(calls.map((url) => new URL(url).pathname)).toEqual([
      `/api/address/${ADDRESS}/txs`,
      `/api/address/${ADDRESS}/txs/chain/a-00`,
      `/api/address/${ADDRESS}/txs/chain/b-00`,
      `/api/address/${ADDRESS}/txs/chain/c-00`,
    ]);
  });

  it("stops when a chain page is empty", async () => {
    const pageA = electrumPage("a");
    stubFetch((url) => {
      if (isFirstTxsPage(url)) return json(pageA);
      if (isChainPage(url) && chainTail(url) === "a-00") return json([]);
      throw new Error(`unexpected fetch ${url}`);
    });

    const rows = await fetchEsploraAddressTxs(HOST_ONE, ADDRESS);
    expect(rows).toHaveLength(10);
    expect(rows[0]?.txid).toBe("a-09");
    expect(calls).toHaveLength(2);
  });

  // A distinct base per status: a 404/405/501 chain route is remembered per base.
  it.each([404, 405, 501] as const)(
    "ends history on HTTP %s from /txs/chain and after_txid and keeps earlier txs",
    async (status) => {
      const host = `https://ends-${status}.example/api`;
      const pageA = electrumPage("a");
      stubFetch((url) => {
        if (isFirstTxsPage(url)) return json(pageA);
        if (isChainPage(url) && chainTail(url) === "a-00") {
          return statusOnly(status);
        }
        if (isAddressStats(url)) return statusOnly(status);
        if (isAfterTxidPage(url)) return statusOnly(status);
        throw new Error(`unexpected fetch ${url}`);
      });

      const rows = await fetchEsploraAddressTxs(host, ADDRESS);
      expect(rows.map((row) => row.txid)).toEqual(pageA.map((tx) => tx.txid));
      // first page, chain probe, tx_count, one after_txid page
      expect(calls).toHaveLength(4);
    },
  );
});

describe("createEsploraIndexer history pagination + failover", () => {
  const calls: string[] = [];
  let previous: string | undefined;

  beforeEach(() => {
    calls.length = 0;
    previous = process.env[ENV];
    process.env[ENV] = HOST_TWO;
  });

  afterEach(() => {
    if (previous === undefined) delete process.env[ENV];
    else process.env[ENV] = previous;
    vi.unstubAllGlobals();
  });

  function stubFetch(
    handler: (url: string) => Response | Promise<Response>,
  ): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return handler(url);
      }),
    );
  }

  function btcIndexer() {
    return createEsploraIndexer(HOST_ONE, { platformFailover: true });
  }

  it("still hops when the first /txs page is HTTP 404", async () => {
    const pageTwo = [confirmedTx("two-01"), confirmedTx("two-00")];
    stubFetch((url) => {
      if (url.startsWith(`${HOST_ONE}/`) && isFirstTxsPage(url)) {
        return statusOnly(404);
      }
      if (url.startsWith(`${HOST_TWO}/`) && isFirstTxsPage(url)) {
        return json(pageTwo);
      }
      if (url.startsWith(`${HOST_TWO}/`) && isChainPage(url)) {
        return json([]);
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const rows = await btcIndexer().getAddressTxs(ADDRESS);
    expect(rows.map((row) => row.txid)).toEqual(["two-01", "two-00"]);
    expect(calls.some((url) => url.startsWith(`${HOST_ONE}/`))).toBe(true);
    expect(calls.some((url) => url.startsWith(`${HOST_TWO}/`))).toBe(true);
    expect(calls.filter((url) => isFirstTxsPage(url))).toHaveLength(2);
  });

  it("stock mempool 3.3.2 Electrum: /txs page of 10 then /txs/chain 404 ends history without hopping", async () => {
    const pageA = electrumPage("a");
    const utxos = [
      {
        txid: "a-09",
        vout: 0,
        value: 12_345,
        status: { confirmed: true, block_time: 1_700_000_000 },
      },
    ];
    stubFetch((url) => {
      if (url.startsWith(`${HOST_TWO}/`)) {
        throw new Error(`failover hop is not allowed: ${url}`);
      }
      if (isFirstTxsPage(url)) return json(pageA);
      if (isChainPage(url) && chainTail(url) === "a-00") return statusOnly(404);
      if (isAddressStats(url)) return statusOnly(404);
      if (isAfterTxidPage(url)) return statusOnly(404);
      if (isUtxoPage(url)) return json(utxos);
      throw new Error(`unexpected fetch ${url}`);
    });

    const indexer = btcIndexer();
    const rows = await indexer.getAddressTxs(ADDRESS);
    expect(rows.map((row) => row.txid)).toEqual(pageA.map((tx) => tx.txid));
    // first page, chain probe, tx_count, one after_txid page (all on host one)
    expect(calls).toHaveLength(4);
    expect(isFirstTxsPage(calls[0] ?? "")).toBe(true);
    expect(new URL(calls[0] ?? "").pathname).toBe(
      `/api/address/${ADDRESS}/txs`,
    );
    expect(isChainPage(calls[1] ?? "")).toBe(true);
    expect(calls.every((url) => url.startsWith(`${HOST_ONE}/`))).toBe(true);

    const balances = await indexer.getAddressUtxos(ADDRESS);
    expect(balances).toEqual([
      {
        txid: "a-09",
        vout: 0,
        valueSats: 12_345,
        status: { confirmed: true, blockTime: 1_700_000_000 },
      },
    ]);
    expect(calls.filter((url) => isUtxoPage(url))).toEqual([
      `${HOST_ONE}/address/${ADDRESS}/utxo`,
    ]);
  });
});
