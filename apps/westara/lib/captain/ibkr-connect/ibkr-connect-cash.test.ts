import { beforeEach, describe, expect, it, vi } from "vitest";

import { FxRateMissingError } from "@/lib/captain/fx/fx-shared";
import type { IbkrFlexCashReport } from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";

const cashReport: IbkrFlexCashReport[] = [
  { accountId: "U123", currency: "USD", settledCash: 250 },
];

const getHistoricalFxRate = vi.fn();
const upsertOpeningBalanceTransaction = vi.fn();
const syncAccountConnectionStatusFromLiveSources = vi.fn();
const warn = vi.fn();

vi.mock("@/lib/captain/fx/fx-service", () => ({
  getHistoricalFxRate: (...args: unknown[]) => getHistoricalFxRate(...args),
}));

vi.mock("@/lib/captain/fleet/holdings-projection", () => ({
  upsertOpeningBalanceTransaction: (...args: unknown[]) =>
    upsertOpeningBalanceTransaction(...args),
}));

vi.mock("@/lib/captain/accounts", () => ({
  createAccountSettings: vi.fn(),
}));

vi.mock("@/lib/captain/accounts/account-link-extras", () => ({
  syncAccountConnectionStatusFromLiveSources: (...args: unknown[]) =>
    syncAccountConnectionStatusFromLiveSources(...args),
}));

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({})),
  withHouseholdLedgerDb: vi.fn(async () => ({
    maps: [{ currency: "USD", accountId: "acc-usd" }],
    cash: [],
    taken: [],
    baseCurrency: "EUR",
    ownerLabel: null,
  })),
  withHouseholdLedgerWrite: vi.fn(
    async (_scope: unknown, fn: (db: unknown) => Promise<unknown>) =>
      fn({ insert: () => ({ values: async () => undefined }) }),
  ),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: (...args: unknown[]) => warn(...args), info: vi.fn() },
}));

describe("syncIbkrCashAccounts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips the cash snapshot when no FX rate exists instead of throwing", async () => {
    getHistoricalFxRate.mockRejectedValue(
      new FxRateMissingError("USD", "EUR", "2026-09-28"),
    );
    const { syncIbkrCashAccounts } = await import("./ibkr-connect-cash");
    const result = await syncIbkrCashAccounts({
      userId: "user-1",
      connectionId: "conn-1",
      depotAccountId: "depot-1",
      ibkrAccountId: "U123",
      cashReport,
    });
    expect(result).toEqual({ updated: 1, created: 0 });
    expect(upsertOpeningBalanceTransaction).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "ibkr_connect.cash_fx_missing",
      expect.objectContaining({ accountId: "acc-usd", currency: "USD" }),
    );
  });

  it("rethrows unrelated FX failures", async () => {
    getHistoricalFxRate.mockRejectedValue(new Error("db down"));
    const { syncIbkrCashAccounts } = await import("./ibkr-connect-cash");
    await expect(
      syncIbkrCashAccounts({
        userId: "user-1",
        connectionId: "conn-1",
        depotAccountId: "depot-1",
        ibkrAccountId: "U123",
        cashReport,
      }),
    ).rejects.toThrow("db down");
  });
});
