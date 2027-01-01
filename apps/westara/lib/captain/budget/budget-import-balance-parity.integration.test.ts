/**
 * S2 repro (08.12 VR giro import and the second case, a VR cash account with
 * one expense and one income dated on the snapshot day): the Auszug-Prüfung passes on the file, the
 * save lists all new lines, yet the shown balance misses the one dated on the
 * cash opening snapshot day. Real Postgres: real bulk persist, real balance
 * read (loadCashWalletBalances). Self-skips without DATABASE_URL.
 * Synthetic data only (2030, SYNTH); no real bank values.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { bankCsvImportKeyCandidates } from "@/lib/captain/ai/bank-csv-types-shared";
import { statementCheckAfterSave } from "@/lib/captain/budget/budget-import-balance-parity-shared";
import { computeStatementIntegrity } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { getAccountStatements } from "@/lib/captain/budget/budget-statements";
import { createBudgetTransactionsBulk } from "@/lib/captain/budget/budget-transactions";
import { applyCashBalanceSnapshot } from "@/lib/captain/import/cash-snapshot";
import { withUserDb } from "@/lib/db";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const OPTS = { locale: "de" as const, personFilter: { kind: "me" as const } };

type FileRow = {
  date: string;
  amount: number;
  flow: "expense" | "income";
  payee: string;
};

/** Case 1 (synthetic): opening 1000.00, three debits, closing 893.33. */
const GIRO: FileRow[] = [
  { date: "2030-12-08", amount: 90, flow: "expense", payee: "SYNTH MIETE" },
  { date: "2030-12-08", amount: 12.5, flow: "expense", payee: "SYNTH STROM" },
  {
    date: "2030-12-07",
    amount: 4.17,
    flow: "expense",
    payee: "SYNTH REWE Kartenzahlung",
  },
];
/** Case 2 (synthetic): opening 500.00, one debit, one credit, closing 494.60. */
const CASH: FileRow[] = [
  { date: "2030-12-02", amount: 8.4, flow: "expense", payee: "SYNTH MARKT" },
  { date: "2030-12-02", amount: 3, flow: "income", payee: "SYNTH PRIVAT" },
];

function bulkLine(accountId: string, row: FileRow, n: number) {
  const keys = bankCsvImportKeyCandidates({
    date: row.date,
    amount: row.amount,
    description: row.payee,
    flow: row.flow,
    ref: `SYNTHREF${n}`,
    refSource: "servicer",
    accountKeyScope: accountId,
  });
  return {
    date: row.date,
    payee: row.payee,
    amount: row.amount,
    flow: row.flow,
    category: row.flow === "income" ? "Other" : "Groceries",
    accountId,
    importHash: keys.primary,
    legacyImportHash: keys.legacyClaim,
  };
}

