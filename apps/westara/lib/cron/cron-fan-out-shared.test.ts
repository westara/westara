import { describe, expect, it } from "vitest";

import {
  applyCursorAndLimit,
  BANK_AIS_PER_SYNC_TIMEOUT_MS,
  BANK_AIS_SYNC_TIMEOUT_CODE,
  connectSyncCronBatchBudgetMs,
  parseCronFanOutSearchParams,
  projectRefreshP95WithShards,
  recommendRefreshShards,
  rotateItems,
  rotationStartIndex,
  selectIdsForFanOut,
  selectIdsForShard,
  shardIndexForId,
  shouldStopForBudget,
  withDeadline,
} from "./cron-fan-out-shared";

describe("shardIndexForId", () => {
  it("is stable and in range", () => {
    const shards = 4;
    const a = shardIndexForId("user-abc", shards);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(shards);
    expect(shardIndexForId("user-abc", shards)).toBe(a);
  });

  it("returns 0 when shards is 1", () => {
    expect(shardIndexForId("anyone", 1)).toBe(0);
  });
});

describe("connectSyncCronBatchBudgetMs", () => {
  it("gives the full per-sync budget early in the run", () => {
    expect(
      connectSyncCronBatchBudgetMs({
        startedAtMs: 0,
        nowMs: 0,
        perSyncBudgetMs: 100_000,
      }),
    ).toBe(100_000);
  });

  it("caps the per-sync budget to the remaining cron time", () => {
    expect(
      connectSyncCronBatchBudgetMs({
        startedAtMs: 0,
        nowMs: 200_000,
        perSyncBudgetMs: 100_000,
      }),
    ).toBe(55_000);
  });

  it("stops starting connections when too little time is left", () => {
    expect(
      connectSyncCronBatchBudgetMs({
        startedAtMs: 0,
        nowMs: 240_000,
        perSyncBudgetMs: 100_000,
      }),
    ).toBeNull();
  });

  it("requires the full budget for syncs that cannot be capped", () => {
    expect(
      connectSyncCronBatchBudgetMs({
        startedAtMs: 0,
        nowMs: 200_000,
        perSyncBudgetMs: 100_000,
        minSyncMs: 100_000,
      }),
    ).toBeNull();
    expect(
      connectSyncCronBatchBudgetMs({
        startedAtMs: 0,
        nowMs: 100_000,
        perSyncBudgetMs: 100_000,
        minSyncMs: 100_000,
      }),
    ).toBe(100_000);
  });
});

describe("selectIdsForShard", () => {
  it("partitions without overlap or drop", () => {
    const ids = Array.from(
      { length: 40 },
      (_, i) => `u${String(i).padStart(3, "0")}`,
    );
    const shards = 4;
    const parts = [0, 1, 2, 3].map((shard) =>
      selectIdsForShard(ids, shard, shards),
    );
    const merged = parts.flat().sort();
    expect(merged).toEqual([...ids].sort());
    const seen = new Set<string>();
    for (const id of merged) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
  });

  it("returns empty for an out-of-range shard", () => {
    expect(selectIdsForShard(["a", "b"], 4, 4)).toEqual([]);
  });
});

describe("parseCronFanOutSearchParams", () => {
  it("defaults to a single shard that refreshes cache", () => {
    const parsed = parseCronFanOutSearchParams(new URLSearchParams());
    expect(parsed).toMatchObject({
      shard: 0,
      shards: 1,
      cursor: null,
      limit: null,
      refreshCache: true,
    });
  });

  it("parses vercel shard query and refreshes cache only on shard 0", () => {
    const s0 = parseCronFanOutSearchParams(
      new URLSearchParams("shard=0&shards=4"),
    );
    const s1 = parseCronFanOutSearchParams(
      new URLSearchParams("shard=1&shards=4"),
    );
    expect(s0.refreshCache).toBe(true);
    expect(s1.refreshCache).toBe(false);
    expect(s1.shard).toBe(1);
    expect(s1.shards).toBe(4);
  });

  it("allows refreshCache override on non-zero shards", () => {
    const parsed = parseCronFanOutSearchParams(
      new URLSearchParams("shard=2&shards=4&refreshCache=1"),
    );
    expect(parsed.refreshCache).toBe(true);
  });
});

