/**
 * A Portemonnaie never goes below zero. The check lives in one place,
 * `assertDesignatedPortemonnaieNonNegative`, but it is called per write
 * path — a new path that lowers a wallet balance and forgets the call
 * silently breaks the rule. This guard pins the set of paths that must
 * check the floor.
 *
 * Source guard: the call sites are the invariant. The behaviour is covered
 * by budget-cash-floor.db.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * The files that can lower a manual cash balance. Each one has to call the
 * floor check inside the same transaction as the write.
 */
const FLOOR_GUARDED_FILES = [
  // Logbook rows: the wallet balance is the signed logbook.
  "lib/captain/reports/logbook-transactions-write.ts",
  // Budget bookings on a cash account.
  "lib/captain/budget/budget-transactions.ts",
  "lib/captain/budget/budget-transactions-bulk.ts",
  // The ATM slip: the unspent rest is written back to the tin.
  "lib/captain/budget/budget-cash-withdrawal.ts",
];

describe("Portemonnaie floor guard", () => {
  it.each(FLOOR_GUARDED_FILES)("%s checks the floor", (rel) => {
    const source = read(rel);
    expect(source).toContain("assertDesignatedPortemonnaieNonNegative");
  });

  it("the floor check itself is the one place that decides", () => {
    const source = read("lib/captain/budget/budget-cash-floor.ts");
    expect(source).toContain(
      "export async function assertDesignatedPortemonnaieNonNegative",
    );
    // The check reads the derived balance, not a stored one.
    expect(source).toContain("loadCashWalletBalances");
  });
});