describe.skipIf(!hasDb)("import balance parity vs Auszug-Prüfung (S2)", () => {
  const userIds: string[] = [];
  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function run(input: {
    label: string;
    accountName: string;
    file: FileRow[];
    opening: number;
    closing: number;
    periodEnd: string;
    snapshotAsOf: string;
    /** The file prints no balances (most CSV exports). */
    noBalances?: boolean;
  }) {
    const captain = await registerEphemeralCaptain(input.label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `${input.label}-${Date.now()}`,
      { name: input.accountName },
    );
    await applyCashBalanceSnapshot(
      captain.id,
      { accountId, balanceEur: input.opening, asOfDate: input.snapshotAsOf },
      OPTS,
    );
    const printed = input.noBalances
      ? { opening: null, closing: null }
      : { opening: input.opening, closing: input.closing };
    const integrity = computeStatementIntegrity({
      ...printed,
      transactions: input.file.map((r) => ({
        amount: r.amount,
        flow: r.flow,
      })),
    });
    const result = await createBudgetTransactionsBulk(captain.id, {
      transactions: input.file.map((row, i) => bulkLine(accountId, row, i + 1)),
      statement: {
        ...printed,
        currency: "EUR",
        periodStart: "2030-12-01",
        periodEnd: input.periodEnd,
        source: input.noBalances ? "csv" : "camt",
        integrityStatus: integrity.status,
        integrityDelta: integrity.delta,
        signedTxSum: integrity.signedTxSum,
        txCount: integrity.txCount,
        accountId,
      },
    });
    const balance = await withUserDb(captain.id, async (db) =>
      (await loadCashWalletBalances(db, [captain.id], [accountId])).get(
        accountId,
      ),
    );
    return { captain, accountId, integrity, result, balance };
  }

  it("giro, snapshot dated on the card line's day: the file check passes, the save check FAILS", async () => {
    const { integrity, result, balance } = await run({
      label: "par-gap",
      accountName: "SYNTH Girokonto",
      file: GIRO,
      opening: 1000,
      closing: 893.33,
      periodEnd: "2030-12-08",
      snapshotAsOf: "2030-12-07",
    });
    // The file is self-consistent, so the file check alone passes.
    expect(integrity.status).toBe("balanced");
    // All three lines saved and listed ...
    expect(result.created).toHaveLength(3);
    // ... but the balance moved by two of them only.
    expect(balance).toBe(897.5);
    expect(result.balanceParity).toMatchObject({
      status: "gap",
      delta: 4.17,
      westaraBalance: 897.5,
      bankClosing: 893.33,
      openingAsOf: "2030-12-07",
      beforeOpening: { count: 1, sum: -4.17 },
    });
    // The statement check, stored and as the toast reads it, is a gap.
    expect(result.statement).toMatchObject({
      integrityStatus: "gap",
      integrityDelta: -4.17,
    });
    expect(statementCheckAfterSave(integrity, result.balanceParity)).toEqual({
      status: "gap",
      delta: -4.17,
    });
  }, 60_000);

  it("the gap follows the balance: it goes once the bank's figure is set", async () => {
    const { captain, accountId } = await run({
      label: "par-live",
      accountName: "SYNTH Girokonto",
      file: GIRO,
      opening: 1000,
      closing: 893.33,
      periodEnd: "2030-12-08",
      snapshotAsOf: "2030-12-07",
    });
    const read = () =>
      getAccountStatements(captain.id, { year: 2030, month: 12 });
    expect(await read()).toMatchObject([
      { integrityStatus: "gap", gapKind: "balance", integrityDelta: -4.17 },
    ]);

    // The next statement speaks for the account; the older one falls silent.
    await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        bulkLine(
          accountId,
          { date: "2030-12-10", amount: 20, flow: "expense", payee: "SYNTH" },
          9,
        ),
      ],
      statement: {
        opening: 893.33,
        closing: 873.33,
        currency: "EUR",
        periodStart: "2030-12-09",
        periodEnd: "2030-12-10",
        source: "camt",
        integrityStatus: "balanced",
        integrityDelta: 0,
        signedTxSum: -20,
        txCount: 1,
        accountId,
      },
    });
    expect(await read()).toMatchObject([
      { integrityStatus: "gap", gapKind: "balance", integrityDelta: -4.17 },
      { integrityStatus: "balanced", integrityDelta: 0 },
    ]);

    await applyCashBalanceSnapshot(
      captain.id,
      { accountId, balanceEur: 893.33, asOfDate: "2030-12-08" },
      OPTS,
    );
    expect(await read()).toMatchObject([
      { integrityStatus: "balanced", integrityDelta: 0 },
      { integrityStatus: "balanced", integrityDelta: 0 },
    ]);
    // The later booking still counts on top of the bank's figure.
    const after = await withUserDb(captain.id, (db) =>
      loadCashWalletBalances(db, [captain.id], [accountId]),
    );
    expect(after.get(accountId)).toBe(873.33);
  }, 60_000);

  it("cash account, expense + income dated on the snapshot day: Westara 5.40 too high, check FAILS", async () => {
    const { integrity, result, balance } = await run({
      label: "par-cash",
      accountName: "SYNTH Cash",
      file: CASH,
      opening: 500,
      closing: 494.6,
      periodEnd: "2030-12-04",
      snapshotAsOf: "2030-12-02",
    });
    expect(integrity.status).toBe("balanced");
    expect(result.created).toHaveLength(2);
    // Neither row moved the balance: it still shows the snapshot.
    expect(balance).toBe(500);
    expect(result.balanceParity).toMatchObject({
      status: "gap",
      delta: 5.4,
      beforeOpening: { count: 2, sum: -5.4 },
    });
    expect(result.statement).toMatchObject({
      integrityStatus: "gap",
      integrityDelta: -5.4,
    });
  }, 60_000);

  it("snapshot before every new line: balance equals the bank, the check stays balanced", async () => {
    const { result, balance } = await run({
      label: "par-ok",
      accountName: "SYNTH Girokonto",
      file: GIRO,
      opening: 1000,
      closing: 893.33,
      periodEnd: "2030-12-08",
      snapshotAsOf: "2030-12-06",
    });
    expect(balance).toBe(893.33);
    expect(result.balanceParity).toMatchObject({
      status: "match",
      delta: 0,
      beforeOpening: { count: 0, sum: 0 },
    });
    expect(result.statement?.integrityStatus).toBe("balanced");
  }, 60_000);

  it("older statement under a balance entered later: listed, balance untouched, no gap", async () => {
    const { integrity, result, balance } = await run({
      label: "par-older",
      accountName: "SYNTH Girokonto",
      file: GIRO,
      opening: 1000,
      closing: 893.33,
      periodEnd: "2030-12-08",
      snapshotAsOf: "2030-12-22",
    });
    expect(result.created).toHaveLength(3);
    // The entered balance is the opening here, and it already holds them.
    expect(balance).toBe(1000);
    expect(result.balanceParity).toMatchObject({
      status: "unknown",
      reason: "before_opening",
      beforeOpening: { count: 3, sum: -106.67 },
    });
    expect(result.statement).toMatchObject({
      integrityStatus: "balanced",
      integrityDelta: 0,
    });
    expect(statementCheckAfterSave(integrity, result.balanceParity)).toEqual({
      status: "balanced",
      delta: 0,
    });
  }, 60_000);

  it("older file without balances: nothing to compare, so no gap", async () => {
    const { integrity, result, balance } = await run({
      label: "par-csv",
      accountName: "SYNTH Girokonto",
      file: GIRO,
      opening: 1000,
      closing: 893.33,
      periodEnd: "2030-12-08",
      snapshotAsOf: "2030-12-22",
      noBalances: true,
    });
    expect(integrity.status).toBe("unknown");
    expect(balance).toBe(1000);
    expect(result.balanceParity).toMatchObject({
      status: "unknown",
      reason: "no_closing",
      beforeOpening: { count: 3, sum: -106.67 },
    });
    expect(result.statement).toMatchObject({
      integrityStatus: "unknown",
      integrityDelta: 0,
    });
    expect(statementCheckAfterSave(integrity, result.balanceParity)).toEqual({
      status: "unknown",
      delta: 0,
    });
  }, 60_000);
});
