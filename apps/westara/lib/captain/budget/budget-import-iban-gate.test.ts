import { describe, expect, it } from "vitest";

import { DomainError, isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { assertBankImportStatementAccountGate } from "@/lib/captain/budget/budget-import-iban-gate";
import type { CaptainDb } from "@/lib/db";

const GIRO_IBAN = "DE89370400440532013000";
const OTHER_IBAN = "DE00500105175407324931";

function dbWith(rows: readonly Record<string, unknown>[]): CaptainDb {
  const chain = {
    from: () => chain,
    where: async () => rows,
  };
  return { select: () => chain } as unknown as CaptainDb;
}

const giro = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "Giro",
  accountType: "bank_cash",
  isActive: true,
  iban: GIRO_IBAN,
  ibanLast4: "3000",
};

describe("assertBankImportStatementAccountGate", () => {
  it("skips Open Banking statements", async () => {
    const db = {
      select: () => {
        throw new Error("ais must not query accounts");
      },
    } as unknown as CaptainDb;
    await expect(
      assertBankImportStatementAccountGate(db, "user-1", {
        source: "ais",
        iban: "3000",
        multiStatement: false,
        accountId: giro.id,
        fileLabel: "VR Bank Kreditkartenkonto",
        accountName: null,
      }),
    ).resolves.toBeUndefined();
  });

  it("does not let fileLabel trigger a card-name mismatch", async () => {
    const db = dbWith([
      {
        ...giro,
        iban: null,
        name: "Giro",
      },
    ]);
    await expect(
      assertBankImportStatementAccountGate(db, "user-1", {
        source: "csv",
        iban: GIRO_IBAN,
        multiStatement: false,
        accountId: giro.id,
        accountName: null,
        fileLabel: "VR Bank Kreditkartenkonto",
      }),
    ).resolves.toBeUndefined();
  });

  it("throws IMPORT_IBAN_MISMATCH for a non-ais statement", async () => {
    const db = dbWith([
      giro,
      {
        ...giro,
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        name: "Other",
        iban: OTHER_IBAN,
        ibanLast4: "4931",
      },
    ]);
    await expect(
      assertBankImportStatementAccountGate(db, "user-1", {
        source: "csv",
        iban: GIRO_IBAN,
        multiStatement: false,
        accountId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        accountName: "Other",
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "IMPORT_IBAN_MISMATCH") &&
        err instanceof DomainError &&
        err.httpStatus === 409,
    );
  });

  it("throws IMPORT_MIXED_STATEMENT for a non-ais multi-statement file", async () => {
    const db = dbWith([giro]);
    await expect(
      assertBankImportStatementAccountGate(db, "user-1", {
        source: "camt",
        iban: GIRO_IBAN,
        multiStatement: true,
        accountId: giro.id,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        isDomainErrorCode(err, "IMPORT_MIXED_STATEMENT") &&
        err instanceof DomainError &&
        err.httpStatus === 409,
    );
  });
});
