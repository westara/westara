import { describe, expect, it } from "vitest";

import { createOpsSliceCache } from "@/lib/ops/ops-slice-cache";

describe("createOpsSliceCache", () => {
  it("returns the cached value within TTL and coalesces in-flight loads", async () => {
    const cache = createOpsSliceCache<number>(60_000);
    let loads = 0;
    const load = async () => {
      loads += 1;
      return 7;
    };

    const [a, b] = await Promise.all([cache.get(load), cache.get(load)]);
    expect(a).toBe(7);
    expect(b).toBe(7);
    expect(loads).toBe(1);

    const c = await cache.get(load);
    expect(c).toBe(7);
    expect(loads).toBe(1);
  });

  it("forceRefresh bypasses the cache", async () => {
    const cache = createOpsSliceCache<number>(60_000);
    let loads = 0;
    const load = async () => {
      loads += 1;
      return loads;
    };

    await cache.get(load);
    const next = await cache.get(load, { forceRefresh: true });
    expect(next).toBe(2);
    expect(loads).toBe(2);
  });
});
