import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadHoldingLogo } from "@/lib/captain/holdings/holding-logo";

const { withOwnerDb, fetchLogoDevBrandImage } = vi.hoisted(() => ({
  withOwnerDb: vi.fn(),
  fetchLogoDevBrandImage: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  withOwnerDb: (...args: unknown[]) => withOwnerDb(...args),
}));

vi.mock("@/lib/captain/merchants/logo-dev-client", () => ({
  fetchLogoDevBrandImage: (...args: unknown[]) =>
    fetchLogoDevBrandImage(...args),
}));

type Stored = {
  lookupKey: string;
  status: "ready" | "missing";
  contentType: string | null;
  bodyBase64: string | null;
  etag: string | null;
  fetchedAt: Date;
};

let row: Stored | null = null;
const writes: Stored[] = [];

function db() {
  return {
    select() {
      return {
        from() {
          return {
            where() {
              return {
                limit: async () => (row ? [row] : []),
              };
            },
          };
        },
      };
    },
    insert() {
      return {
        values(value: Stored) {
          return {
            onConflictDoUpdate: async () => {
              writes.push(value);
              row = value;
            },
          };
        },
      };
    },
  };
}

describe("loadHoldingLogo", () => {
  beforeEach(() => {
    row = null;
    writes.length = 0;
    withOwnerDb.mockReset();
    fetchLogoDevBrandImage.mockReset();
    withOwnerDb.mockImplementation(async (fn: (database: unknown) => unknown) =>
      fn(db()),
    );
  });

  it("serves a fresh file without calling Logo.dev", async () => {
    row = {
      lookupKey: "isin:US0378331005",
      status: "ready",
      contentType: "image/webp",
      bodyBase64: Buffer.from([1, 2, 3]).toString("base64"),
      etag: "etag-1",
      fetchedAt: new Date(),
    };
    const loaded = await loadHoldingLogo({
      kind: "isin",
      value: "us0378331005",
    });
    expect(loaded).toMatchObject({
      status: "file",
      contentType: "image/webp",
      etag: "etag-1",
    });
    if (loaded.status === "file")
      expect(Array.from(loaded.bytes)).toEqual([1, 2, 3]);
    expect(fetchLogoDevBrandImage).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });

  it("serves a fresh miss without calling Logo.dev", async () => {
    row = {
      lookupKey: "crypto:BTC",
      status: "missing",
      contentType: null,
      bodyBase64: null,
      etag: null,
      fetchedAt: new Date(),
    };
    await expect(
      loadHoldingLogo({ kind: "crypto", value: "btc" }),
    ).resolves.toEqual({ status: "miss" });
    expect(fetchLogoDevBrandImage).not.toHaveBeenCalled();
  });

  it("stores a file and an ISIN miss, and does not store a crypto miss or a skip", async () => {
    fetchLogoDevBrandImage.mockResolvedValueOnce({
      bytes: Uint8Array.from([9]),
      contentType: "image/webp",
      etag: "abc",
    });
    const file = await loadHoldingLogo({
      kind: "isin",
      value: "US0378331005",
    });
    expect(file.status).toBe("file");
    expect(fetchLogoDevBrandImage).toHaveBeenCalledWith(
      { lookup: "isin", key: "US0378331005" },
      { size: "64" },
    );
    expect(writes[0]).toMatchObject({
      lookupKey: "isin:US0378331005",
      status: "ready",
    });

    row = null;
    writes.length = 0;
    fetchLogoDevBrandImage.mockResolvedValueOnce("missing");
    await expect(
      loadHoldingLogo({ kind: "isin", value: "IE00B4L5Y983" }),
    ).resolves.toEqual({ status: "miss" });
    expect(writes[0]).toMatchObject({
      lookupKey: "isin:IE00B4L5Y983",
      status: "missing",
      bodyBase64: null,
    });

    row = null;
    writes.length = 0;
    fetchLogoDevBrandImage.mockResolvedValueOnce("missing");
    await expect(
      loadHoldingLogo({ kind: "crypto", value: "ETH" }),
    ).resolves.toEqual({ status: "miss" });
    expect(writes).toHaveLength(0);

    row = null;
    writes.length = 0;
    fetchLogoDevBrandImage.mockResolvedValueOnce("skip");
    await expect(
      loadHoldingLogo({ kind: "isin", value: "US0378331005" }),
    ).resolves.toEqual({ status: "skip" });
    expect(writes).toHaveLength(0);
  });

  it("shares one Logo.dev call for the same key", async () => {
    let resolveFetch: ((value: unknown) => void) | undefined;
    const gate = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    fetchLogoDevBrandImage.mockImplementation(() => gate);
    const first = loadHoldingLogo({ kind: "crypto", value: "SOL" });
    const second = loadHoldingLogo({ kind: "crypto", value: "sol" });
    await Promise.resolve();
    resolveFetch?.({
      bytes: Uint8Array.from([4]),
      contentType: "image/webp",
      etag: "shared",
    });
    const [a, b] = await Promise.all([first, second]);
    expect(a).toMatchObject({ status: "file" });
    expect(b).toMatchObject({ status: "file" });
    expect(fetchLogoDevBrandImage).toHaveBeenCalledTimes(1);
  });

  it("does not look up a fork symbol", async () => {
    await expect(
      loadHoldingLogo({ kind: "crypto", value: "BTCB2" }),
    ).resolves.toEqual({ status: "skip" });
    expect(fetchLogoDevBrandImage).not.toHaveBeenCalled();
    expect(withOwnerDb).not.toHaveBeenCalled();
  });
});
