import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const EXISTING_RULE = {
  id: "existing-1",
  userId: "user-1",
  payeeContains: "rewe",
  amountMin: null,
  amountMax: null,
  displayPayee: null,
  destinationAccountId: null,
  linkedContractId: null,
  category: "Groceries",
  flow: "expense",
  priority: 100,
  lastAppliedAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

let existingRules: (typeof EXISTING_RULE)[] = [{ ...EXISTING_RULE }];
let selectQueue: (typeof EXISTING_RULE)[][] | null = null;
let selectCalls = 0;
let inserted: unknown[] = [];
let updated: unknown[] = [];
let insertShouldThrowWrappedUnique = false;
let updateShouldThrowWrappedUnique = false;
let abortedQueries = 0;
let ledgerReads = 0;

function uniqueViolation(kind: "insert" | "update"): Error {
  const verb = kind === "insert" ? "insert into" : "update";
  return Object.assign(new Error(`Failed query: ${verb} "budget_rules" ...`), {
    cause: { code: "23505" },
  });
}

function fakeDb() {
  let aborted = false;
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "where", "limit", "orderBy", "set"]) {
    chain[m] = () => chain;
  }
  chain.select = () => {
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
    chain.then = (resolve: (v: unknown) => unknown) => {
      if (aborted) {
        abortedQueries += 1;
        throw Object.assign(new Error("current transaction is aborted"), {
          code: "25P02",
        });
      }
      const rows =
        selectQueue == null
          ? existingRules
          : (selectQueue[selectCalls] ??
            selectQueue[selectQueue.length - 1] ??
            []);
      selectCalls += 1;
      return resolve(rows.map((row) => ({ ...row })));
    };
    return chain;
  };
  chain.insert = () => ({
    values: (row: unknown) => {
      inserted.push(row);
      return {
        returning: async () => {
          if (insertShouldThrowWrappedUnique) {
            aborted = true;
            throw uniqueViolation("insert");
          }
          return [
            {
              id: "new-1",
              userId: "user-1",
              payeeContains: "rewe",
              amountMin: null,
              amountMax: null,
              displayPayee: null,
              destinationAccountId: null,
              linkedContractId: null,
              category: "Groceries",
              flow: "expense",
              priority: 100,
              lastAppliedAt: null,
              createdAt: new Date("2026-02-01T00:00:00.000Z"),
            },
          ];
        },
      };
    },
  });
  chain.update = () => ({
    set: (patch: unknown) => {
      updated.push(patch);
      return {
        where: () => ({
          returning: async () => {
            if (updateShouldThrowWrappedUnique) {
              aborted = true;
              throw uniqueViolation("update");
            }
            return [
              {
                ...existingRules[0],
                ...(patch as object),
              },
            ];
          },
        }),
      };
    },
  });
  return chain;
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
  withHouseholdLedgerWrite: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => fn(fakeDb()),
  withHouseholdLedgerDb: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => {
    ledgerReads += 1;
    return fn(fakeDb());
  },
}));

vi.mock("@/lib/captain/budget/budget-custom-categories", () => ({
  getBudgetCustomCategories: vi.fn(async () => []),
  loadBudgetCustomCategoriesFromDb: vi.fn(async () => []),
}));

vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: vi.fn(async () => {}),
}));

vi.mock("@/lib/captain/budget/budget-rule-linked-contract", () => ({
  assertLoanInstallmentContract: vi.fn(async () => {}),
}));

vi.mock("@/lib/captain/contracts/loan-obligation-links-shared", () => ({
  resolvedRuleLinkedContractId: () => null,
}));

import {
  createBudgetRule,
  updateBudgetRule,
} from "@/lib/captain/budget/budget-rules";

