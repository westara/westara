import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ensure: vi.fn(),
  typed: vi.fn(),
  update: vi.fn(),
  existing: {
    id: "conn",
    userId: "me",
    accountId: null,
    provider: "finapi",
    institutionId: "999",
    institutionName: "Musterbank",
    requisitionId: "req",
    vendorConnectionId: null,
    providerAccountId: null,
    status: "pending",
    lastError: null,
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ withServiceDb: vi.fn(async () => []) }));
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({})),
  withHouseholdLedgerDb: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/account-aggregation/account-aggregation", () => ({
  requireAccountAggregationAdapter: () => ({
    provider: "finapi",
    handleCallback: async () => ({ status: "linked", externalId: "vendor" }),
    listAccounts: async () => [
      {
        externalId: "remote-1",
        currency: "EUR",
        displayName: "Kontokorrent",
        ibanMasked: "DE00••••0043",
        kind: "cash",
      },
    ],
  }),
}));
vi.mock(
  "@/lib/captain/account-aggregation/account-aggregation-consent",
  () => ({ recordAggregationConsentEvent: vi.fn(async () => {}) }),
);
vi.mock("@/lib/captain/bank-ais/bank-ais-connection-maintain", () => ({
  backfillCaptainAccountFromAisConnection: vi.fn(async () => {}),
  backfillMissingAisRemoteIdentity: vi.fn(async () => {}),
  healBankAisConnectionList: vi.fn(async () => {}),
  waitForAisVendorReady: vi.fn(async () => true),
}));
vi.mock("@/lib/captain/bank-ais/bank-ais-connection-store", () => ({
  assertBankOpenBanking: vi.fn(async () => {}),
  assertCanWriteLedgerRow: vi.fn(),
  listBankAisConnections: vi.fn(async () => []),
  loadScopedBankAisConnection: vi.fn(async () => m.existing),
  setCaptainAccountAisStatus: vi.fn(async () => {}),
  stampBankAisVendorCacheReady: vi.fn(async () => {}),
  updateConnection: m.update,
}));
vi.mock("@/lib/captain/bank-ais/bank-ais-institution-catalog", () => ({
  backfillMissingInstitutionLogos: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/bank-ais/bank-ais-remote-rows", () => ({
  aisRemoteMayBeTypedAccount: m.typed,
  ensureCaptainCashAccountForAis: m.ensure,
  fetchAisRemoteDetailsByExternalId: vi.fn(async () => new Map()),
  findExistingCashForAisIban: vi.fn(async () => null),
  insertLinkedConnection: vi.fn(),
  insertMissingAisRemotes: vi.fn(async () => []),
  revokeSiblingAisConnections: vi.fn(async () => {}),
}));

import { completeBankAisRequisition } from "@/lib/captain/bank-ais/bank-ais-complete";

describe("completeBankAisRequisition with one bank account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.ensure.mockResolvedValue("new-account");
    m.update.mockImplementation(async (_user, _id, patch) => ({
      ...m.existing,
      ...patch,
    }));
  });

  it("creates nothing while a typed account may be the same one", async () => {
    m.typed.mockResolvedValue(true);
    const rows = await completeBankAisRequisition("me", "conn");
    expect(m.typed).toHaveBeenCalledWith(
      "me",
      expect.objectContaining({ kind: "cash", currency: "EUR" }),
      expect.any(Set),
    );
    expect(m.ensure).not.toHaveBeenCalled();
    expect(rows).toEqual([
      expect.objectContaining({ status: "linked", accountId: null }),
    ]);
  });

  it("still creates the account when nothing was typed", async () => {
    m.typed.mockResolvedValue(false);
    const rows = await completeBankAisRequisition("me", "conn");
    expect(m.ensure).toHaveBeenCalledOnce();
    expect(rows[0]?.accountId).toBe("new-account");
  });
});
