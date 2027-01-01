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

const sovereign = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => sovereign.on,
  isSaaS: () => !sovereign.on,
  getDeploymentMode: () => (sovereign.on ? "sovereign" : "saas"),
}));

/** No real DNS: lan.box is private, meta.box is metadata, the rest public. */
vi.mock("node:dns/promises", () => {
  const lookup = vi.fn(async (host: string) => {
    if (host === "lan.box") return [{ address: "192.168.1.9", family: 4 }];
    if (host === "meta.box") {
      return [{ address: "169.254.169.254", family: 4 }];
    }
    return [{ address: "93.184.216.34", family: 4 }];
  });
  return { lookup, default: { lookup } };
});

import {
  createEsploraIndexer,
  customEsploraUrlParseOptions,
} from "./esplora-client";

const ADDRESS = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
const PRIMARY = "http://192.168.1.50:3006/api";
const PUBLIC_EXPLORERS =
  /mempool\.space|blockstream\.info|mempool\.emzy\.de|mempool\.guide|mempool\.kilombino\.com|public-tail\.example/;
const ENV_KEYS = [
  "BTC_ESPLORA_NO_PUBLIC_FALLBACK",
  "BTC_ESPLORA_FAILOVER_URLS",
  "ESPLORA_FALLBACK_HOSTS",
  "XBT_ESPLORA_FALLBACK_HOSTS",
] as const;

const calls: string[] = [];
const saved: Record<string, string | undefined> = {};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "retry-after": "0" },
  });
}

beforeEach(() => {
  calls.length = 0;
  sovereign.on = true;
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
});

describe("BTC_ESPLORA_NO_PUBLIC_FALLBACK", () => {
  function primaryBusyElseEmpty() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith(`${PRIMARY}/`)) return json("busy", 429);
        return json([]);
      }),
    );
  }

  it("on: a busy Bitcoin BTC primary fails the sync without any public explorer", async () => {
    process.env.BTC_ESPLORA_NO_PUBLIC_FALLBACK = "true";
    process.env.BTC_ESPLORA_FAILOVER_URLS = "https://public-tail.example/api";
    process.env.ESPLORA_FALLBACK_HOSTS = "https://public-tail.example/api";
    primaryBusyElseEmpty();
    const indexer = createEsploraIndexer(PRIMARY, { platformFailover: true });
    await expect(indexer.getAddressUtxos(ADDRESS)).rejects.toThrow(
      "ESPLORA_HTTP_429",
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith(`${PRIMARY}/`))).toBe(true);
    expect(calls.join(" ")).not.toMatch(PUBLIC_EXPLORERS);
  });

  it("on: a Bitcoin XBT primary 404 fails without the XBT public tail", async () => {
    process.env.BTC_ESPLORA_NO_PUBLIC_FALLBACK = "1";
    process.env.XBT_ESPLORA_FALLBACK_HOSTS = "https://public-tail.example/api";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith(`${PRIMARY}/`)) return json("missing", 404);
        return json([]);
      }),
    );
    const indexer = createEsploraIndexer(PRIMARY, { xbtFailover: true });
    await expect(indexer.getAddressUtxos(ADDRESS)).rejects.toThrow(
      "ESPLORA_HTTP_404",
    );
    expect(calls.every((url) => url.startsWith(`${PRIMARY}/`))).toBe(true);
    expect(calls.join(" ")).not.toMatch(PUBLIC_EXPLORERS);
  });

  it("off: a busy Bitcoin BTC primary still hops to the public default tail", async () => {
    primaryBusyElseEmpty();
    const indexer = createEsploraIndexer(PRIMARY, { platformFailover: true });
    await expect(indexer.getAddressUtxos(ADDRESS)).resolves.toEqual([]);
    expect(
      calls.some((url) => url.startsWith("https://mempool.space/api/")),
    ).toBe(true);
  });

  it("on with a private primary on SaaS: nothing is contacted", async () => {
    sovereign.on = false;
    process.env.BTC_ESPLORA_NO_PUBLIC_FALLBACK = "true";
    primaryBusyElseEmpty();
    const indexer = createEsploraIndexer(PRIMARY, { platformFailover: true });
    await expect(indexer.getAddressUtxos(ADDRESS)).rejects.toThrow(
      "SSRF_BLOCKED",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("custom Esplora URL on a self-hosted install", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return json([]);
      }),
    );
  });

  it("parse options allow http + private hosts only when self-hosted", () => {
    expect(customEsploraUrlParseOptions()).toEqual({
      allowHttp: true,
      allowPrivateHosts: true,
    });
    sovereign.on = false;
    expect(customEsploraUrlParseOptions()).toEqual({
      allowHttp: false,
      allowPrivateHosts: false,
    });
  });

  it.each([PRIMARY, "http://lan.box:3006/api"])(
    "self-hosted: reaches %s on one host",
    async (base) => {
      await expect(
        createEsploraIndexer(base).getAddressUtxos(ADDRESS),
      ).resolves.toEqual([]);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((url) => url.startsWith(`${base}/`))).toBe(true);
    },
  );

  it.each([PRIMARY, "http://lan.box:3006/api"])(
    "SaaS: rejects %s before any request",
    async (base) => {
      sovereign.on = false;
      await expect(
        createEsploraIndexer(base).getAddressUtxos(ADDRESS),
      ).rejects.toThrow("SSRF_BLOCKED");
      expect(calls).toHaveLength(0);
    },
  );

  it.each(["http://169.254.169.254/api", "http://meta.box/api"])(
    "self-hosted: still rejects metadata %s",
    async (base) => {
      await expect(
        createEsploraIndexer(base).getAddressUtxos(ADDRESS),
      ).rejects.toThrow("SSRF_BLOCKED");
      expect(calls).toHaveLength(0);
    },
  );

  it("never falls back to a public explorer when the custom host fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return json("busy", 429);
      }),
    );
    await expect(
      createEsploraIndexer(PRIMARY).getAddressUtxos(ADDRESS),
    ).rejects.toThrow("ESPLORA_HTTP_429");
    expect(calls.every((url) => url.startsWith(`${PRIMARY}/`))).toBe(true);
    expect(calls.join(" ")).not.toMatch(PUBLIC_EXPLORERS);
  });
});
