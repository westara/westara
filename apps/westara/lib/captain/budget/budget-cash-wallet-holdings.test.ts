/**
 * Wallet holdings refresh: symbol, drift rounding, and that every ledger
 * write names the helper. No database.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  formatWalletHoldingSum,
  walletCashSymbol,
  walletHoldingAccountHash,
  walletHoldingSumsDrift,
} from "@/lib/captain/budget/budget-cash-wallet-holdings";

const dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dir, "../../../../..");

function src(name: string): string {
  return readFileSync(path.join(dir, name), "utf8");
}

describe("wallet cash holding helpers", () => {
  it("uses the wallet currency, and EUR when the book has none", () => {
    expect(walletCashSymbol("chf")).toBe("CHF");
    expect(walletCashSymbol("  usd ")).toBe("USD");
    expect(walletCashSymbol(null)).toBe("EUR");
    expect(walletCashSymbol("")).toBe("EUR");
  });

  it("rounds drift to cents and hashes the account id", () => {
    expect(formatWalletHoldingSum(20)).toBe("20.00");
    expect(formatWalletHoldingSum(690)).toBe("690.00");
    expect(formatWalletHoldingSum(20.004)).toBe("20.00");
    expect(walletHoldingSumsDrift(20, 690)).toBe(true);
    expect(walletHoldingSumsDrift(20, 20)).toBe(false);
    expect(walletHoldingSumsDrift(20, 20.004)).toBe(false);
    const id = "11111111-1111-4111-8111-111111111111";
    const hash = walletHoldingAccountHash(id);
    expect(hash).toMatch(/^[0-9a-f]{12}$/);
    expect(hash).not.toContain(id);
    expect(walletHoldingAccountHash(id)).toBe(hash);
  });
});

describe("wallet ledger writes refresh holdings", () => {
  const callers = [
    "budget-cash-deposit.ts",
    "budget-cash-withdrawal.ts",
    "budget-cash-spend.ts",
    "budget-cash-wallet.ts",
    "budget-cash-portemonnaie-switch.ts",
  ];

  it.each(callers)("%s calls refreshWalletHoldingWithDb", (name) => {
    expect(src(name)).toContain("refreshWalletHoldingWithDb");
  });

  it("seed and seed undo call refreshWalletHoldingWithDb", () => {
    const seed = readFileSync(
      path.join(repoRoot, "apps/westara/lib/ops/portemonnaie-qa-seed.ts"),
      "utf8",
    );
    const matches = seed.match(/refreshWalletHoldingWithDb/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });

  it("split still syncs the tin, and the stack still goes through split", () => {
    const split = src("budget-split.ts");
    expect(split).toContain("syncCashWithdrawalTinBalance");
    expect(split).toContain("refreshSplitWalletHoldings");
    expect(src("budget-cash-wallet-holdings.ts")).toContain(
      "refreshWalletHoldingWithDb",
    );
    expect(src("budget-cash-split-stack.ts")).toContain(
      "splitBudgetTransaction",
    );
  });

  it("recompute is dry-run unless --apply, and refuses production", () => {
    const script = readFileSync(
      path.join(repoRoot, "scripts/recompute-wallet-holdings.ts"),
      "utf8",
    );
    expect(script).toContain('const apply = process.argv.includes("--apply")');
    expect(script).toContain("dry-run");
    expect(script).toContain("misty-silence");
    expect(script).toContain("WESTARA_WALLET_HOLDINGS_RECOMPUTE_PROD");
    const logs = script
      .split("\n")
      .filter((line) => line.includes("console.log"));
    expect(logs.join("\n")).not.toMatch(/userId|accountId/);
  });
});
