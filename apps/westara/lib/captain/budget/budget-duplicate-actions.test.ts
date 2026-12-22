import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError, isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { rewriteBankCsvRefKeyAccount } from "@/lib/captain/ai/bank-csv-types-shared";

const FROM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR = "user-1";
const OTHER = "user-2";

const { floor } = vi.hoisted(() => ({
  floor: vi.fn(async () => {}),
}));

let selectResults: unknown[][] = [];
let updates: unknown[] = [];

function fakeDb() {
  let n = 0;
  return {
    select: () => {
      const rows = selectResults[n] ?? [];
      n += 1;
      const chain = {
        from() {
          return chain;
        },
        where() {
          return chain;
        },
        limit: async () => rows,
        // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
        then(
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(rows).then(resolve, reject);
        },
      };
      return chain;
    },
    update: () => ({
      set: (patch: unknown) => {
        updates.push(patch);
        const done = {
          where() {
            return done;
          },
          // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
          then(resolve: (value: unknown) => unknown) {
            return Promise.resolve([]).then(resolve);
          },
        };
        return done;
      },
    }),
  };
}

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({
    actorUserId: ACTOR,
    writeUserId: ACTOR,
    filterUserIds: [ACTOR, OTHER],
    memberUserIds: [ACTOR, OTHER],
    role: "owner",
    filter: { kind: "all" },
    householdId: "hh-1",
  })),
  ledgerUserIdPredicate: () => ({ kind: "eq" }),
  withHouseholdLedgerWrite: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => fn(fakeDb()),
}));

vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: vi.fn(async () => {}),
}));

vi.mock("@/lib/captain/budget/budget-cash-floor", () => ({
  assertDesignatedPortemonnaieNonNegative: floor,
}));

import { moveBudgetTransactionsToAccount } from "@/lib/captain/budget/budget-duplicate-actions";

function targetAccount(partial?: { userId?: string }) {
  return [
    {
      id: TO,
      userId: partial?.userId ?? ACTOR,
      accountType: "bank_cash",
      isActive: true,
    },
  ];
}

function wallet(userId: string, isPortemonnaie: boolean) {
  return [{ userId, isPortemonnaie }];
}

/** Konto currencies for the move's currency check (synthetic). */
function currencies(from = "EUR", to = "EUR") {
  return [
    { id: TO, nativeCurrency: to },
    { id: FROM, nativeCurrency: from },
  ];
}

function row(id: string, partial?: Record<string, unknown>) {
  return {
    id,
    userId: ACTOR,
    accountId: FROM,
    importHash: null,
    linkedImportHash: null,
    splitRole: null,
    ...partial,
  };
}

