import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  LEGAL_OPERATOR_CACHE_TTL_MS,
  LEGAL_OPERATOR_FALLBACK_TTL_MS,
  legalOperatorToStorage,
} from "@captain/marketing-shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  reads: 0,
  probes: 0,
  fail: false,
  payload: null as Record<string, unknown> | null,
  updatedAt: null as Date | null,
}));

vi.mock("@/lib/db", () => ({
  withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) => {
    if (db.fail) throw new Error("db down");
    return fn({
      select: (fields: Record<string, unknown>) => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              if (!("payload" in fields)) {
                db.probes += 1;
                return db.payload ? [{ updatedAt: db.updatedAt }] : [];
              }
              db.reads += 1;
              return db.payload
                ? [
                    {
                      payload: db.payload,
                      updatedAt: db.updatedAt,
                      updatedBy: null,
                    },
                  ]
                : [];
            },
          }),
        }),
      }),
      insert: () => ({
        values: () => ({ onConflictDoUpdate: async () => undefined }),
      }),
    });
  },
}));

const {
  getResolvedLegalOperator,
  invalidateLegalOperatorCache,
  setLegalOperator,
} = await import("./legal-operator-store");

const OPS_OPERATOR = {
  ...DEFAULT_MARKETING_LEGAL_OPERATOR,
  operatorName: "Westara Ops GbR",
};

describe("getResolvedLegalOperator cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
    db.reads = 0;
    db.probes = 0;
    db.fail = false;
    db.updatedAt = new Date("2026-11-26T11:00:00Z");
    db.payload = legalOperatorToStorage(OPS_OPERATOR);
    invalidateLegalOperatorCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the DB once per hour, not once a minute", async () => {
    const first = await getResolvedLegalOperator();
    expect(first.source).toBe("ops");
    expect(first.operator.operatorName).toBe("Westara Ops GbR");

    for (let minute = 1; minute < 60; minute += 1) {
      vi.advanceTimersByTime(60_000);
      await getResolvedLegalOperator();
    }
    expect(db.reads).toBe(1);

    vi.setSystemTime(Date.now() + LEGAL_OPERATOR_CACHE_TTL_MS);
    await getResolvedLegalOperator();
    expect(db.reads).toBe(2);
  });

  it("bypasses the cache for fresh reads (Ops editor)", async () => {
    await getResolvedLegalOperator();
    await getResolvedLegalOperator({ fresh: true });
    expect(db.reads).toBe(2);
  });

  it("drops the cache on save so this instance serves the new identity", async () => {
    await getResolvedLegalOperator();
    await setLegalOperator(
      { ...OPS_OPERATOR, operatorName: "Westara Neu GbR" },
      "user-1",
    );
    db.payload = legalOperatorToStorage({
      ...OPS_OPERATOR,
      operatorName: "Westara Neu GbR",
    });
    const next = await getResolvedLegalOperator();
    expect(next.operator.operatorName).toBe("Westara Neu GbR");
    expect(db.reads).toBe(2);
  });

  it("caches a DB failure only briefly and flags it as fallback", async () => {
    db.fail = true;
    const fallback = await getResolvedLegalOperator();
    expect(fallback.source).toBe("defaults");
    expect(fallback.fallback).toBe(true);

    db.fail = false;
    vi.setSystemTime(Date.now() + LEGAL_OPERATOR_FALLBACK_TTL_MS + 1);
    const recovered = await getResolvedLegalOperator();
    expect(recovered.source).toBe("ops");
    expect(recovered.fallback).toBeUndefined();
  });

  it("throws on a fresh read when the DB fails and keeps the good cache entry", async () => {
    const good = await getResolvedLegalOperator();
    expect(good.source).toBe("ops");

    db.fail = true;
    await expect(getResolvedLegalOperator({ fresh: true })).rejects.toThrow(
      "db down",
    );

    const cached = await getResolvedLegalOperator();
    expect(cached.source).toBe("ops");
    expect(cached.fallback).toBeUndefined();
    expect(db.reads).toBe(1);
  });

  it("caches 'no row' defaults like a good read (not a failure)", async () => {
    db.payload = null;
    const resolved = await getResolvedLegalOperator();
    expect(resolved.source).toBe("defaults");
    expect(resolved.fallback).toBeUndefined();
  });

  it("another instance holding the old entry serves the new identity after a save elsewhere (no 1 h wait)", async () => {
    // Instance A (this module) warms its memory with the old identity.
    const old = await getResolvedLegalOperator();
    expect(old.operator.operatorName).toBe("Westara Ops GbR");

    // Instance B handles the Ops save: its own cache is cleared, A's is not.
    vi.resetModules();
    const instanceB = await import("./legal-operator-store");
    db.payload = legalOperatorToStorage({
      ...OPS_OPERATOR,
      operatorName: "Westara Neu GbR",
    });
    db.updatedAt = new Date("2026-11-26T12:03:00Z");
    await instanceB.setLegalOperator(
      { ...OPS_OPERATOR, operatorName: "Westara Neu GbR" },
      "user-1",
    );

    // Plain readers on A see the bumped marker and reload at once.
    vi.advanceTimersByTime(5 * 60_000);
    const plain = await getResolvedLegalOperator();
    expect(plain.operator.operatorName).toBe("Westara Neu GbR");
  });

  it("plain reader reloads when a cached older entry has a bumped updated_at", async () => {
    const old = await getResolvedLegalOperator();
    expect(old.operator.operatorName).toBe("Westara Ops GbR");
    expect(db.reads).toBe(1);

    db.payload = legalOperatorToStorage({
      ...OPS_OPERATOR,
      operatorName: "Westara Neu GbR",
    });
    db.updatedAt = new Date("2026-11-26T12:03:00Z");

    const next = await getResolvedLegalOperator();
    expect(next.operator.operatorName).toBe("Westara Neu GbR");
    expect(next.updatedAt).toBe("2026-11-26T12:03:00.000Z");
    expect(db.reads).toBe(2);
  });

  it("plain reader serves the cache with only a probe while updated_at is unchanged, and survives a probe error", async () => {
    await getResolvedLegalOperator();
    await getResolvedLegalOperator();
    await getResolvedLegalOperator();
    expect(db.reads).toBe(1);
    expect(db.probes).toBe(2);

    db.fail = true;
    const kept = await getResolvedLegalOperator();
    expect(kept.source).toBe("ops");
    expect(kept.fallback).toBeUndefined();
  });
});