describe("createBudgetRule exact conflicts", () => {
  beforeEach(() => {
    existingRules = [{ ...EXISTING_RULE }];
    selectQueue = null;
    selectCalls = 0;
    inserted = [];
    updated = [];
    insertShouldThrowWrappedUnique = false;
    updateShouldThrowWrappedUnique = false;
    abortedQueries = 0;
    ledgerReads = 0;
  });

  it("throws RULE_DUPLICATE with existingRuleId by default", async () => {
    await expect(
      createBudgetRule("user-1", {
        payeeContains: "REWE GmbH",
        category: "Groceries",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
    ).rejects.toMatchObject({
      code: "RULE_DUPLICATE",
      details: { existingRuleId: "existing-1" },
    });
    expect(inserted).toHaveLength(0);
  });

  it("honours onConflict use_existing", async () => {
    const result = await createBudgetRule("user-1", {
      payeeContains: "rewe",
      category: "Groceries",
      flow: "expense",
      amountMin: null,
      amountMax: null,
      onConflict: "use_existing",
    });
    expect(result.row.id).toBe("existing-1");
    expect(inserted).toHaveLength(0);
  });

  it("honours onConflict update_existing", async () => {
    const result = await createBudgetRule("user-1", {
      payeeContains: "rewe",
      category: "Groceries",
      flow: "expense",
      amountMin: null,
      amountMax: null,
      displayPayee: "REWE",
      onConflict: "update_existing",
    });
    expect(result.row.id).toBe("existing-1");
    expect(updated[0]).toMatchObject({
      category: "Groceries",
      displayPayee: "REWE",
    });
    expect(inserted).toHaveLength(0);
  });

  it("writes source and normalizedPattern on insert when no conflict", async () => {
    existingRules = [];
    const result = await createBudgetRule("user-1", {
      payeeContains: "REWE GmbH",
      category: "Groceries",
      flow: "expense",
      amountMin: null,
      amountMax: null,
      source: "suggestion",
    });
    expect(result.row.id).toBe("new-1");
    expect(inserted[0]).toMatchObject({
      source: "suggestion",
      normalizedPattern: "rewe",
      superseded: false,
    });
  });

  it("surfaces DomainError code for clients", async () => {
    try {
      await createBudgetRule("user-1", {
        payeeContains: "rewe",
        category: "Groceries",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).httpStatus).toBe(409);
    }
  });

  it("maps wrapped Drizzle 23505 on insert to RULE_DUPLICATE 409", async () => {
    insertShouldThrowWrappedUnique = true;
    existingRules = [];
    await expect(
      createBudgetRule("user-1", {
        payeeContains: "rewe",
        category: "Groceries",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
    ).rejects.toMatchObject({
      code: "RULE_DUPLICATE",
      httpStatus: 409,
    });
    expect(abortedQueries).toBe(0);
    expect(ledgerReads).toBe(1);
  });

  it("maps wrapped Drizzle 23505 on update to RULE_DUPLICATE 409", async () => {
    updateShouldThrowWrappedUnique = true;
    await expect(
      updateBudgetRule("user-1", "existing-1", {
        payeeContains: "REWE GmbH",
      }),
    ).rejects.toMatchObject({
      code: "RULE_DUPLICATE",
      httpStatus: 409,
    });
    expect(abortedQueries).toBe(0);
    expect(ledgerReads).toBe(1);
  });

  it("returns the raced exact duplicate id and not a neighbour", async () => {
    insertShouldThrowWrappedUnique = true;
    const neighbour = {
      ...EXISTING_RULE,
      id: "neighbour-1",
      category: "Rent",
    };
    const exact = {
      ...EXISTING_RULE,
      id: "exact-9",
      category: "Groceries",
      payeeContains: "rewe",
    };
    selectQueue = [[neighbour], [neighbour, exact]];
    await expect(
      createBudgetRule("user-1", {
        payeeContains: "REWE GmbH",
        category: "Groceries",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
    ).rejects.toMatchObject({
      code: "RULE_DUPLICATE",
      httpStatus: 409,
      details: { existingRuleId: "exact-9" },
    });
    expect(abortedQueries).toBe(0);
    expect(ledgerReads).toBe(1);
    expect(selectCalls).toBe(2);
  });

  it("omits an id when the unique race is not an exact duplicate", async () => {
    updateShouldThrowWrappedUnique = true;
    existingRules = [
      { ...EXISTING_RULE },
      { ...EXISTING_RULE, id: "neighbour-1", category: "Rent" },
    ];
    try {
      await updateBudgetRule("user-1", "existing-1", {
        payeeContains: "REWE GmbH",
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).httpStatus).toBe(409);
      expect((err as DomainError).details).toBeUndefined();
    }
    expect(abortedQueries).toBe(0);
    expect(ledgerReads).toBe(1);
  });

  it("does not re-read when the pre-read already has the exact row", async () => {
    insertShouldThrowWrappedUnique = true;
    const exact = {
      ...EXISTING_RULE,
      id: "exact-already",
      payeeContains: "rewe",
      category: "Groceries",
    };
    selectQueue = [[exact]];
    await expect(
      createBudgetRule("user-1", {
        payeeContains: "REWE",
        category: "Groceries",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
    ).rejects.toMatchObject({
      code: "RULE_DUPLICATE",
      httpStatus: 409,
      details: { existingRuleId: "exact-already" },
    });
    expect(inserted).toHaveLength(0);
    expect(ledgerReads).toBe(0);
    expect(abortedQueries).toBe(0);
  });
});
