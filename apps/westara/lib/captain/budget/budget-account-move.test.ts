import { describe, expect, it } from "vitest";

import { DomainError, isDomainErrorCode } from "@/lib/api/domain-error-shared";
import {
  bankCsvImportHashRefusalKeys,
  generateImportHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  assertAccountMoveCurrencyMatches,
  assertAccountMoveSplitFree,
  rescopeImportKeysForAccountMove,
} from "@/lib/captain/budget/budget-account-move";
import type { CaptainDb } from "@/lib/db";

const FROM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Synthetic bank line; no real data. */
const LINE = {
  date: "2026-05-14",
  amount: 42.1,
  description: "Synthetic Grocer 0001",
  flow: "expense" as const,
  ref: "SYNTH-REF-0001",
};

/** Fake DB: every select returns the next queued result. */
function fakeDb(results: unknown[][]): CaptainDb {
  let n = 0;
  const db = {
    select: () => {
      const rows = results[n] ?? [];
      n += 1;
      const chain = {
        from: () => chain,
        where: () => chain,
        limit: async () => rows,
        // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
        then(resolve: (value: unknown) => unknown) {
          return Promise.resolve(rows).then(resolve);
        },
      };
      return chain;
    },
  };
  return db as unknown as CaptainDb;
}

describe("rescopeImportKeysForAccountMove", () => {
  it("gives the moved row the key a re-import onto the new Konto computes", async () => {
    const onSource = generateImportHash({ ...LINE, accountKeyScope: FROM });
    const onTarget = generateImportHash({ ...LINE, accountKeyScope: TO });
    expect(onSource).not.toBe(onTarget);

    const keys = await rescopeImportKeysForAccountMove(
      fakeDb([[]]),
      { id: "row-1", userId: "user-1", accountId: FROM, importHash: onSource },
      TO,
    );
    // Same key as the importer writes for TO → the dedupe sees it, no duplicate.
    expect(keys.importHash).toBe(onTarget);
    expect(bankCsvImportHashRefusalKeys(onTarget)).toContain(keys.importHash);
  });

  it("refuses with IMPORT_HASH_CONFLICT when the new Konto already has that line", async () => {
    const onSource = generateImportHash({ ...LINE, accountKeyScope: FROM });
    await expect(
      rescopeImportKeysForAccountMove(
        fakeDb([[{ id: "already-on-target" }]]),
        {
          id: "row-1",
          userId: "user-1",
          accountId: FROM,
          importHash: onSource,
        },
        TO,
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "IMPORT_HASH_CONFLICT") &&
        err instanceof DomainError &&
        err.httpStatus === 409,
    );
  });

  it("leaves a manual booking without an import key as it is", async () => {
    const keys = await rescopeImportKeysForAccountMove(
      fakeDb([]),
      { id: "row-1", userId: "user-1", accountId: FROM, importHash: null },
      TO,
    );
    expect(keys).toEqual({ importHash: null, linkedImportHash: null });
  });
});

describe("assertAccountMoveSplitFree", () => {
  it("lets normal rows through and refuses split identity and legs", () => {
    expect(() =>
      assertAccountMoveSplitFree([{ splitRole: null }, {}]),
    ).not.toThrow();
    for (const splitRole of ["identity", "leg"]) {
      expect(() => assertAccountMoveSplitFree([{ splitRole }])).toThrow(
        expect.objectContaining({ code: "SPLIT_FROZEN" }),
      );
    }
  });
});

describe("assertAccountMoveCurrencyMatches", () => {
  it("accepts the same currency (case and blank default to EUR)", async () => {
    await expect(
      assertAccountMoveCurrencyMatches(
        fakeDb([
          [
            { id: TO, nativeCurrency: "eur" },
            { id: FROM, nativeCurrency: null },
          ],
        ]),
        { userId: "user-1", targetAccountId: TO, sourceAccountIds: [FROM] },
      ),
    ).resolves.toBeUndefined();
  });

  it("refuses a Konto in another currency", async () => {
    await expect(
      assertAccountMoveCurrencyMatches(
        fakeDb([
          [
            { id: TO, nativeCurrency: "GBP" },
            { id: FROM, nativeCurrency: "EUR" },
          ],
        ]),
        { userId: "user-1", targetAccountId: TO, sourceAccountIds: [FROM] },
      ),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_CURRENCY_MISMATCH"),
    );
  });

  it("refuses a target Konto of another member (not in the owner's accounts)", async () => {
    await expect(
      assertAccountMoveCurrencyMatches(
        fakeDb([[{ id: FROM, nativeCurrency: "EUR" }]]),
        { userId: "user-1", targetAccountId: TO, sourceAccountIds: [FROM] },
      ),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );
  });

  it("skips the lookup when nothing changes Konto", async () => {
    await expect(
      assertAccountMoveCurrencyMatches(fakeDb([]), {
        userId: "user-1",
        targetAccountId: TO,
        sourceAccountIds: [TO, null],
      }),
    ).resolves.toBeUndefined();
  });
});
