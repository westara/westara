import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAccountAggregationAdapters,
  getRegisteredAggregationAdapter,
  listNewConnectAggregationAdapters,
  listSyncAggregationAdapters,
  registerAccountAggregationAdapter,
  requireNewConnectAggregationAdapter,
} from "@/lib/captain/account-aggregation/account-aggregation";
import {
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
  type AccountAggregationAdapter,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

const newConnectsOn = new Set<string>(["finapi", "banksapi"]);
const syncOn = new Set<string>(["finapi", "banksapi"]);

vi.mock("@/lib/ops/platform-policy", () => ({
  policyLiveConnectNewConnects: (id: string) => newConnectsOn.has(id),
  policyLiveConnectSync: (id: string) => syncOn.has(id),
}));

vi.mock("@/lib/captain/account-aggregation/finapi-client", () => ({
  isFinapiSecretsPresent: () => false,
  createFinapiAdapter: () => {
    throw new Error("finapi adapter is not used in this test");
  },
}));

vi.mock("@/lib/captain/account-aggregation/banksapi-client", () => ({
  isBanksapiSecretsPresent: () => false,
  createBanksapiAdapter: () => {
    throw new Error("banksapi adapter is not used in this test");
  },
}));

function stubAdapter(
  provider: AccountAggregationAdapter["provider"],
): AccountAggregationAdapter {
  return {
    provider,
    listInstitutions: async () => [],
    createConnectionSession: async () => ({
      provider,
      sessionId: "s",
      authorizeUrl: "https://example.test",
    }),
    handleCallback: async () => ({
      connectionId: "c",
      status: "active",
      remoteAccountCount: 0,
    }),
    listAccounts: async () => [],
    fetchAccountDetails: async () => null,
    fetchBalances: async () => [],
    fetchTransactions: async () => [],
    refreshConsent: async () => ({
      status: "active",
      consentExpiresAt: null,
    }),
    revoke: async () => undefined,
    getStatus: async () => ({
      status: "active",
      consentExpiresAt: null,
      lastSyncedAt: null,
    }),
  };
}

describe("getRegisteredAggregationAdapter", () => {
  beforeEach(() => {
    clearAccountAggregationAdapters();
    newConnectsOn.clear();
    newConnectsOn.add("finapi");
    newConnectsOn.add("banksapi");
    syncOn.clear();
    syncOn.add("finapi");
    syncOn.add("banksapi");
  });

  afterEach(() => {
    clearAccountAggregationAdapters();
    newConnectsOn.clear();
    newConnectsOn.add("finapi");
    newConnectsOn.add("banksapi");
    syncOn.clear();
    syncOn.add("finapi");
    syncOn.add("banksapi");
  });

  it("looks up by connection.provider and does not fall back to another vendor", () => {
    registerAccountAggregationAdapter(stubAdapter("finapi"));
    expect(getRegisteredAggregationAdapter("finapi")?.provider).toBe("finapi");
    expect(getRegisteredAggregationAdapter("banksapi")).toBeNull();
  });

  it("starts new connects on BANKSapi when finAPI new-connects is paused", () => {
    registerAccountAggregationAdapter(stubAdapter("finapi"));
    registerAccountAggregationAdapter(stubAdapter("banksapi"));
    newConnectsOn.clear();
    newConnectsOn.add("banksapi");
    expect(
      listNewConnectAggregationAdapters().map((row) => row.provider),
    ).toEqual(["banksapi"]);
    expect(requireNewConnectAggregationAdapter().provider).toBe("banksapi");
    expect(() => requireNewConnectAggregationAdapter("finapi")).toThrow(
      ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
    );
  });

  it("Holen lists only vendors whose Ops sync knob is on", () => {
    registerAccountAggregationAdapter(stubAdapter("finapi"));
    registerAccountAggregationAdapter(stubAdapter("banksapi"));
    syncOn.clear();
    syncOn.add("banksapi");
    expect(listSyncAggregationAdapters().map((row) => row.provider)).toEqual([
      "banksapi",
    ]);
  });
});
