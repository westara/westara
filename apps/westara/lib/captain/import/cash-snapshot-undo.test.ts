import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const scope = {
  actorUserId: "user-synth",
  role: "owner",
  filter: { kind: "me" },
  filterUserIds: ["user-synth"],
  memberUserIds: ["user-synth"],
};

/** Ordered DB effects: locks, writes, holdings rebuild, transaction outcome. */
const log: string[] = [];
/** Rows the conditional UPDATE / DELETE return (empty = changed meanwhile). */
let updateReturns: Array<{ id: string }> = [];
let deleteReturns: Array<{ id: string }> = [];

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => scope),
  assertLedgerWriteUserId: vi.fn(() => "user-synth"),
  ledgerUserIdPredicate: vi.fn(() => undefined),
  withHouseholdLedgerWrite: vi.fn(
    async (_scope: unknown, fn: (db: unknown) => Promise<unknown>) => {
      log.push("tx:begin");
      try {
        const out = await fn(fakeDb());
        log.push("tx:commit");
        return out;
      } catch (err) {
        log.push("tx:rollback");
        throw err;
      }
    },
  ),
}));

vi.mock("@/lib/household/ledger-scope-shared", () => ({
  canWriteHouseholdLedgerRow: vi.fn(() => true),
}));

vi.mock("@/lib/household/write-access", () => ({
  HouseholdWriteAccessError: class HouseholdWriteAccessError extends Error {},
}));

vi.mock("@/lib/captain/import/cash-snapshot", () => ({
  assertCashSnapshotAccountGuards: vi.fn(),
}));

vi.mock("@/lib/captain/fleet/holdings-projection", () => ({
  readCanonicalCashOpeningBalance: vi.fn(
    async (
      _db: unknown,
      _u: string,
      _a: string,
      _s: string,
      opts?: unknown,
    ) => {
      log.push(
        (opts as { forUpdate?: boolean } | undefined)?.forUpdate
          ? "lock:transactions"
          : "read:transactions",
      );
      return current;
    },
  ),
  openingBalanceTransactionValues: vi.fn(
    (userId: string, input: Record<string, unknown>) => ({
      symbol: "EUR",
      cashSymbol: true,
      importHash: "hash-synth",
      values: { userId, ...input, quantity: String(input.quantity) },
    }),
  ),
  // Pre-fix path: an unconditional upsert that cannot see a concurrent edit.
  upsertOpeningBalanceTransaction: vi.fn(async () => {
    log.push("write:upsert");
  }),
  rebuildAllHoldingsWithDb: vi.fn(async () => {
    log.push("write:holdings");
  }),
}));

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {
    log.push("revalidate");
  }),
}));

vi.mock("@/lib/captain/fx/fx-service", () => ({
  getHistoricalFxRate: vi.fn(async () => 1),
}));

vi.mock("@/lib/captain/pricing/price-service", () => ({
  applyCachedPricesInDb: vi.fn(async () => {
    log.push("write:prices");
  }),
}));

vi.mock("@/lib/captain/import/import-copy-server", () => ({
  formatImportCashLogbookNameForLocale: vi.fn(() => "SYNTH Kontostand"),
}));

vi.mock("@/lib/env", () => ({ authSecret: vi.fn(() => "unused") }));

type Current = {
  id: string;
  siblingIds: string[];
  quantity: number;
  notes: string | null;
  transactionDate: string;
} | null;

let current: Current = null;

/** select #1 = account row (locked), select #2 = profile. */
function fakeDb() {
  let selectCall = 0;
  const thenable = <T>(rows: T, extra: Record<string, unknown>) =>
    Object.assign(Promise.resolve(rows), extra);
  return {
    select: () => ({
      from: () => ({
        where: () => {
          const first = selectCall++ === 0;
          const rows = first
            ? [
                {
                  id: "acct-synth",
                  userId: "user-synth",
                  name: "SYNTH Giro",
                  accountType: "bank_cash",
                  nativeCurrency: "EUR",
                },
              ]
            : [{ baseCurrency: "EUR" }];
          return thenable(rows, {
            limit: () => Promise.resolve(rows),
            for: (mode: string) => {
              log.push(`lock:accounts:${mode}`);
              return Promise.resolve(rows);
            },
          });
        },
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: () =>
          thenable(undefined, {
            returning: () => {
              log.push(`write:update:${updateReturns.length}`);
              lastSet = values;
              return Promise.resolve(updateReturns);
            },
          }),
      }),
    }),
    delete: () => ({
      where: () => {
        let conditional = false;
        const p = Promise.resolve().then(() => {
          if (!conditional) log.push("write:delete:unconditional");
        });
        return Object.assign(p, {
          returning: () => {
            conditional = true;
            log.push(`write:delete:${deleteReturns.length}`);
            return Promise.resolve(deleteReturns);
          },
        });
      },
    }),
  };
}

