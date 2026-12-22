import { describe, expect, it } from "vitest";

import {
  CASH_DEPOSIT_NEEDLES,
  cashDepositNeedle,
  cashWithdrawalClusterNeedle,
  isCashDepositCandidate,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";

describe("D2 deposit words (whole words, ATM-rule fold)", () => {
  it.each([
    ["Bareinzahlung 200", "bareinzahlung"],
    ["BARGELDEINZAHLUNG Filiale 12", "bargeldeinzahlung"],
    ["Bargeld-Einzahlung", "bargeldeinzahlung"],
    ["Einzahlung Automat", "einzahlung"],
    ["CASH DEPOSIT 4711", "cash deposit"],
  ])("%s → %s", (text, needle) => {
    expect(cashDepositNeedle(text)).toBe(needle);
  });

  it.each([
    "Einzahlungsbeleg Versicherung",
    "Rückeinzahlungen",
    "Gutschrift Gehalt",
    "cashdeposit",
    "",
  ])("no match: %s", (text) => {
    expect(cashDepositNeedle(text)).toBeNull();
  });

  it("deposit words never hit the withdrawal side of the ATM rule", () => {
    for (const word of [...CASH_DEPOSIT_NEEDLES, "Bargeld-Einzahlung"]) {
      expect(cashWithdrawalClusterNeedle(word)).toBeNull();
    }
  });

  const base = {
    flow: "income",
    text: "Bareinzahlung 200",
    accountOwnerUserId: "me",
    viewerUserId: "me",
    date: "2026-10-18",
    cutOff: "2026-10-01",
  };
  it("S4-b: own Giro credit after cut-off qualifies", () => {
    expect(isCashDepositCandidate(base)).toBe(true);
  });
  it("S4-b: partner Giro / joint Giro / before cut-off / debit do not", () => {
    expect(
      isCashDepositCandidate({ ...base, accountOwnerUserId: "partner" }),
    ).toBe(false);
    expect(isCashDepositCandidate({ ...base, accountOwnerUserId: null })).toBe(
      false,
    );
    expect(isCashDepositCandidate({ ...base, date: "2026-09-30" })).toBe(false);
    expect(isCashDepositCandidate({ ...base, cutOff: null })).toBe(false);
    expect(isCashDepositCandidate({ ...base, flow: "expense" })).toBe(false);
  });
});
