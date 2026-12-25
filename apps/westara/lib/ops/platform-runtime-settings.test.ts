import { afterEach, describe, expect, it, vi } from "vitest";

const dbState = vi.hoisted(() => ({
  rows: [] as unknown[],
  locked: [] as unknown[],
  error: null as Error | null,
  stampError: null as Error | null,
  calls: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) => {
    if (dbState.error) throw dbState.error;
    const db = {
      select: (cols?: object) => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              const keys =
                cols && typeof cols === "object" ? Object.keys(cols) : [];
              if (
                keys.length === 1 &&
                keys[0] === "updatedAt" &&
                dbState.stampError
              ) {
                throw dbState.stampError;
              }
              return dbState.rows;
            },
            for: async () => dbState.locked,
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => undefined,
        }),
      }),
      insert: () => ({
        values: async () => undefined,
      }),
      transaction: (inner: (tx: unknown) => Promise<unknown>) => inner(db),
    };
    dbState.calls += 1;
    return fn(db);
  },
}));

import {
  clearPlatformRuntimeSettingsCacheForTests,
  getPlatformRuntimeSettings,
  getPlatformRuntimeSettingsMeta,
  PLATFORM_RUNTIME_SETTINGS_CACHE_TTL_MS,
  PlatformRuntimeSettingsReadError,
  peekPlatformRuntimeSettings,
  seedPlatformRuntimeSettingsCacheForTests,
  setStripeAccountMode,
} from "@/lib/ops/platform-runtime-settings";
import { emptyPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings-shared";

describe("getPlatformRuntimeSettings cold read", () => {
  afterEach(() => {
    clearPlatformRuntimeSettingsCacheForTests();
    dbState.rows = [];
    dbState.locked = [];
    dbState.error = null;
    dbState.stampError = null;
    dbState.calls = 0;
    vi.restoreAllMocks();
  });

  function settingsRow(
    mode: "live" | "sandbox",
    updatedAt: string,
  ): Record<string, unknown> {
    return {
      flags: {},
      billing: { stripeMode: mode },
      btcWatch: {},
      connectors: {},
      updatedAt: new Date(updatedAt),
      updatedBy: null,
    };
  }

  function seedMode(
    mode: "live" | "sandbox",
    updatedAt: string,
    ttlMs: number,
  ): void {
    const settings = emptyPlatformRuntimeSettings();
    settings.billing.stripeMode = mode;
    seedPlatformRuntimeSettingsCacheForTests(settings, ttlMs, updatedAt);
  }

  it("does not invent live when the settings row is missing", async () => {
    dbState.rows = [];
    const settings = await getPlatformRuntimeSettings();
    expect(settings.billing.stripeMode).toBeNull();
  });

  it("does not invent live when billing.stripeMode is absent", async () => {
    dbState.rows = [
      {
        flags: {},
        billing: {},
        btcWatch: {},
        connectors: {},
        updatedAt: new Date("2026-10-30T00:00:00Z"),
        updatedBy: null,
      },
    ];
    const settings = await getPlatformRuntimeSettings();
    expect(settings.billing.stripeMode).toBeNull();
  });

  it("loads stripe mode from the database when the cache is cold", async () => {
    dbState.rows = [
      {
        flags: {},
        billing: { stripeMode: "sandbox" },
        btcWatch: {},
        connectors: {},
        updatedAt: new Date("2026-10-30T00:00:00Z"),
        updatedBy: null,
      },
    ];

    const settings = await getPlatformRuntimeSettings();

    expect(settings.billing.stripeMode).toBe("sandbox");
    const meta = await getPlatformRuntimeSettingsMeta();
    expect(meta.source).toBe("db");
    expect(meta.billing.stripeMode).toBe("sandbox");
  });

  it("fails closed when a cold read cannot reach the database", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    dbState.error = new Error("owner db down");

    await expect(getPlatformRuntimeSettings()).rejects.toBeInstanceOf(
      PlatformRuntimeSettingsReadError,
    );
    await expect(getPlatformRuntimeSettings()).rejects.toThrow(
      "PLATFORM_RUNTIME_SETTINGS_UNAVAILABLE",
    );
    expect(peekPlatformRuntimeSettings()).toBeNull();
    expect(consoleError).toHaveBeenCalled();
    const logged = consoleError.mock.calls.flat().join(" ");
    expect(logged).not.toContain("owner db down");
  });

  it("keeps the last database snapshot when a later read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const settings = emptyPlatformRuntimeSettings();
    settings.billing.stripeMode = "sandbox";
    seedPlatformRuntimeSettingsCacheForTests(settings, -1);
    dbState.error = new Error("owner db down");

    const loaded = await getPlatformRuntimeSettings();

    expect(loaded.billing.stripeMode).toBe("sandbox");
  });

  it("keeps the stripe mode cache for 3 seconds", () => {
    expect(PLATFORM_RUNTIME_SETTINGS_CACHE_TTL_MS).toBe(3_000);
  });

  it("does not query while the snapshot is inside the ttl", async () => {
    seedMode("sandbox", "2026-10-01T00:00:00.000Z", 60_000);
    dbState.rows = [settingsRow("live", "2026-10-02T00:00:00.000Z")];

    const settings = await getPlatformRuntimeSettings();

    expect(settings.billing.stripeMode).toBe("sandbox");
    expect(dbState.calls).toBe(0);
  });

  it("keeps the cached mode when the ttl elapsed but updated_at did not change", async () => {
    seedMode("sandbox", "2026-10-01T00:00:00.000Z", -1);
    dbState.rows = [settingsRow("live", "2026-10-01T00:00:00.000Z")];

    const settings = await getPlatformRuntimeSettings();

    expect(settings.billing.stripeMode).toBe("sandbox");
    expect(dbState.calls).toBe(1);
  });

  it("reloads stripe mode when updated_at changed after the ttl", async () => {
    seedMode("sandbox", "2026-10-01T00:00:00.000Z", -1);
    dbState.rows = [settingsRow("live", "2026-10-02T00:00:00.000Z")];

    const settings = await getPlatformRuntimeSettings();

    expect(settings.billing.stripeMode).toBe("live");
    expect(dbState.calls).toBe(2);
  });

  it("keeps the snapshot within the ttl when the updated_at read fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    seedMode("sandbox", "2026-10-01T00:00:00.000Z", 60_000);
    dbState.rows = [settingsRow("live", "2026-10-02T00:00:00.000Z")];
    dbState.stampError = new Error("stamp down");

    const settings = await getPlatformRuntimeSettingsMeta({
      stripeFreshness: true,
    });

    expect(settings.billing.stripeMode).toBe("sandbox");
    expect(settings.updatedAt).toBe("2026-10-01T00:00:00.000Z");
    expect(dbState.calls).toBe(1);
    const logged = consoleError.mock.calls.flat().join(" ");
    expect(logged).toContain("stamp read failed");
    expect(logged).not.toContain("stamp down");
  });

  it("reloads stripe mode inside the ttl when updated_at changed", async () => {
    seedMode("sandbox", "2026-10-01T00:00:00.000Z", 60_000);
    dbState.rows = [settingsRow("live", "2026-10-02T00:00:00.000Z")];

    const settings = await getPlatformRuntimeSettingsMeta({
      stripeFreshness: true,
    });

    expect(settings.billing.stripeMode).toBe("live");
    expect(settings.updatedAt).toBe("2026-10-02T00:00:00.000Z");
    expect(dbState.calls).toBe(2);
  });

  it("does not run a second full select for maxAgeMs callers when updated_at is unchanged", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
      seedMode("sandbox", "2026-10-01T00:00:00.000Z", 60_000);
      dbState.rows = [settingsRow("live", "2026-10-01T00:00:00.000Z")];

      vi.advanceTimersByTime(2_500);
      const meta = await getPlatformRuntimeSettingsMeta({ maxAgeMs: 2_000 });

      expect(meta.billing.stripeMode).toBe("sandbox");
      // Only the lightweight updated_at stamp probe should have run.
      expect(dbState.calls).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the snapshot when a stripe mode write commits", async () => {
    seedMode("live", "2026-10-01T00:00:00.000Z", 60_000);
    dbState.locked = [{ billing: { stripeMode: "live", saasTrialDays: 14 } }];
    dbState.rows = [settingsRow("sandbox", "2026-10-02T00:00:00.000Z")];

    const result = await setStripeAccountMode("sandbox", "actor-1");

    expect(result).toEqual({ from: "live", to: "sandbox" });
    expect(peekPlatformRuntimeSettings()).toBeNull();
    const loaded = await getPlatformRuntimeSettings();
    expect(loaded.billing.stripeMode).toBe("sandbox");
  });
});
