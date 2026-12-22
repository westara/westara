import { describe, expect, it } from "vitest";

import { cashDepositItems } from "@/lib/captain/budget/budget-cash-deposit-shared";

const base = {
  id: "d1",
  userId: "me",
  accountId: "giro",
  date: "2026-10-18",
  amount: 200,
  flow: "income",
  payee: "Bareinzahlung 200",
  bankPayee: null,
};
const banks = [
  { id: "giro", userId: "me", attribution: "mine" },
  { id: "partner-giro", userId: "partner", attribution: "mine" },
  { id: "joint-giro", userId: "me", attribution: "joint" },
];
const links = [
  { bankAccountId: "giro", walletAccountId: "w", applyFrom: "2026-10-01" },
];
const run = (bookings: (typeof base)[], hasWallet = true) =>
  cashDepositItems({
    bookings,
    banks,
    links,
    actorUserId: "me",
    hasWallet,
    today: "2026-10-18",
  });

describe("S4-b deposits (D2, D3, D6)", () => {
  it("Bareinzahlung 200 on my Giro → Offen deposit", () => {
    expect(run([base]).open).toEqual([
      {
        budgetTransactionId: "d1",
        date: "2026-10-18",
        amount: 200,
        bankAccountId: "giro",
      },
    ]);
  });
  it("the partner's Giro and a joint Giro are not offered to me", () => {
    expect(
      run([
        { ...base, id: "p", userId: "partner", accountId: "partner-giro" },
        { ...base, id: "j", accountId: "joint-giro" },
      ]).open,
    ).toEqual([]);
  });
  it("a credit before the cut-off is ignored", () => {
    expect(run([{ ...base, date: "2026-09-30" }]).open).toEqual([]);
  });
  it("salary or a debit never counts", () => {
    expect(
      run([
        { ...base, id: "s", payee: "Gehalt Oktober" },
        { ...base, id: "x", flow: "expense" },
      ]).open,
    ).toEqual([]);
  });
  it("no wallet: the deposit becomes the setup offer (90 days), not Offen", () => {
    const out = run([base, { ...base, id: "old", date: "2026-06-01" }], false);
    expect(out.open).toEqual([]);
    expect(out.noWalletOffer.map((item) => item.budgetTransactionId)).toEqual([
      "d1",
    ]);
  });
});
