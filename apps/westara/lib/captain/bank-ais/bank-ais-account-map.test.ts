import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  accounts: vi.fn(),
  details: vi.fn(),
  update: vi.fn(),
  rows: [] as Record<string, unknown>[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(async () => []),
  withServiceDbTransaction: vi.fn(async () => []),
  withUserDb: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/accounts", () => ({ getAccountsSettings: m.accounts }));
vi.mock("@/lib/captain/account-aggregation/account-aggregation", () => ({
  requireAccountAggregationAdapter: () => ({ fetchAccountDetails: m.details }),
}));
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({})),
  withHouseholdLedgerDb: vi.fn(async () => null),
  ledgerUserIdPredicate: vi.fn(),
}));
vi.mock("@/lib/captain/bank-ais/bank-ais-connection-maintain", () => ({
  backfillCaptainAccountFromAisConnection: vi.fn(async () => {}),
}));
vi.mock(
  "@/lib/captain/bank-ais/bank-ais-connection-store",
  async (original) => ({
    ...(await original<object>()),
    assertBankOpenBanking: vi.fn(async () => {}),
    assertCanWriteLedgerRow: vi.fn(),
    listBankAisConnections: vi.fn(async () => m.rows),
    loadScopedBankAisConnection: vi.fn(
      async (_scope: unknown, id: string) =>
        m.rows.find((row) => row.id === id) ?? null,
    ),
    setCaptainAccountAisStatus: vi.fn(async () => {}),
    updateConnection: m.update,
  }),
);

import { applyBankAisAccountMap } from "@/lib/captain/bank-ais/bank-ais-service";

const remote = (id: string, patch: object = {}) => ({
  id,
  userId: "me",
  accountId: null,
  provider: "finapi",
  institutionId: "999",
  institutionName: "Musterbank",
  requisitionId: "req",
  vendorConnectionId: "vendor",
  providerAccountId: `remote-${id}`,
  ibanMasked: null,
  remoteKind: "cash",
  remoteDisplayName: "Kontokorrent",
  remoteHolderName: null,
  status: "linked",
  lastError: null,
  ...patch,
});
const typed = {
  id: "typed",
  userId: "me",
  name: "Girokonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};
const LINK = {
  connectionId: "giro",
  action: "link",
  accountId: "typed",
} as const;

describe("saving which account a bank account belongs to", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.rows = [remote("giro"), remote("card", { remoteKind: "card" })];
    m.accounts.mockResolvedValue([typed]);
    m.details.mockResolvedValue({ currency: "EUR" });
    m.update.mockImplementation(async (_user, id, patch) => ({
      ...m.rows.find((row) => row.id === id),
      ...patch,
    }));
  });

  it("links a typed account in the same currency", async () => {
    const [row] = await applyBankAisAccountMap("me", "giro", [LINK]);
    expect(row?.accountId).toBe("typed");
  });

  it("refuses another currency before anything is saved", async () => {
    m.details.mockResolvedValue({ currency: "CHF" });
    await expect(
      applyBankAisAccountMap("me", "giro", [
        { connectionId: "card", action: "skip" },
        LINK,
      ]),
    ).rejects.toThrow("AIS_ACCOUNT_CURRENCY_MISMATCH");
    expect(m.update).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the bank does not answer",
      () => m.details.mockRejectedValue(new Error()),
    ],
    [
      "the bank names no currency",
      () => m.details.mockResolvedValue({ currency: null }),
    ],
    [
      "the currency may only be the adapter's default",
      () => m.accounts.mockResolvedValue([{ ...typed, nativeCurrency: "CHF" }]),
    ],
    [
      "the account was linked by number before",
      () => {
        m.accounts.mockResolvedValue([{ ...typed, ibanLast4: "0043" }]);
        m.details.mockResolvedValue({ currency: "CHF" });
      },
    ],
  ])("keeps the captain's choice when %s", async (_label, arrange) => {
    arrange();
    const [row] = await applyBankAisAccountMap("me", "giro", [LINK]);
    expect(row?.accountId).toBe("typed");
  });
});
