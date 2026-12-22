import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";
import { cfoPackTodayIso } from "@/lib/captain/ai/cfo-pack-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";

const GIRO = "11111111-1111-4111-8111-111111111111";
const SAVE = "22222222-2222-4222-8222-222222222222";
const PAIR = `${GIRO}:${SAVE}`;

const updateMock = vi.hoisted(() => vi.fn());

type QueuedBooking = {
  id: string;
  flow: "income" | "expense";
  accountId: string;
  category: string;
  amount?: number;
  splitRole?: "identity" | "leg" | null;
};

let selectQueue: unknown[][] = [];

function fakeDb() {
  const chain: Record<string, unknown> = {};
  for (const method of ["from", "where", "limit", "orderBy"]) {
    chain[method] = () => chain;
  }
  chain.select = () => {
    const rows = selectQueue.shift() ?? [];
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
    chain.then = (resolve: (value: unknown) => unknown) => resolve(rows);
    return chain;
  };
  return chain;
}

function queueBooks(rows: QueuedBooking[]) {
  const today = cfoPackTodayIso(new Date(), "UTC");
  selectQueue = [
    [{ dismissals: [] }],
    [
      {
        id: GIRO,
        name: "Kontokorrent",
        accountType: "bank_cash",
        isActive: true,
        savingsAccount: false,
      },
      {
        id: SAVE,
        name: "Tagesgeld",
        accountType: "bank_cash",
        isActive: true,
        savingsAccount: true,
      },
    ],
    rows.map((row) => ({
      id: row.id,
      date: today,
      amount: row.amount ?? 500,
      flow: row.flow,
      accountId: row.accountId,
      category: row.category,
      cleared: false,
      transferPairId: null,
      splitRole: row.splitRole ?? null,
    })),
  ];
}

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({
    actorUserId: "user-1",
    writeUserId: "user-1",
    filterUserIds: ["user-1"],
    role: "owner",
    filter: { kind: "me" },
  })),
  assertLedgerWriteUserId: (scope: { writeUserId: string }) =>
    scope.writeUserId,
  ledgerUserIdPredicate: () => ({ kind: "eq" }),
  withHouseholdLedgerDb: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => fn(fakeDb()),
  withHouseholdLedgerWrite: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => fn(fakeDb()),
}));

vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: vi.fn(async () => ({ timezone: "UTC" })),
}));

vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  updateBudgetTransaction: (...args: unknown[]) => updateMock(...args),
}));

import {
  acceptOwnAccountTransferPair,
  acceptSavingsTransferSuggestion,
  listOwnTransferInbox,
} from "@/lib/captain/budget/own-account-transfer-proposal";

const ME = { kind: "me" } as const;

describe("own-account transfer confirms", () => {
  beforeEach(() => {
    selectQueue = [];
    updateMock.mockReset();
  });

  it("drops split identity and leg rows before pairing", async () => {
    queueBooks([
      {
        id: "open-out",
        flow: "expense",
        accountId: GIRO,
        category: "Groceries",
      },
      {
        id: "split-out",
        flow: "expense",
        accountId: GIRO,
        category: "Groceries",
        splitRole: "identity",
      },
      {
        id: "split-in",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
        splitRole: "leg",
      },
      {
        id: "open-in",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
      },
    ]);
    const inbox = await listOwnTransferInbox("user-1", ME);
    expect(inbox.groups).toHaveLength(1);
    expect(inbox.groups[0]?.pairKey).toBe(PAIR);
  });

  it("drops split legs from savings pairs", async () => {
    queueBooks([
      {
        id: "save-out",
        flow: "expense",
        accountId: GIRO,
        category: "Savings",
        amount: 80,
      },
      {
        id: "save-split",
        flow: "expense",
        accountId: GIRO,
        category: "Savings",
        amount: 80,
        splitRole: "leg",
      },
      {
        id: "save-in",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
        amount: 80,
      },
    ]);
    const inbox = await listOwnTransferInbox("user-1", ME);
    expect(inbox.savingsSuggestions).toHaveLength(1);
    expect(inbox.savingsSuggestions[0]?.leadExpenseId).toBe("save-out");
    expect(inbox.savingsSuggestions[0]?.leadIncomeId).toBe("save-in");
  });

  it("reverts the pair when a confirm hits SPLIT_FROZEN", async () => {
    queueBooks([
      {
        id: "aaa",
        flow: "expense",
        accountId: GIRO,
        category: "Groceries",
      },
      {
        id: "bbb",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
      },
    ]);
    const calls: { id: string; category: string }[] = [];
    updateMock.mockImplementation(
      async (_actor: string, id: string, patch: { category: string }) => {
        calls.push({ id, category: patch.category });
        if (
          patch.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY &&
          calls.filter(
            (row) => row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          ).length === 2
        ) {
          throw new DomainError("SPLIT_FROZEN", { httpStatus: 409 });
        }
        return { id };
      },
    );
    await expect(
      acceptOwnAccountTransferPair("user-1", ME, PAIR),
    ).rejects.toMatchObject({ code: "SPLIT_FROZEN", httpStatus: 409 });
    expect(calls.map((row) => `${row.id}:${row.category}`)).toEqual([
      `aaa:${BUDGET_ACCOUNT_TRANSFER_CATEGORY}`,
      `bbb:${BUDGET_ACCOUNT_TRANSFER_CATEGORY}`,
      "aaa:Groceries",
    ]);
  });

  it("reverts a savings confirm when a leg is SPLIT_FROZEN", async () => {
    queueBooks([
      {
        id: "aaa",
        flow: "expense",
        accountId: GIRO,
        category: "Savings",
        amount: 80,
      },
      {
        id: "bbb",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
        amount: 80,
      },
    ]);
    const calls: { id: string; category: string }[] = [];
    updateMock.mockImplementation(
      async (_actor: string, id: string, patch: { category: string }) => {
        calls.push({ id, category: patch.category });
        if (
          patch.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY &&
          calls.filter(
            (row) => row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          ).length === 2
        ) {
          throw new DomainError("SPLIT_FROZEN", { httpStatus: 409 });
        }
        return { id };
      },
    );
    await expect(
      acceptSavingsTransferSuggestion("user-1", ME, PAIR, "one"),
    ).rejects.toMatchObject({ code: "SPLIT_FROZEN", httpStatus: 409 });
    expect(calls.map((row) => `${row.id}:${row.category}`)).toEqual([
      `aaa:${BUDGET_ACCOUNT_TRANSFER_CATEGORY}`,
      `bbb:${BUDGET_ACCOUNT_TRANSFER_CATEGORY}`,
      "aaa:Savings",
    ]);
  });
});
