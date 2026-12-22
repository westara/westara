/**
 * #388 S3-3 (fake DB): the Bargeld balance reader selects `quantity` and
 * signs an opening through `cashWalletLogbookEventValue`. Stored amount_eur
 * 123.45 with quantity −123.45 reads −123.45. The real-DB twin lives in
 * `budget-cash-negative-opening.db.test.ts`. Synthetic data only.
 */
import { describe, expect, it } from "vitest";

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import {
  computeImportBalanceParity,
  statementCheckAfterSave,
} from "@/lib/captain/budget/budget-import-balance-parity-shared";
import type { CaptainDb } from "@/lib/db";

const ACCOUNT = "acct-wallet-synth";

function fakeDb(results: unknown[][]) {
  const selected: Record<string, unknown>[] = [];
  const db = {
    select(fields: Record<string, unknown>) {
      const rows = results[selected.length] ?? [];
      selected.push(fields);
      return { from: () => ({ where: async () => rows }) };
    },
  };
  return { db: db as unknown as CaptainDb, selected };
}

const logbookRow = (quantity: string | null, amountEur = "123.45") => ({
  accountId: ACCOUNT,
  transactionType: "opening_balance",
  amountEur,
  quantity,
  transactionDate: "2030-03-01",
  createdAt: new Date("2030-03-01T08:00:00.000Z"),
});

describe("loadCashWalletBalances (S3-3 reader wiring)", () => {
  it("reads −123.45 for amount_eur 123.45 with quantity −123.45", async () => {
    const { db, selected } = fakeDb([[logbookRow("-123.45")], []]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(Object.keys(selected[0] ?? {})).toContain("quantity");
    expect(out.get(ACCOUNT)).toBe(-123.45);
  });

  it("a positive quantity keeps +123.45", async () => {
    const { db } = fakeDb([[logbookRow("123.45")], []]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(out.get(ACCOUNT)).toBe(123.45);
  });

  it("budget bookings after the opening move the signed balance", async () => {
    const { db } = fakeDb([
      [logbookRow("-123.45")],
      [
        {
          accountId: ACCOUNT,
          flow: "expense",
          amount: "12.34",
          splitRole: null,
          date: "2030-03-04",
        },
      ],
    ]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(out.get(ACCOUNT)).toBe(-135.79);
  });
});

/**
 * zhRtb1Q: an imported statement whose rows are all listed. Synthetic
 * Giro: opening 1.000,00 € on 2030-11-30, December rows after it.
 */
describe("loadCashWalletBalances: listed import rows move the balance (zhRtb1Q)", () => {
  const opening = {
    ...logbookRow("1000", "1000"),
    transactionDate: "2030-11-30",
  };
  const booking = (
    date: string,
    flow: "income" | "expense",
    amount: string,
    splitRole: string | null = null,
  ) => ({ accountId: ACCOUNT, flow, amount, splitRole, date });

  it("balance = opening + every listed row of the statement", async () => {
    const rows = [
      booking("2030-12-01", "expense", "45.10"),
      booking("2030-12-01", "income", "2500.00"),
      booking("2030-12-15", "expense", "799.99"),
      booking("2030-12-31", "expense", "0.01"),
    ];
    const { db } = fakeDb([[opening], rows]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    // 1000 − 45.10 + 2500 − 799.99 − 0.01
    expect(out.get(ACCOUNT)).toBe(2654.9);
    const closing = 2654.9;
    const parity = computeImportBalanceParity({
      closing,
      periodEnd: "2030-12-31",
      currency: "EUR",
      manualCash: true,
      westaraBalance: out.get(ACCOUNT),
      latestBookingDate: "2030-12-31",
      openingAsOf: "2030-11-30",
      createdRows: rows,
    });
    expect(parity.status).toBe("match");
    expect(
      statementCheckAfterSave({ status: "balanced", delta: 0 }, parity),
    ).toEqual({ status: "balanced", delta: 0 });
  });

  it("two rows on the same day, one negative one positive, both move it (VV Cash)", async () => {
    const { db } = fakeDb([
      [opening],
      [
        booking("2030-12-05", "expense", "60.00"),
        booking("2030-12-05", "income", "200.00"),
      ],
    ]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(out.get(ACCOUNT)).toBe(1140);
  });

  it("signs by flow, not by the stored sign", async () => {
    const { db } = fakeDb([
      [opening],
      [
        booking("2030-12-05", "expense", "-60.00"),
        booking("2030-12-05", "income", "-200.00"),
      ],
    ]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(out.get(ACCOUNT)).toBe(1140);
  });

  it("a row on the opening day stays outside the balance, and the check warns", async () => {
    // #407 rule kept: the snapshot already holds bookings up to its date.
    const rows = [
      booking("2030-11-30", "expense", "4.17"),
      booking("2030-12-02", "expense", "10.00"),
    ];
    const { db } = fakeDb([[opening], rows]);
    const out = await loadCashWalletBalances(db, ["user-synth"], [ACCOUNT]);
    expect(out.get(ACCOUNT)).toBe(990);
    const file = { status: "balanced" as const, delta: 0 };
    const input = {
      // The file counts both rows: 1000 − 4.17 − 10 (opening 1000 on 11-29).
      closing: 985.83,
      periodEnd: "2030-12-02",
      currency: "EUR",
      manualCash: true,
      westaraBalance: out.get(ACCOUNT),
      latestBookingDate: "2030-12-02",
      openingAsOf: "2030-11-30",
      createdRows: rows,
    };
    // Comparable: the #407 balance gap.
    expect(
      statementCheckAfterSave(file, computeImportBalanceParity(input)),
    ).toEqual({ status: "gap", delta: -4.17 });
    // Not comparable (a later booking on the account): still never "Stimmt".
    expect(
      statementCheckAfterSave(
        file,
        computeImportBalanceParity({
          ...input,
          latestBookingDate: "2031-01-03",
        }),
      ),
    ).toEqual({ status: "gap", delta: -4.17 });
  });
});
