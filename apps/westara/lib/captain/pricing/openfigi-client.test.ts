import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  lookupOpenFigiListings,
  resetOpenFigiStateForTests,
  resolveOpenFigiListing,
} from "@/lib/captain/pricing/openfigi-client";

const ISIN = "DE0007164600";
const row = (ticker: string, exchCode: string) => ({
  ticker,
  exchCode,
  marketSector: "Equity",
});

function jsonRes(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

beforeEach(() => resetOpenFigiStateForTests());

type Call = [string, RequestInit | undefined];
function bodyOf(fetchImpl: { mock: { calls: unknown[][] } }, index: number) {
  const call = fetchImpl.mock.calls[index] as unknown as Call;
  return JSON.parse(String(call[1]?.body)) as Array<Record<string, unknown>>;
}

describe("openfigi client", () => {
  it("maps an ISIN, preferring the EU listing, keyless", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonRes([{ data: [row("SAP", "UN"), row("SAP", "GY")] }]),
    );
    const listing = await resolveOpenFigiListing(
      { isin: ISIN },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(listing?.pricingTicker).toBe("SAP.DE");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.openfigi.com/v3/mapping");
    expect(JSON.parse(init.body as string)).toEqual([
      { idType: "ID_ISIN", idValue: ISIN },
    ]);
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key/i);
  });

  it("maps a WKN with ID_WERTPAPIER", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonRes([{ data: [row("BMW", "GY")] }]),
    );
    const listing = await resolveOpenFigiListing(
      { wkn: "519000" },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(listing?.pricingTicker).toBe("BMW.DE");
    expect(bodyOf(fetchImpl, 0)[0]?.idType).toBe("ID_WERTPAPIER");
  });

  it("retries with includeUnlistedEquities only when the first map is empty", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonRes([{ warning: "No identifier found." }]))
      .mockResolvedValueOnce(jsonRes([{ data: [row("ABC", "GF")] }]));
    const listing = await resolveOpenFigiListing(
      { isin: ISIN },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(listing?.pricingTicker).toBe("ABC.F");
    expect(bodyOf(fetchImpl, 0)[0]?.includeUnlistedEquities).toBeUndefined();
    expect(bodyOf(fetchImpl, 1)[0]?.includeUnlistedEquities).toBe(true);
  });

  it("does not retry unlisted when the first map hits", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonRes([{ data: [row("SAP", "GY")] }]),
    );
    await resolveOpenFigiListing(
      { isin: ISIN },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("batches at most 10 jobs per request", async () => {
    const fetchImpl = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const jobs = JSON.parse(init?.body as string) as unknown[];
      return jsonRes(jobs.map(() => ({ data: [row("AAA", "GY")] })));
    });
    const ids = Array.from({ length: 23 }, (_, i) => ({
      idType: "ID_WERTPAPIER" as const,
      idValue: `A${String(i).padStart(5, "0")}`,
    }));
    const out = await lookupOpenFigiListings(ids, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out.size).toBe(23);
    const sizes = fetchImpl.mock.calls.map(
      (c) => (JSON.parse(c[1]?.body as string) as unknown[]).length,
    );
    expect(sizes).toEqual([10, 10, 3]);
  });

  it("honours retry-after once with a bounded wait, then gives up", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi.fn(
      async () =>
        new Response("", { status: 429, headers: { "retry-after": "600" } }),
    );
    const listing = await resolveOpenFigiListing(
      { isin: ISIN },
      { fetchImpl: fetchImpl as unknown as typeof fetch, sleep },
    );
    expect(listing).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(5_000);
  });

  it("recovers when the retry after 429 succeeds", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("", { status: 429, headers: { "retry-after": "1" } }),
      )
      .mockResolvedValueOnce(jsonRes([{ data: [row("SAP", "GY")] }]));
    const listing = await resolveOpenFigiListing(
      { isin: ISIN },
      { fetchImpl: fetchImpl as unknown as typeof fetch, sleep },
    );
    expect(listing?.pricingTicker).toBe("SAP.DE");
    expect(sleep).toHaveBeenCalledWith(1_000);
  });

  it("caches mappings and negative results (no second request)", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonRes([{ data: [row("SAP", "GY")] }]),
    );
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch };
    await resolveOpenFigiListing({ isin: ISIN }, deps);
    await resolveOpenFigiListing({ isin: ISIN }, deps);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("negative-caches failures briefly and never throws", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network");
    });
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch };
    expect(await resolveOpenFigiListing({ isin: ISIN }, deps)).toBeNull();
    expect(await resolveOpenFigiListing({ isin: ISIN }, deps)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("ignores malformed identifiers without a network call", async () => {
    const fetchImpl = vi.fn();
    expect(
      await resolveOpenFigiListing(
        { isin: "nope", wkn: "x" },
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
