import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getCrypto } from "./crypto/[symbol]/route";
import { GET as getIsin } from "./isin/[isin]/route";
import { GET as getTicker } from "./ticker/[ticker]/route";

const { getApiUserId, loadHoldingLogo, consumeUserRateLimit } = vi.hoisted(
  () => ({
    getApiUserId: vi.fn(),
    loadHoldingLogo: vi.fn(),
    consumeUserRateLimit: vi.fn(),
  }),
);

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/captain/holdings/holding-logo", () => ({
  loadHoldingLogo: (...args: unknown[]) => loadHoldingLogo(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  isRateLimitExceededError: (error: unknown) =>
    error instanceof Error && error.name === "RateLimitExceededError",
}));

function request(path: string, headers?: HeadersInit): Request {
  return new Request(`http://localhost${path}`, { headers });
}

describe("GET /api/logos/isin and /api/logos/crypto", () => {
  beforeEach(() => {
    getApiUserId.mockResolvedValue("user-1");
    loadHoldingLogo.mockReset();
    consumeUserRateLimit.mockReset();
    consumeUserRateLimit.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("requires a signed-in session", async () => {
    getApiUserId.mockResolvedValue(null);
    const response = await getIsin(request("/api/logos/isin/US0378331005"), {
      params: Promise.resolve({ isin: "US0378331005" }),
    });
    expect(response.status).toBe(401);
    expect(loadHoldingLogo).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
  });

  it("rejects a ticker and a fork without a lookup", async () => {
    const ticker = await getIsin(request("/api/logos/isin/SAP.DE"), {
      params: Promise.resolve({ isin: "SAP.DE" }),
    });
    const fork = await getCrypto(request("/api/logos/crypto/BTCB2"), {
      params: Promise.resolve({ symbol: "BTCB2" }),
    });
    expect(ticker.status).toBe(404);
    expect(fork.status).toBe(404);
    expect(ticker.headers.get("cache-control")).toBe("private, no-store");
    expect(loadHoldingLogo).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
  });

  it("loads an ISIN and a coin symbol", async () => {
    loadHoldingLogo.mockResolvedValue({ status: "miss" });
    const isin = await getIsin(request("/api/logos/isin/us0378331005"), {
      params: Promise.resolve({ isin: "us0378331005" }),
    });
    const coin = await getCrypto(request("/api/logos/crypto/xbt"), {
      params: Promise.resolve({ symbol: "xbt" }),
    });
    expect(isin.status).toBe(404);
    expect(isin.headers.get("cache-control")).toBe("private, max-age=300");
    expect(isin.headers.get("cache-control")).not.toContain("s-maxage");
    expect(coin.status).toBe(404);
    expect(coin.headers.get("cache-control")).toBe("private, max-age=300");
    expect(loadHoldingLogo).toHaveBeenNthCalledWith(1, {
      kind: "isin",
      value: "US0378331005",
    });
    expect(loadHoldingLogo).toHaveBeenNthCalledWith(2, {
      kind: "crypto",
      value: "BTC",
    });
    const listing = await getTicker(request("/api/logos/ticker/TL0~F"), {
      params: Promise.resolve({ ticker: "TL0~F" }),
    });
    expect(listing.status).toBe(404);
    expect(loadHoldingLogo).toHaveBeenNthCalledWith(3, {
      kind: "ticker",
      value: "TL0.F",
    });
    expect(consumeUserRateLimit).toHaveBeenCalledTimes(3);
    expect(consumeUserRateLimit).toHaveBeenCalledWith("user-1", "holding_logo");
  });

  it("serves the file and answers 304 from the etag", async () => {
    loadHoldingLogo.mockResolvedValue({
      status: "file",
      bytes: Uint8Array.from([1, 2, 3, 4]),
      contentType: "image/webp",
      etag: "9f2c1e7a4b8d3f60",
    });
    const response = await getIsin(request("/api/logos/isin/US0378331005"), {
      params: Promise.resolve({ isin: "US0378331005" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toContain("s-maxage=604800");
    expect(response.headers.get("etag")).toBe('"9f2c1e7a4b8d3f60"');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([
      1, 2, 3, 4,
    ]);

    const again = await getIsin(
      request("/api/logos/isin/US0378331005", {
        "if-none-match": '"9f2c1e7a4b8d3f60"',
      }),
      { params: Promise.resolve({ isin: "US0378331005" }) },
    );
    expect(again.status).toBe(304);
  });

  it("returns 429 when this captain is over the hourly logo limit", async () => {
    const error = new Error("Rate limit reached");
    error.name = "RateLimitExceededError";
    Object.assign(error, { windowMs: 3_600_000, max: 180 });
    consumeUserRateLimit.mockRejectedValue(error);

    const response = await getIsin(request("/api/logos/isin/US0378331005"), {
      params: Promise.resolve({ isin: "US0378331005" }),
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(loadHoldingLogo).not.toHaveBeenCalled();
  });

  it("does not serve an svg mark", async () => {
    loadHoldingLogo.mockResolvedValue({
      status: "file",
      bytes: Uint8Array.from([60, 115, 118, 103]),
      contentType: "image/svg+xml",
      etag: "svg",
    });
    const response = await getCrypto(request("/api/logos/crypto/ETH"), {
      params: Promise.resolve({ symbol: "ETH" }),
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.body).toBeNull();
  });

  it("does not cache a skip", async () => {
    loadHoldingLogo.mockResolvedValue({ status: "skip" });
    const response = await getCrypto(request("/api/logos/crypto/ETH"), {
      params: Promise.resolve({ symbol: "ETH" }),
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
