import { beforeEach, describe, expect, it, vi } from "vitest";

const ops: string[] = [];
const inserts: unknown[] = [];
let offeredJson: unknown = null;
let ruleRows: {
  payeeContains: string;
  amountMin: string | null;
  amountMax: string | null;
  category: string;
  flow: string;
}[] = [];
let accountRows: {
  name: string;
  accountType: string;
  isActive: boolean;
}[] = [];

/** Serialize whole write callbacks — stands in for pg_advisory_xact_lock hold. */
let writeMutex: Promise<void> = Promise.resolve();

function fakeDb() {
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "where", "limit", "set", "returning"]) {
    chain[m] = () => chain;
  }
  chain.select = (shape?: Record<string, unknown>) => {
    ops.push("select");
    const keys = shape ? Object.keys(shape) : [];
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
    chain.then = (resolve: (v: unknown) => unknown) => {
      if (keys.includes("offered")) {
        return resolve([{ offered: offeredJson }]);
      }
      if (keys.includes("name") && keys.includes("accountType")) {
        return resolve(accountRows);
      }
      if (keys.includes("payeeContains")) {
        return resolve(ruleRows);
      }
      return resolve([]);
    };
    return chain;
  };
  chain.execute = async (query: { queryChunks?: unknown[] }) => {
    const text = JSON.stringify(query?.queryChunks ?? query);
    if (text.includes("pg_advisory_xact_lock")) {
      ops.push("lock");
      return [];
    }
    ops.push("execute");
    return [];
  };
  chain.insert = () => ({
    values: (rows: unknown) => {
      ops.push("insert");
      inserts.push(rows);
      if (
        typeof rows === "object" &&
        rows != null &&
        !Array.isArray(rows) &&
        "budgetRulesStarterOffered" in rows
      ) {
        offeredJson = (rows as { budgetRulesStarterOffered: unknown })
          .budgetRulesStarterOffered;
      }
      const insertedReturning: {
        id: string;
        payeeContains: string;
        category: string;
        flow: string;
      }[] = [];
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const r = row as {
            payeeContains: string;
            category: string;
            flow: string;
          };
          ruleRows.push({
            payeeContains: r.payeeContains,
            amountMin: null,
            amountMax: null,
            category: r.category,
            flow: r.flow,
          });
          insertedReturning.push({
            id: `rule-${insertedReturning.length + 1}`,
            payeeContains: r.payeeContains,
            category: r.category,
            flow: r.flow,
          });
        }
      }
      const afterValues = {
        onConflictDoUpdate: (opts: {
          set: { budgetRulesStarterOffered?: unknown };
        }) => {
          if (opts.set.budgetRulesStarterOffered != null) {
            offeredJson = opts.set.budgetRulesStarterOffered;
          }
          return {
            // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
            then: (resolve: (v: unknown) => unknown) => resolve(undefined),
          };
        },
        onConflictDoNothing: () => ({
          returning: async () => insertedReturning,
        }),
        returning: async () => insertedReturning,
        // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
        then: (resolve: (v: unknown) => unknown) => resolve(undefined),
      };
      return afterValues;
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
  ) => {
    const prev = writeMutex;
    let release!: () => void;
    writeMutex = new Promise<void>((r) => {
      release = r;
    });
    await prev;
    try {
      return await fn(fakeDb());
    } finally {
      release();
    }
  },
}));

vi.mock("@/lib/captain/profile/ensure-captain-profile", () => ({
  ensureCaptainProfileShell: vi.fn(async () => {}),
}));

vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: vi.fn(async () => {}),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

import { ensureStarterBudgetRules } from "@/lib/captain/budget/budget-rules-starter";

describe("ensureStarterBudgetRules advisory lock", () => {
  beforeEach(() => {
    ops.length = 0;
    inserts.length = 0;
    offeredJson = null;
    ruleRows = [];
    accountRows = [
      { name: "ING Extra-Konto", accountType: "bank_cash", isActive: true },
    ];
    writeMutex = Promise.resolve();
  });

  it("takes the xact lock before reading rules/offered and inserts once under concurrency", async () => {
    const [a, b] = await Promise.all([
      ensureStarterBudgetRules("user-1"),
      ensureStarterBudgetRules("user-1"),
    ]);

    expect(ops.filter((op) => op === "lock")).toHaveLength(2);
    expect(ops.indexOf("lock")).toBeLessThan(ops.indexOf("select"));

    const ruleInsertBatches = inserts.filter((row) => Array.isArray(row));
    const totalInserted = ruleInsertBatches.reduce(
      (sum, batch) => sum + (Array.isArray(batch) ? batch.length : 0),
      0,
    );
    expect(totalInserted).toBeGreaterThan(0);
    expect(a.created + b.created).toBe(totalInserted);
    // One caller does the work; the other sees offered/existing and creates 0.
    expect(Math.min(a.created, b.created)).toBe(0);
  });

  it("tags starter inserts with source=starter and is idempotent on a second run", async () => {
    const first = await ensureStarterBudgetRules("user-1");
    expect(first.created).toBeGreaterThan(0);
    const starterBatch = inserts.find((row) => Array.isArray(row));
    expect(Array.isArray(starterBatch) && starterBatch[0]).toMatchObject({
      source: "starter",
      superseded: false,
    });
    expect(
      Array.isArray(starterBatch) &&
        typeof starterBatch[0] === "object" &&
        starterBatch[0] != null &&
        "normalizedPattern" in starterBatch[0] &&
        typeof (starterBatch[0] as { normalizedPattern: unknown })
          .normalizedPattern === "string",
    ).toBe(true);

    ops.length = 0;
    inserts.length = 0;
    const second = await ensureStarterBudgetRules("user-1");
    expect(second.created).toBe(0);
    expect(inserts.filter((row) => Array.isArray(row))).toHaveLength(0);
  });
});