describe("moveBudgetTransactionsToAccount", () => {
  beforeEach(() => {
    selectResults = [];
    updates = [];
    floor.mockReset();
    floor.mockResolvedValue(undefined);
  });

  it("rewrites a bankcsv ref key onto the target account", async () => {
    const hash = `bankcsv:${FROM}:ref:REF1:-12.5`;
    selectResults = [
      targetAccount(),
      [row("row-1", { importHash: hash })],
      wallet(ACTOR, false),
      wallet(ACTOR, false),
      currencies(),
      [],
    ];
    const result = await moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO);
    expect(result).toEqual({ moved: 1 });
    expect(updates[0]).toEqual(
      expect.objectContaining({
        accountId: TO,
        importHash: rewriteBankCsvRefKeyAccount(hash, FROM, TO),
      }),
    );
    expect(updates[0]).not.toEqual(
      expect.objectContaining({ importHash: hash }),
    );
    expect(floor).toHaveBeenCalledOnce();
  });

  it("moves exactly the selected bookings in one go (bulk)", async () => {
    const hashes = ["REF1", "REF2", "REF3"].map(
      (ref, i) => `bankcsv:${FROM}:ref:${ref}:-${i + 1}.5`,
    );
    selectResults = [
      targetAccount(),
      hashes.map((hash, i) => row(`row-${i + 1}`, { importHash: hash })),
      wallet(ACTOR, false),
      wallet(ACTOR, false),
      currencies(),
      [],
      [],
      [],
    ];
    const result = await moveBudgetTransactionsToAccount(
      ACTOR,
      ["row-1", "row-2", "row-3"],
      TO,
    );
    expect(result).toEqual({ moved: 3 });
    expect(updates).toHaveLength(3);
    hashes.forEach((hash, i) => {
      expect(updates[i]).toEqual(
        expect.objectContaining({
          accountId: TO,
          importHash: rewriteBankCsvRefKeyAccount(hash, FROM, TO),
        }),
      );
    });
  });

  it("throws IMPORT_HASH_CONFLICT when the rewritten key already exists", async () => {
    const hash = `bankcsv:${FROM}:ref:REF1:-12.5`;
    selectResults = [
      targetAccount(),
      [row("row-1", { importHash: hash })],
      wallet(ACTOR, false),
      wallet(ACTOR, false),
      currencies(),
      [{ id: "already" }],
    ];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "IMPORT_HASH_CONFLICT") &&
        err instanceof DomainError &&
        err.httpStatus === 409,
    );
    expect(updates).toEqual([]);
  });

  it("propagates the Portemonnaie non-negative floor", async () => {
    selectResults = [
      targetAccount(),
      [row("row-1")],
      wallet(ACTOR, true),
      wallet(ACTOR, false),
      currencies(),
      [],
    ];
    floor.mockRejectedValue(
      new DomainError("PORTEMONNAIE_NON_NEGATIVE", { httpStatus: 409 }),
    );
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "PORTEMONNAIE_NON_NEGATIVE"),
    );
    expect(floor).toHaveBeenCalledOnce();
  });

  it("refuses the whole move when a row belongs to another member", async () => {
    selectResults = [
      targetAccount(),
      [row("mine"), row("theirs", { userId: OTHER })],
    ];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["mine", "theirs"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "MOVE_ROWS_NOT_WRITABLE") &&
        err instanceof DomainError &&
        err.httpStatus === 409 &&
        err.details?.count === "1",
    );
    expect(updates).toEqual([]);
    expect(floor).not.toHaveBeenCalled();
  });

  it("refuses the whole move when a selected booking is gone", async () => {
    selectResults = [targetAccount(), [row("row-1")]];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1", "row-gone"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "MOVE_ROWS_NOT_WRITABLE") &&
        err instanceof DomainError &&
        err.details?.count === "1",
    );
    expect(updates).toEqual([]);
  });

  it("refuses a target Konto outside the household (not found)", async () => {
    selectResults = [[], [row("row-1")]];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "ACCOUNT_NOT_FOUND") &&
        err instanceof DomainError &&
        err.httpStatus === 404,
    );
    expect(updates).toEqual([]);
  });

  it.each(["identity", "leg"])(
    "refuses a split %s with SPLIT_FROZEN and writes nothing",
    async (splitRole) => {
      selectResults = [
        targetAccount(),
        [row("row-1"), row("row-2", { splitRole })],
      ];
      await expect(
        moveBudgetTransactionsToAccount(ACTOR, ["row-1", "row-2"], TO),
      ).rejects.toSatisfy(
        (err: unknown) =>
          isDomainErrorCode(err, "SPLIT_FROZEN") &&
          err instanceof DomainError &&
          err.httpStatus === 409,
      );
      expect(updates).toEqual([]);
    },
  );

  it("refuses a Konto in another currency and writes nothing", async () => {
    selectResults = [
      targetAccount(),
      [row("row-1")],
      wallet(ACTOR, false),
      wallet(ACTOR, false),
      currencies("EUR", "USD"),
    ];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "ACCOUNT_CURRENCY_MISMATCH") &&
        err instanceof DomainError &&
        err.httpStatus === 409,
    );
    expect(updates).toEqual([]);
  });

  it("refuses more than 500 bookings before touching the database", async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `row-${i}`);
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ids, TO),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "MOVE_TOO_MANY"),
    );
    expect(updates).toEqual([]);
  });

  it("checks the cash-wallet write on the source and the target before writing", async () => {
    selectResults = [
      targetAccount(),
      [row("row-1")],
      wallet(ACTOR, false),
      wallet(OTHER, true),
    ];
    await expect(
      moveBudgetTransactionsToAccount(ACTOR, ["row-1"], TO),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "CASH_WALLET_OWN_ONLY") &&
        err instanceof DomainError &&
        err.httpStatus === 403,
    );
    expect(updates).toEqual([]);
    expect(floor).not.toHaveBeenCalled();
  });
});