let lastSet: unknown = null;

import { readCanonicalCashOpeningBalance } from "@/lib/captain/fleet/holdings-projection";
import {
  CashSnapshotUndoChangedError,
  undoCashBalanceSnapshot,
} from "@/lib/captain/import/cash-snapshot-undo";
import { signCashSnapshotUndoToken } from "@/lib/captain/import/cash-snapshot-undo-token";

const SECRET = "synthetic-test-secret";
const OPTS = { locale: "de" as const, secret: SECRET };
const EXPECTED = { balanceEur: 150.25, asOfDate: "2030-02-28" };
const PREVIOUS = { balanceEur: 100, asOfDate: "2030-01-31", notes: null };

function undoInput(previous: typeof PREVIOUS | null) {
  const claims = { accountId: "acct-synth", expected: EXPECTED, previous };
  return {
    ...claims,
    token: signCashSnapshotUndoToken("user-synth", claims, SECRET),
  };
}

function writes() {
  return log.filter((entry) => entry.startsWith("write:"));
}

describe("undoCashBalanceSnapshot concurrency guard (S3-1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    log.length = 0;
    lastSet = null;
    updateReturns = [{ id: "tx-open" }];
    deleteReturns = [{ id: "tx-open" }];
    current = {
      id: "tx-open",
      siblingIds: [],
      quantity: 150.25,
      notes: null,
      transactionDate: "2030-02-28",
    };
  });

  it("restores the previous balance with a conditional update on the locked row", async () => {
    const out = await undoCashBalanceSnapshot(
      "user-synth",
      undoInput(PREVIOUS),
      OPTS,
    );
    expect(out).toEqual({ accountId: "acct-synth", restored: PREVIOUS });
    expect(lastSet).toMatchObject({
      quantity: "100",
      transactionDate: "2030-01-31",
      avgCost: 1,
      fxRate: 1,
      amountBase: 100,
    });
    expect(log).toEqual([
      "tx:begin",
      "lock:accounts:update",
      "lock:transactions",
      "write:update:1",
      "write:holdings",
      "write:prices",
      "tx:commit",
      "revalidate",
    ]);
  });

  it("previous:null removes the opening with a conditional delete", async () => {
    await undoCashBalanceSnapshot("user-synth", undoInput(null), OPTS);
    expect(log).toEqual([
      "tx:begin",
      "lock:accounts:update",
      "lock:transactions",
      "write:delete:1",
      "write:holdings",
      "write:prices",
      "tx:commit",
      "revalidate",
    ]);
  });

  it("locks the account row, then the opening_balance rows, before comparing", async () => {
    await undoCashBalanceSnapshot("user-synth", undoInput(PREVIOUS), OPTS);
    expect(readCanonicalCashOpeningBalance).toHaveBeenCalledWith(
      expect.anything(),
      "user-synth",
      "acct-synth",
      "EUR",
      { forUpdate: true },
    );
    expect(log.indexOf("lock:accounts:update")).toBeLessThan(
      log.indexOf("lock:transactions"),
    );
  });

  it("collapses duplicate opening siblings after the restore", async () => {
    current = { ...(current as NonNullable<Current>), siblingIds: ["tx-dup"] };
    await undoCashBalanceSnapshot("user-synth", undoInput(PREVIOUS), OPTS);
    expect(writes()).toEqual([
      "write:update:1",
      "write:delete:unconditional",
      "write:holdings",
      "write:prices",
    ]);
  });

  it.each([
    ["balance", { quantity: 175 }],
    ["date", { transactionDate: "2030-03-05" }],
  ])(
    "refuses when a concurrent write changed the %s",
    async (_label, patch) => {
      current = { ...(current as NonNullable<Current>), ...patch };
      for (const previous of [PREVIOUS, null]) {
        log.length = 0;
        await expect(
          undoCashBalanceSnapshot("user-synth", undoInput(previous), OPTS),
        ).rejects.toBeInstanceOf(CashSnapshotUndoChangedError);
        expect(writes()).toEqual([]);
        expect(log).toContain("tx:rollback");
        expect(log).not.toContain("revalidate");
      }
    },
  );

  it("conditional update matching 0 rows refuses without rebuilding holdings", async () => {
    updateReturns = [];
    await expect(
      undoCashBalanceSnapshot("user-synth", undoInput(PREVIOUS), OPTS),
    ).rejects.toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(writes()).toEqual(["write:update:0"]);
    expect(log).toContain("tx:rollback");
    expect(log).not.toContain("revalidate");
  });

  it("conditional delete matching 0 rows refuses without rebuilding holdings", async () => {
    deleteReturns = [];
    await expect(
      undoCashBalanceSnapshot("user-synth", undoInput(null), OPTS),
    ).rejects.toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(writes()).toEqual(["write:delete:0"]);
    expect(log).toContain("tx:rollback");
    expect(log).not.toContain("revalidate");
  });
});
