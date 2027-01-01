import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Route through the real snapshot, Stripe mode, and billing config. Only the
// session, the household lookup, and the two database reads are faked.
const settings = vi.hoisted(() => ({
  stripeMode: null as "live" | "sandbox" | null,
  readFails: false,
}));
const householdMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => "user_1",
}));

vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: (...args: unknown[]) => householdMock(...args),
}));

vi.mock("@/lib/db", () => {
  const dbReturning = (rows: unknown[]) => ({
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => rows }) }),
    }),
  });
  return {
    withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) => {
      if (settings.readFails) throw new Error("connection refused");
      return fn(
        dbReturning([
          {
            flags: {},
            billing: settings.stripeMode
              ? { stripeMode: settings.stripeMode }
              : {},
            btcWatch: {},
            connectors: {},
            updatedAt: null,
            updatedBy: null,
          },
        ]),
      );
    },
    withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
      fn(dbReturning([{ supporterTier: "none", supporterSince: null }])),
    withUserDb: vi.fn(),
  };
});

import { resetStripeModeResolutionLogsForTests } from "@/lib/billing/stripe-mode";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import {
  clearPlatformRuntimeSettingsCacheForTests,
  PlatformRuntimeSettingsReadError,
} from "@/lib/ops/platform-runtime-settings";
import { GET } from "./route";

const UNSET_ENV = [
  "SOVEREIGN_MODE",
  "STRIPE_ACCOUNT_MODE",
  "STRIPE_SECRET_KEY",
  "STRIPE_TEST_SECRET_KEY",
  "DONATION_STRIPE_ENABLED",
  "LIGHTNING_DONATION_URI",
  "LIGHTNING_DONATION_ADDRESS",
  "BTC_DONATION_ADDRESS",
  "BITCOIN_DONATION_ADDRESS",
  "LIQUID_DONATION_ADDRESS",
] as const;

async function loadSnapshot() {
  const res = await GET();
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    ok: boolean;
    snapshot: Record<string, unknown>;
  };
  expect(body.ok).toBe(true);
  return body.snapshot;
}

describe("GET /api/billing/support on a self-hosted server", () => {
  beforeEach(() => {
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    for (const name of UNSET_ENV) vi.stubEnv(name, "");
    resetDeploymentModeCacheForTests();
    clearPlatformRuntimeSettingsCacheForTests();
    resetStripeModeResolutionLogsForTests();
    settings.stripeMode = null;
    settings.readFails = false;
    householdMock.mockReset();
    householdMock.mockResolvedValue({
      id: "hh_1",
      name: "Home",
      ownerId: "user_1",
      role: "owner",
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetDeploymentModeCacheForTests();
    clearPlatformRuntimeSettingsCacheForTests();
  });

  it("answers with no donation methods when nothing is configured", async () => {
    expect(await loadSnapshot()).toEqual({
      stripeDonationsEnabled: false,
      stripeConfigured: false,
      cryptoDonations: [],
      hasCryptoDonations: false,
      donationsAvailable: false,
      supporterTier: "none",
      supporterSince: null,
      isOwner: true,
      householdName: "Home",
    });
  });

  it("still offers crypto when Stripe is not configured", async () => {
    vi.stubEnv("LIGHTNING_DONATION_URI", "tips@example.test");
    const snapshot = await loadSnapshot();
    expect(snapshot).toMatchObject({
      stripeDonationsEnabled: false,
      stripeConfigured: false,
      hasCryptoDonations: true,
      donationsAvailable: true,
    });
    expect(snapshot.cryptoDonations).toHaveLength(1);
  });

  it("reports card support as not configured when it is on without a mode", async () => {
    vi.stubEnv("DONATION_STRIPE_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "placeholder");
    expect(await loadSnapshot()).toMatchObject({
      stripeDonationsEnabled: true,
      stripeConfigured: false,
    });
  });

  it("keeps card support when a mode and its key are set", async () => {
    settings.stripeMode = "sandbox";
    vi.stubEnv("DONATION_STRIPE_ENABLED", "true");
    vi.stubEnv("STRIPE_TEST_SECRET_KEY", "placeholder");
    expect(await loadSnapshot()).toMatchObject({
      stripeDonationsEnabled: true,
      stripeConfigured: true,
      donationsAvailable: true,
    });
  });

  it("still fails when the platform settings cannot be read", async () => {
    settings.readFails = true;
    await expect(GET()).rejects.toBeInstanceOf(
      PlatformRuntimeSettingsReadError,
    );
  });

  it("still fails when the household lookup breaks", async () => {
    householdMock.mockRejectedValue(new Error("household read failed"));
    await expect(GET()).rejects.toThrow("household read failed");
  });
});