describe("rotateItems + cursor", () => {
  it("rotates from start index", () => {
    expect(rotateItems(["a", "b", "c", "d"], 2)).toEqual(["c", "d", "a", "b"]);
  });

  it("applies cursor then limit", () => {
    expect(applyCursorAndLimit(["a", "b", "c", "d"], "c", 2)).toEqual([
      "c",
      "d",
    ]);
  });

  it("rotation start advances by stride each interval", () => {
    const length = 10;
    const interval = 1000;
    const stride = 3;
    const a = rotationStartIndex(length, 0, interval, stride);
    const b = rotationStartIndex(length, 1000, interval, stride);
    expect(a).toBe(0);
    expect(b).toBe(3);
  });
});

describe("selectIdsForFanOut", () => {
  it("returns a shard slice", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const request = parseCronFanOutSearchParams(
      new URLSearchParams("shard=0&shards=2"),
    );
    const slice = selectIdsForFanOut(ids, request, 0);
    const other = selectIdsForFanOut(
      ids,
      parseCronFanOutSearchParams(new URLSearchParams("shard=1&shards=2")),
      0,
    );
    expect([...slice, ...other].sort()).toEqual([...ids].sort());
    expect(slice.some((id) => other.includes(id))).toBe(false);
  });
});

describe("shouldStopForBudget", () => {
  it("stops at budget", () => {
    expect(shouldStopForBudget(1000, 180_000, 181_000)).toBe(true);
    expect(shouldStopForBudget(1000, 180_000, 50_000)).toBe(false);
    expect(shouldStopForBudget(1000, 0, 999_999)).toBe(false);
  });
});

describe("withDeadline", () => {
  it("returns the value when the work finishes in time", async () => {
    await expect(
      withDeadline(Promise.resolve(7), 50, "SYNC_TIMEOUT"),
    ).resolves.toBe(7);
  });

  it("rejects with the stable code when the work outlasts the timeout", async () => {
    const pending = new Promise<number>(() => {});
    await expect(
      withDeadline(pending, 15, BANK_AIS_SYNC_TIMEOUT_CODE),
    ).rejects.toMatchObject({
      message: "SYNC_TIMEOUT",
      code: "SYNC_TIMEOUT",
    });
    expect(BANK_AIS_PER_SYNC_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(BANK_AIS_PER_SYNC_TIMEOUT_MS).toBeLessThanOrEqual(60_000);
  });
});

describe("recommendRefreshShards", () => {
  it("recommends more shards as fleet count grows", () => {
    const at500 = recommendRefreshShards({
      currentFleets: 2,
      refreshP95Ms: 14_415,
      redLineMs: 200_000,
      targetFleets: 500,
    });
    expect(at500).toBeGreaterThanOrEqual(4);
    expect(
      recommendRefreshShards({
        currentFleets: 2,
        refreshP95Ms: 14_415,
        redLineMs: 200_000,
        targetFleets: 50,
      }),
    ).toBeLessThanOrEqual(at500);
  });

  it("projects sharded p95 below naive linear", () => {
    const naive = projectRefreshP95WithShards({
      currentFleets: 2,
      refreshP95Ms: 14_415,
      targetFleets: 500,
      shards: 1,
      cacheShare: 0,
    });
    const sharded = projectRefreshP95WithShards({
      currentFleets: 2,
      refreshP95Ms: 14_415,
      targetFleets: 500,
      shards: 4,
    });
    expect(naive).not.toBeNull();
    expect(sharded).not.toBeNull();
    expect(sharded ?? 0).toBeLessThan(naive ?? 0);
  });
});
