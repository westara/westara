import { afterEach, describe, expect, it, vi } from "vitest";

const settingsDb = vi.hoisted(() => ({
  stamp: "2026-10-31T00:00:00.000Z",
  mode: "sandbox" as "live" | "sandbox",
}));

vi.mock("@/lib/db", () => ({
  withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                flags: {},
                billing: { stripeMode: settingsDb.mode },
                btcWatch: {},
                connectors: {},
                updatedAt: new Date(settingsDb.stamp),
                updatedBy: null,
              },
            ],
          }),
        }),
      }),
    }),
}));

import { stripeIdMode } from "@/lib/billing/stripe-client";
import {
  getStripeMode,
  readStripeAccountMode,
  resetStripeModeResolutionLogsForTests,
  resolveStripeAccountMode,
  StripeModeNotConfiguredError,
  StripeModeNotLoadedError,
  withConsistentStripeAccountMode,
} from "@/lib/billing/stripe-mode";
import {
  clearPlatformRuntimeSettingsCacheForTests,
  seedPlatformRuntimeSettingsCacheForTests,
} from "@/lib/ops/platform-runtime-settings";
import { emptyPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings-shared";

const MODE_ENV = "STRIPE_ACCOUNT_MODE";
const SECRET_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_TEST_SECRET_KEY"] as const;

function seedMode(
  mode: "live" | "sandbox" | null,
  updatedAt = settingsDb.stamp,
): void {
  const settings = emptyPlatformRuntimeSettings();
  settings.billing.stripeMode = mode;
  seedPlatformRuntimeSettingsCacheForTests(settings, 60_000, updatedAt);
}

describe("readStripeAccountMode", () => {
  const previous = process.env[MODE_ENV];

  afterEach(() => {
    clearPlatformRuntimeSettingsCacheForTests();
    resetStripeModeResolutionLogsForTests();
    if (previous === undefined) delete process.env[MODE_ENV];
    else process.env[MODE_ENV] = previous;
    vi.restoreAllMocks();
  });

  it("throws when the platform settings cache was never loaded", () => {
    clearPlatformRuntimeSettingsCacheForTests();
    expect(() => readStripeAccountMode()).toThrow(StripeModeNotLoadedError);
  });

  it("returns the loaded mode, including sandbox", async () => {
    delete process.env[MODE_ENV];
    seedMode("sandbox");
    expect(readStripeAccountMode()).toBe("sandbox");
    await expect(resolveStripeAccountMode()).resolves.toBe("sandbox");
  });

  it("throws when the row has no mode and env is unset", () => {
    delete process.env[MODE_ENV];
    seedMode(null);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => readStripeAccountMode()).toThrow(StripeModeNotConfiguredError);
    expect(() => readStripeAccountMode()).toThrow(StripeModeNotConfiguredError);
    const logged = errorSpy.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).toContain("STRIPE_MODE_NOT_CONFIGURED");
    expect(
      errorSpy.mock.calls.filter((call) =>
        call.join(" ").includes("billing.stripe_mode.not_configured"),
      ),
    ).toHaveLength(1);
  });

  it("uses env live when the row has no mode", () => {
    process.env[MODE_ENV] = "live";
    seedMode(null);
    expect(readStripeAccountMode()).toBe("live");
  });

  it("uses env sandbox when the row has no mode", () => {
    process.env[MODE_ENV] = "sandbox";
    seedMode(null);
    expect(readStripeAccountMode()).toBe("sandbox");
  });

  it("throws when the row has no mode and env is not live or sandbox", () => {
    process.env[MODE_ENV] = "not-a-mode";
    seedMode(null);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => readStripeAccountMode()).toThrow(StripeModeNotConfiguredError);
    const logged = errorSpy.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).toContain("billing.stripe_mode.env_ignored");
    expect(logged).not.toContain("not-a-mode");
  });

  it("keeps a stored sandbox ahead of env live", () => {
    process.env[MODE_ENV] = "live";
    seedMode("sandbox");
    expect(readStripeAccountMode()).toBe("sandbox");
  });

  it("keeps a stored live ahead of env sandbox", () => {
    process.env[MODE_ENV] = "sandbox";
    seedMode("live");
    expect(readStripeAccountMode()).toBe("live");
  });

  it("uses one stripe mode for the whole checkout when the cache flips", async () => {
    const saved: Record<string, string | undefined> = {};
    for (const key of SECRET_KEYS) saved[key] = process.env[key];
    process.env.STRIPE_SECRET_KEY = "sk_live_pin";
    process.env.STRIPE_TEST_SECRET_KEY = "sk_test_pin";
    delete process.env[MODE_ENV];
    seedMode("sandbox");

    try {
      const seen = await withConsistentStripeAccountMode(async (mode) => {
        expect(mode).toBe("sandbox");
        seedMode("live", "2026-10-31T00:00:01.000Z");
        return {
          pinned: mode,
          read: readStripeAccountMode(),
          resolved: await resolveStripeAccountMode(),
          idMode: stripeIdMode(),
          config: getStripeMode().mode,
          secret: getStripeMode().secretKey,
        };
      });

      expect(seen).toEqual({
        pinned: "sandbox",
        read: "sandbox",
        resolved: "sandbox",
        idMode: "sandbox",
        config: "sandbox",
        secret: "sk_test_pin",
      });
      expect(readStripeAccountMode()).toBe("live");
      expect(getStripeMode().secretKey).toBe("sk_live_pin");
    } finally {
      for (const key of SECRET_KEYS) {
        const value = saved[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
