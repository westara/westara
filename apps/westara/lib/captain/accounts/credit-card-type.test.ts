import { describe, expect, it } from "vitest";
import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import { bankAisRemoteKindToCaptainType } from "@/lib/captain/bank-ais/bank-ais-shared";
import { bridgeAccountSummaryId } from "@/lib/captain/bridge/bridge-account-card-shared";
import { isEligibleCashTinAccount } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  cardLast4,
  looksLikeCreditCard,
  planReclassify,
} from "../../../../../scripts/reclassify-credit-cards-shared";

describe("credit_card account type", () => {
  it("maps AIS card kind to credit_card", () => {
    expect(bankAisRemoteKindToCaptainType("card")).toBe("credit_card");
    expect(bankAisRemoteKindToCaptainType("cash")).toBe("bank_cash");
  });
  it("is never cash or a Portemonnaie", () => {
    expect(isCashAccountType("credit_card")).toBe(false);
    expect(
      isEligibleCashTinAccount({
        id: "c",
        accountType: "credit_card",
        isActive: true,
      } as never),
    ).toBe(false);
  });
  it("summarises as card", () => {
    expect(
      bridgeAccountSummaryId({ accountType: "credit_card" } as never),
    ).toBe("card");
  });
});

describe("reclassify plan", () => {
  const base = {
    userId: "u1",
    householdId: "h",
    ibanLast4: null,
    aisRemoteKind: null,
    isWalletCandidate: false,
  };
  it("detects cards and duplicate pairs, counts wallets per member", () => {
    const plan = planReclassify([
      { ...base, id: "a", name: "Kreditkartenkonto · NB 6620" },
      { ...base, id: "b", name: "NB · Kreditkartenkonto · 6620" },
      { ...base, id: "w", name: "Portemonnaie", isWalletCandidate: true },
      {
        ...base,
        id: "x",
        userId: "u2",
        name: "Portemonnaie",
        isWalletCandidate: true,
      },
      {
        ...base,
        id: "y",
        userId: "u2",
        name: "Bargeld",
        isWalletCandidate: true,
      },
    ]);
    expect(plan.toCreditCard.sort()).toEqual(["a", "b"]);
    expect(plan.duplicateCardPairs).toBe(1);
    expect(plan.membersWithWallets).toEqual({ zero: 0, one: 1, many: 1 });
    expect(plan.flagPortemonnaie).toEqual(["w"]);
  });
  it("helpers", () => {
    expect(looksLikeCreditCard({ name: "Giro", aisRemoteKind: "card" })).toBe(
      true,
    );
    expect(
      looksLikeCreditCard({ name: "Girokonto", aisRemoteKind: null }),
    ).toBe(false);
    expect(cardLast4({ name: "x", ibanLast4: "DE..1234" })).toBe("1234");
  });
});
