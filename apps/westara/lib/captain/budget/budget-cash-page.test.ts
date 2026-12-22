import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getCashToggleSettings: vi.fn(),
  loadCashOverview: vi.fn(),
  loadCashArrivalTape: vi.fn(),
  getBudgetRules: vi.fn(),
  getBudgetTransactions: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-cash-auto-book", () => ({
  getCashToggleSettings: mocks.getCashToggleSettings,
}));
vi.mock("@/lib/captain/budget/budget-cash-wallet", () => ({
  loadCashOverview: mocks.loadCashOverview,
}));
vi.mock("@/lib/captain/budget/budget-cash-tape", () => ({
  loadCashArrivalTape: mocks.loadCashArrivalTape,
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  getBudgetRules: mocks.getBudgetRules,
}));
vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  getBudgetTransactions: mocks.getBudgetTransactions,
}));

import { loadCashPageData } from "@/lib/captain/budget/budget-cash-page";

const ACTOR = "11111111-1111-4111-8111-111111111111";
const PARTNER = "22222222-2222-4222-8222-222222222222";

function overview(open: object[] = []) {
  return {
    wallets: [
      {
        id: "tin-me",
        userId: ACTOR,
        ownerLabel: null,
        balance: 20,
        isPortemonnaie: true,
      },
      { id: "book-me", userId: ACTOR, ownerLabel: null, balance: 5 },
      {
        id: "tin-partner",
        userId: PARTNER,
        ownerLabel: "Pat",
        balance: 9,
        isPortemonnaie: true,
      },
    ],
    open,
    suggestions: [],
  };
}

describe("loadCashPageData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCashToggleSettings.mockResolvedValue({ autoCategory: false });
    mocks.loadCashOverview.mockResolvedValue(overview());
    mocks.loadCashArrivalTape.mockResolvedValue([{ id: "tape-1" }]);
    mocks.getBudgetRules.mockResolvedValue([
      { id: "rule-atm", payeeContains: "atm", category: "Account transfer" },
    ]);
    mocks.getBudgetTransactions.mockImplementation(
      async (_actor: string, filters: { accountId: string }) => [
        { id: `tx-${filters.accountId}` },
      ],
    );
  });

  it("reads the first screen for the signed-in captain's own tin", async () => {
    const data = await loadCashPageData({
      actorUserId: ACTOR,
      person: null,
      memberUserId: null,
    });

    expect(data).not.toBeNull();
    expect(data?.toggles).toEqual({ autoCategory: false });
    // Only the actor's Portemonnaie, not the partner's tin or a plain book.
    expect(mocks.getBudgetTransactions).toHaveBeenCalledTimes(1);
    expect(mocks.getBudgetTransactions.mock.calls[0]?.[1]).toEqual({
      accountId: "tin-me",
      unbounded: true,
    });
    expect(data?.rows).toEqual([{ id: "tx-tin-me" }]);
    expect(data?.tape).toEqual([{ id: "tape-1" }]);
    // Rules come from the face's owner.
    expect(mocks.getBudgetRules.mock.calls[0]?.[1]).toEqual({
      kind: "person",
      userId: ACTOR,
    });
  });

  it("reads a picked member's tin", async () => {
    const data = await loadCashPageData({
      actorUserId: ACTOR,
      person: PARTNER,
      memberUserId: PARTNER,
    });

    expect(data?.rows).toEqual([{ id: "tx-tin-partner" }]);
    expect(mocks.getBudgetRules.mock.calls[0]?.[1]).toEqual({
      kind: "person",
      userId: PARTNER,
    });
  });

  it("hands the load back when open withdrawals must be booked first", async () => {
    mocks.getCashToggleSettings.mockResolvedValue({ autoCategory: true });
    mocks.loadCashOverview.mockResolvedValue(
      overview([
        { budgetTransactionId: "w-1", partlySplit: false, autoRest: false },
      ]),
    );

    await expect(
      loadCashPageData({
        actorUserId: ACTOR,
        person: null,
        memberUserId: null,
      }),
    ).resolves.toBeNull();
    expect(mocks.getBudgetTransactions).not.toHaveBeenCalled();
  });

  it("keeps the server read when the open withdrawals are already split", async () => {
    mocks.getCashToggleSettings.mockResolvedValue({ autoCategory: true });
    mocks.loadCashOverview.mockResolvedValue(
      overview([
        { budgetTransactionId: "w-1", partlySplit: true, autoRest: false },
      ]),
    );

    const data = await loadCashPageData({
      actorUserId: ACTOR,
      person: null,
      memberUserId: null,
    });
    expect(data?.toggles).toEqual({ autoCategory: true });
  });

  it("hands the load back when the overview or bookings fail", async () => {
    mocks.loadCashOverview.mockRejectedValueOnce(new Error("db down"));
    await expect(
      loadCashPageData({
        actorUserId: ACTOR,
        person: null,
        memberUserId: null,
      }),
    ).resolves.toBeNull();

    mocks.getBudgetTransactions.mockRejectedValueOnce(new Error("db down"));
    await expect(
      loadCashPageData({
        actorUserId: ACTOR,
        person: null,
        memberUserId: null,
      }),
    ).resolves.toBeNull();
  });

  it("still shows the page when settings, tape or rules fail", async () => {
    mocks.getCashToggleSettings.mockRejectedValue(new Error("settings"));
    mocks.loadCashArrivalTape.mockRejectedValue(new Error("tape"));
    mocks.getBudgetRules.mockRejectedValue(new Error("rules"));

    const data = await loadCashPageData({
      actorUserId: ACTOR,
      person: null,
      memberUserId: null,
    });
    expect(data?.toggles).toEqual({ autoCategory: false });
    expect(data?.tape).toEqual([]);
    expect(data?.atmRules).toEqual([]);
    expect(data?.rows).toEqual([{ id: "tx-tin-me" }]);
  });
});
