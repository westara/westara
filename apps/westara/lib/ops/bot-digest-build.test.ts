import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  btcpayConfigured: vi.fn(),
  subscriptionsEnabled: vi.fn(),
  gtmTruth: vi.fn(),
  gtmWorkspace: vi.fn(),
  contracts: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: () => Promise.resolve([]),
  withOwnerDb: () => Promise.resolve([]),
}));
vi.mock("@/lib/analytics/funnel-query", () => ({
  loadProductFunnelWeeks: () => Promise.resolve(null),
}));
vi.mock("@/lib/analytics/umami-funnel-query", () => ({
  loadUmamiAttribution: () => Promise.resolve(null),
}));
vi.mock("@/lib/billing/config", () => ({
  getSaasTrialDays: () => 34,
  isBtcpayConfigured: mocks.btcpayConfigured,
  isSubscriptionBillingEnabled: mocks.subscriptionsEnabled,
}));
vi.mock("@/lib/billing/gtm-service", () => ({
  getGtmWorkspaceSnapshot: mocks.gtmWorkspace,
  loadGtmPublicTruth: mocks.gtmTruth,
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  stripeIdMode: () => "sandbox",
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: () => Promise.resolve(),
}));
vi.mock("@/lib/captain/account-aggregation/finapi-env-shared", () => ({
  finapiAccessHostIsSandbox: () => false,
}));
vi.mock("@/lib/captain/live-connect/live-connect-ready", () => ({
  liveConnectSecretsPresent: () => true,
}));
vi.mock("@/lib/ops/activation-stats", () => ({
  getMarketingActivationStats: () => Promise.resolve(null),
}));
vi.mock("@/lib/ops/contract-requests-ops", () => ({
  loadOpsContractDigestCounts: mocks.contracts,
}));
vi.mock("@/lib/ops/ops-cockpit", () => ({
  buildOpsCockpitReport: () => Promise.resolve(null),
}));
vi.mock("@/lib/ops/ops-support", () => ({
  loadOpsSupportDigestCounts: () => Promise.resolve(null),
}));
vi.mock("@/lib/ops/platform-health", () => ({
  buildOpsPlatformHealthReport: () => Promise.resolve(null),
}));
vi.mock("@/lib/ops/platform-policy", () => ({
  // The soft flag defaults to on, also without BTCPay credentials.
  policyBtcpayEnabled: () => true,
  policyLiveConnectNewConnects: () => true,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: mocks.settings,
}));

import { buildBotDigest } from "@/lib/ops/bot-digest";

const NOW = new Date("2026-12-25T18:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.settings.mockResolvedValue({});
  mocks.btcpayConfigured.mockReturnValue(true);
  mocks.subscriptionsEnabled.mockReturnValue(true);
  mocks.gtmTruth.mockResolvedValue({
    liveOffers: [],
    activeCampaignSlugs: ["family_q3"],
  });
  mocks.gtmWorkspace.mockResolvedValue({ offers: [], campaigns: [] });
  mocks.contracts.mockResolvedValue({
    pendingReview: 0,
    slaOverdue: 0,
    refundDue: 6,
  });
});

describe("buildBotDigest marketing truth", () => {
  it("reports what is live, with catalog prices when no offer is live", async () => {
    const { marketing } = await buildBotDigest(NOW);
    expect(marketing.truth).toMatchObject({
      subscriptionsEnabled: true,
      trialDays: 34,
      liveBankSyncPublic: true,
      btcPayPublic: true,
      activeCampaignSlugs: ["family_q3"],
    });
    expect(marketing.truth?.soloDisplayEn).toMatch(/\d/);
    expect(marketing.truth?.familyDisplayDe).toMatch(/\d/);
  });

  it("does not call Bitcoin payment live when BTCPay is not configured", async () => {
    mocks.btcpayConfigured.mockReturnValue(false);
    const { marketing } = await buildBotDigest(NOW);
    expect(marketing.truth?.btcPayPublic).toBe(false);
  });

  it("does not call Bitcoin payment live when paid plans are off", async () => {
    mocks.subscriptionsEnabled.mockReturnValue(false);
    const { marketing } = await buildBotDigest(NOW);
    expect(marketing.truth?.btcPayPublic).toBe(false);
  });

  it("never uses the Ops workspace loader, which seeds offers", async () => {
    await buildBotDigest(NOW);
    expect(mocks.gtmWorkspace).not.toHaveBeenCalled();
  });

  it("loads the platform settings before it reads the flags", async () => {
    await buildBotDigest(NOW);
    expect(mocks.settings).toHaveBeenCalled();
    expect(mocks.settings.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.subscriptionsEnabled.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("says unknown, not a default, when the settings cannot be read", async () => {
    mocks.settings.mockRejectedValue(new Error("db down"));
    const { marketing } = await buildBotDigest(NOW);
    expect(marketing.truth).toBeNull();
  });

  it("gives no price and no campaign list when the offers cannot be read", async () => {
    mocks.gtmTruth.mockRejectedValue(new Error("db down"));
    mocks.gtmWorkspace.mockRejectedValue(new Error("db down"));
    const { marketing } = await buildBotDigest(NOW);
    expect(marketing.truth).toMatchObject({
      subscriptionsEnabled: true,
      soloDisplayEn: null,
      soloDisplayDe: null,
      familyDisplayEn: null,
      familyDisplayDe: null,
      activeCampaignSlugs: null,
    });
  });
});

describe("buildBotDigest contract deadlines", () => {
  it("passes the counts on", async () => {
    const { support } = await buildBotDigest(NOW);
    expect(support.contractsSlaOverdue).toBe(0);
    expect(support.contractsRefundDue).toBe(6);
  });

  it("says unknown, not zero, when the contracts cannot be read", async () => {
    mocks.contracts.mockRejectedValue(new Error("db down"));
    const { support } = await buildBotDigest(NOW);
    expect(support.contractsPendingReview).toBeNull();
    expect(support.contractsSlaOverdue).toBeNull();
    expect(support.contractsRefundDue).toBeNull();
  });
});
