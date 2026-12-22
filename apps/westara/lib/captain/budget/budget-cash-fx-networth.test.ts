import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  isFxCashWallet,
  withoutFxCashWalletRows,
} from "@/lib/captain/budget/budget-cash-fx-networth-shared";

describe("S4-c net worth / Konten total: non-EUR wallets out", () => {
  it("only manual non-EUR bank_cash counts as an fx wallet", () => {
    const base = {
      id: "a",
      accountType: "bank_cash",
      hasBankLink: false,
      isPortemonnaie: true,
    };
    expect(isFxCashWallet({ ...base, nativeCurrency: "CHF" })).toBe(true);
    // S0-1: a hand-kept CHF Sparkonto/Giro is not a wallet → stays counted.
    expect(
      isFxCashWallet({ ...base, isPortemonnaie: false, nativeCurrency: "CHF" }),
    ).toBe(false);
    expect(
      isFxCashWallet({
        ...base,
        isPortemonnaie: false,
        isLinkedWallet: true,
        nativeCurrency: "CHF",
      }),
    ).toBe(true);
    expect(isFxCashWallet({ ...base, nativeCurrency: "EUR" })).toBe(false);
    expect(isFxCashWallet({ ...base, nativeCurrency: null })).toBe(false);
    expect(
      isFxCashWallet({ ...base, nativeCurrency: "CHF", hasBankLink: true }),
    ).toBe(false);
    expect(
      isFxCashWallet({
        ...base,
        nativeCurrency: "CHF",
        connectionStatus: "connected",
      }),
    ).toBe(false);
    expect(
      isFxCashWallet({
        ...base,
        accountType: "brokerage",
        nativeCurrency: "CHF",
      }),
    ).toBe(false);
  });

  it("filter: flag off returns the same array; flag on drops only excluded ids", () => {
    const rows = [{ accountId: "eur" }, { accountId: "chf" }];
    expect(withoutFxCashWalletRows(rows, new Set(["chf"]), false)).toBe(rows);
    expect(withoutFxCashWalletRows(rows, new Set(["chf"]), true)).toEqual([
      { accountId: "eur" },
    ]);
  });

  it("bridge net worth, Konten ring and bar stats all read the wallet-aware rows", () => {
    const src = readFileSync(
      path.join(process.cwd(), "lib/captain/bridge/index.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/getFleetRowsForLedger\(/);
    expect(src.match(/getNetWorthFleetRows\(/g)).toHaveLength(3);
  });
});
