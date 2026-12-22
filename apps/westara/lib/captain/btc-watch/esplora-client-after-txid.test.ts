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

const ADDRESS = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
const OTHER_ADDRESS = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";
const HOST = "https://mempool-node.example/api";
const ESPLORA_PAGE = 25;
const ELECTRUM_PAGE = 10;

type HistoryRow = { txid: string; height: number };

function history(count: number, prefix = "t"): HistoryRow[] {
  // Index 0 is the newest. height 0 means unconfirmed.
  return Array.from({ length: count }, (_, i) => ({
    txid: `${prefix}${String(i).padStart(3, "0")}`,
    height: 900_000 - i,
  }));
}

function txBody(row: HistoryRow) {
  return {
    txid: row.txid,
    status:
      row.height > 0
        ? { confirmed: true, block_time: 1_700_000_000 + row.height }
        : { confirmed: false },
    vin: [],
    vout: [],
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type Route = {
  kind: "txs" | "chain" | "after" | "count" | "utxo" | "other";
  after?: string;
  last?: string;
};

function route(url: string): Route {
  const u = new URL(url);
  const path = u.pathname.replace(/^\/api/, "");
  const chain = /^\/address\/[^/]+\/txs\/chain\/([^/]+)$/.exec(path);
  if (chain) return { kind: "chain", last: chain[1] };
  if (/^\/address\/[^/]+\/txs$/.test(path)) {
    const after = u.searchParams.get("after_txid");
    return after ? { kind: "after", after } : { kind: "txs" };
  }
  if (/^\/address\/[^/]+\/utxo$/.test(path)) return { kind: "utxo" };
  if (/^\/address\/[^/]+$/.test(path)) return { kind: "count" };
  return { kind: "other" };
}

type ElectrumOptions = {
  /** Answer every after_txid like an unknown cursor (page one again). */
  echoAfter?: boolean;
  /** Status for after_txid pages instead of serving them. */
  afterStatus?: number;
  /** Status for GET /address/:a (tx_count). */
  countStatus?: number;
};

/**
 * Stock mempool 3.3.2 in Electrum mode, modelled on
 * backend/src/api/bitcoin/electrum-api.ts $getAddressTransactions:
 * sort by height descending (unconfirmed first), cursor lookup with the
 * `if (pos)` quirk, fixed page size 10, and no /txs/chain route (Express 404).
 */
function electrumServer(rows: HistoryRow[], options: ElectrumOptions = {}) {
  const sorted = [...rows].sort(
    (a, b) => (b.height || 9_999_999) - (a.height || 9_999_999),
  );
  return (url: string): Response => {
    const r = route(url);
    if (r.kind === "chain") return new Response("Cannot GET", { status: 404 });
    if (r.kind === "count") {
      if (options.countStatus) {
        return new Response("err", { status: options.countStatus });
      }
      const unconfirmed = sorted.filter((row) => !row.height).length;
      return json({
        chain_stats: { tx_count: sorted.length - unconfirmed },
        mempool_stats: { tx_count: unconfirmed },
      });
    }
    if (r.kind === "utxo") {
      return json([
        {
          txid: "t000",
          vout: 0,
          value: 12_345,
          status: { confirmed: true, block_time: 1_700_000_000 },
        },
      ]);
    }
    if (r.kind === "txs" || r.kind === "after") {
      let start = 0;
      if (r.kind === "after") {
        if (options.afterStatus) {
          return new Response("no", { status: options.afterStatus });
        }
        if (!options.echoAfter) {
          const pos = sorted.findIndex((row) => row.txid === r.after);
          if (pos) start = pos + 1;
        }
      }
      const end = Math.min(start + ELECTRUM_PAGE, sorted.length);
      return json(sorted.slice(start, end).map(txBody));
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

/** Real Esplora: 25 per page, /txs/chain/:last works, after_txid is ignored. */
function esploraServer(rows: HistoryRow[]) {
  return (url: string): Response => {
    const r = route(url);
    if (r.kind === "txs" || r.kind === "after") {
      return json(rows.slice(0, ESPLORA_PAGE).map(txBody));
    }
    if (r.kind === "chain") {
      const pos = rows.findIndex((row) => row.txid === r.last);
      const start = pos + 1;
      return json(rows.slice(start, start + ESPLORA_PAGE).map(txBody));
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

describe("fetchEsploraAddressTxs after_txid fallback", () => {
  const calls: string[] = [];

  async function load() {
    vi.resetModules();
    return import("./esplora-client");
  }

  function stub(handler: (url: string) => Response | Promise<Response>) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return handler(url);
      }),
    );
  }

  function kinds(): string[] {
    return calls.map((url) => {
      const r = route(url);
      return r.kind === "after"
        ? `after:${r.after}`
        : r.kind === "chain"
          ? `chain:${r.last}`
          : r.kind;
    });
  }

  beforeEach(async () => {
    calls.length = 0;
    const { logger } = await import("@/lib/logger");
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stock 3.3.2 Electrum: 25 txs, chain 404 then after_txid pages, count stop", async () => {
    const rows = history(25);
    stub(electrumServer(rows));
    const { fetchEsploraAddressTxs } = await load();

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got.map((tx) => tx.txid)).toEqual(rows.map((row) => row.txid));
    expect(kinds()).toEqual([
      "txs",
      "chain:t009",
      "count",
      "after:t009",
      "after:t019",
    ]);
  });

  it("stops on the exact tx_count without a trailing empty page", async () => {
    const rows = history(20);
    stub(electrumServer(rows));
    const { fetchEsploraAddressTxs } = await load();

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got).toHaveLength(20);
    expect(kinds()).toEqual(["txs", "chain:t009", "count", "after:t009"]);
  });

  it("stops at the 500-tx cap and logs history_truncated", async () => {
    const rows = history(620);
    stub(electrumServer(rows));
    const { fetchEsploraAddressTxs } = await load();
    const { logger } = await import("@/lib/logger");

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got).toHaveLength(500);
    const warn = vi
      .mocked(logger.warn)
      .mock.calls.find(([event]) =>
        String(event).endsWith("history_truncated"),
      );
    expect(warn?.[1]).toMatchObject({ expected: 620, got: 500 });
    expect(JSON.stringify(warn)).not.toContain(ADDRESS);
  });

  it("ends on a repeated page when the host echoes page one (if(pos) quirk)", async () => {
    const rows = history(25);
    stub(electrumServer(rows, { echoAfter: true }));
    const { fetchEsploraAddressTxs } = await load();
    const { logger } = await import("@/lib/logger");

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got.map((tx) => tx.txid)).toEqual(
      rows.slice(0, 10).map((row) => row.txid),
    );
    expect(calls.length).toBeLessThanOrEqual(5);
    expect(
      vi
        .mocked(logger.warn)
        .mock.calls.some(([event]) =>
          String(event).endsWith("history_truncated"),
        ),
    ).toBe(true);
  });

  it("keeps real Esplora on /txs/chain and never sends after_txid or reads the count", async () => {
    const rows = history(60);
    stub(esploraServer(rows));
    const { fetchEsploraAddressTxs } = await load();

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got.map((tx) => tx.txid)).toEqual(rows.map((row) => row.txid));
    expect(kinds().some((k) => k.startsWith("after") || k === "count")).toBe(
      false,
    );
  });

  it("host that 404s the chain route and ignores after_txid ends after one repeated page", async () => {
    const rows = history(60);
    const esplora = esploraServer(rows);
    stub((url) => {
      if (route(url).kind === "chain")
        return new Response("no", { status: 404 });
      if (route(url).kind === "count")
        return new Response("no", { status: 404 });
      return esplora(url);
    });
    const { fetchEsploraAddressTxs } = await load();

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got.map((tx) => tx.txid)).toEqual(
      rows.slice(0, ESPLORA_PAGE).map((row) => row.txid),
    );
    expect(calls.length).toBeLessThanOrEqual(5);
  });

  it("remembers a 404 chain route per base and skips the probe for the next address", async () => {
    const rows = history(25);
    stub(electrumServer(rows));
    const { fetchEsploraAddressTxs } = await load();

    await fetchEsploraAddressTxs(HOST, ADDRESS);
    calls.length = 0;
    const got = await fetchEsploraAddressTxs(HOST, OTHER_ADDRESS);

    expect(got).toHaveLength(25);
    expect(kinds().some((k) => k.startsWith("chain"))).toBe(false);
    expect(kinds().filter((k) => k.startsWith("after"))).toHaveLength(2);
  });

  it("probes the chain route again after the memo TTL", async () => {
    const rows = history(25);
    stub(electrumServer(rows));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T08:00:00Z"));
    const { fetchEsploraAddressTxs } = await load();

    await fetchEsploraAddressTxs(HOST, ADDRESS);
    vi.setSystemTime(new Date("2026-12-06T08:16:00Z"));
    calls.length = 0;
    await fetchEsploraAddressTxs(HOST, OTHER_ADDRESS);

    expect(kinds().some((k) => k.startsWith("chain"))).toBe(true);
  });

  it("ends history when after_txid itself answers 404, 405 or 501", async () => {
    for (const status of [404, 405, 501]) {
      calls.length = 0;
      const rows = history(25);
      stub(electrumServer(rows, { afterStatus: status }));
      const { fetchEsploraAddressTxs } = await load();

      const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

      expect(got.map((tx) => tx.txid)).toEqual(
        rows.slice(0, 10).map((row) => row.txid),
      );
    }
  });

  it("ignores a failing tx_count call and finishes on the empty page", async () => {
    const rows = history(25);
    stub(electrumServer(rows, { countStatus: 500 }));
    const { fetchEsploraAddressTxs } = await load();

    const got = await fetchEsploraAddressTxs(HOST, ADDRESS);

    expect(got).toHaveLength(25);
  });

  it("an after_txid page may take longer than the 4 s address timeout without aborting", async () => {
    const rows = history(25);
    const server = electrumServer(rows);
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (route(url).kind !== "after") return server(url);
        return new Promise<Response>((resolve, reject) => {
          const timer = setTimeout(() => resolve(server(url)), 5_000);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("aborted", "AbortError"));
          });
        });
      }),
    );
    const { fetchEsploraAddressTxs } = await load();

    const pending = fetchEsploraAddressTxs(HOST, ADDRESS, 0, 4_000);
    await vi.advanceTimersByTimeAsync(5_100);
    await vi.advanceTimersByTimeAsync(5_100);
    const got = await pending;

    expect(got).toHaveLength(25);
  });

  it("stops paging at the sync deadline, keeps earlier txs, and logs the budget", async () => {
    const rows = history(25);
    stub(electrumServer(rows));
    const { createEsploraIndexer } = await load();
    const { logger } = await import("@/lib/logger");

    const got = await createEsploraIndexer(HOST).getAddressTxs(ADDRESS, {
      deadlineMs: Date.now() - 1,
    });

    expect(got.map((tx) => tx.txid)).toEqual(
      rows.slice(0, 10).map((row) => row.txid),
    );
    expect(kinds().some((k) => k.startsWith("after"))).toBe(false);
    const warn = vi
      .mocked(logger.warn)
      .mock.calls.find(([event]) =>
        String(event).endsWith("history_truncated"),
      );
    expect(warn?.[1]).toMatchObject({ reason: "budget" });
  });
});
