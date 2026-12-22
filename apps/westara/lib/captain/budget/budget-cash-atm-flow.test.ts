/**
 * ATM withdrawal end to end on the pure path: bank slip → wallet deposit →
 * open on the Bargeld card → split. Synthetic captain only.
 */
import { describe, expect, it } from "vitest";

import { bridgeCashCardVariant } from "@/components/captain/bridge/bridge-cash-card";
import {
  buildCashOverview,
  type CashBookingRow,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { cashWithdrawalLogbookExternalRef } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { logbookRowIsCashAccountActivity } from "@/lib/captain/reports/logbook-row-shared";

const OWNER = "11111111-1111-4111-8111-111111111111";
const HH = "hh-1";
const GIRO = "giro-a";
const WALLET = "wallet-1";
const TODAY = "2026-10-15";
const scope = { householdId: HH, userIds: [OWNER] };

function slip(extra: Partial<CashBookingRow> = {}): CashBookingRow {
  return {
    id: "atm-1",
    userId: OWNER,
    accountId: GIRO,
    date: "2026-10-12",
    amount: 120,
    payee: "Sparkasse",
    bankPayee: "Bargeldauszahlung GA 12345678",
    flow: "expense",
    splitRole: null,
    category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    ...extra,
  };
}

const bank = { id: GIRO, userId: OWNER, householdId: HH, ownerLabel: null };
const wallet = {
  id: WALLET,
  userId: OWNER,
  householdId: HH,
  ownerLabel: null,
  name: "QA Portemonnaie",
  balance: 170,
};

function linked(bookings: CashBookingRow[], deposited: boolean) {
  return {
    ...buildCashOverview({
      scope,
      today: TODAY,
      bookings,
      deposits: deposited
        ? [
            {
              externalRef: cashWithdrawalLogbookExternalRef("atm-1"),
              accountId: WALLET,
              amount: 120,
            },
          ]
        : [],
      wallets: [wallet],
      bankAccounts: [bank],
      links: [
        {
          id: "link-1",
          userId: OWNER,
          bankAccountId: GIRO,
          walletAccountId: WALLET,
          applyFrom: "2026-10-01",
        },
      ],
    }),
    suggestions: [],
  };
}

describe("ATM withdrawal → Bargeld", () => {
  it("a deposited slip is open on the card with its amount", () => {
    const view = linked([slip()], true);
    expect(view.open).toHaveLength(1);
    expect(view.open[0]).toMatchObject({
      amount: 120,
      date: "2026-10-12",
      walletAccountId: WALLET,
    });
    expect(view.setup).toEqual([]);
    expect(bridgeCashCardVariant(view)).toBe("open");
  });

  it("a split slip with cash left in the wallet stays open", () => {
    const view = linked([slip({ splitRole: "identity" })], true);
    expect(view.open).toHaveLength(1);
    expect(bridgeCashCardVariant(view)).toBe("open");
  });

  it("is a bank-to-wallet transfer, not a budget expense", () => {
    expect(isBudgetAccountTransferCategory(slip().category ?? "")).toBe(true);
  });

  it("the wallet deposit never counts as a depot trade", () => {
    expect(
      logbookRowIsCashAccountActivity({
        accountType: "bank_cash",
        externalRef: cashWithdrawalLogbookExternalRef("atm-1"),
      }),
    ).toBe(true);
  });

  it("manual wallet + unlinked bank slip: offer to link stays visible", () => {
    const view = {
      ...buildCashOverview({
        scope,
        today: TODAY,
        bookings: [slip()],
        deposits: [],
        wallets: [],
        bankAccounts: [bank],
        links: [],
        cashAccounts: [
          {
            ...wallet,
            accountType: "bank_cash",
            isActive: true,
            connectionStatus: null,
            nativeCurrency: "EUR",
            hasBankLink: false,
            isPortemonnaie: true,
          },
        ],
      }),
      suggestions: [],
    };
    expect(view.wallets).toHaveLength(1);
    expect(view.setup).toEqual([
      { bankAccountId: GIRO, ownerLabel: null, count: 1 },
    ]);
    // The slip is already open on the owner's single wallet:
    // the open split wins on screen, the link offer stays in the model.
    expect(view.open).toHaveLength(1);
    expect(bridgeCashCardVariant(view)).toBe("open");
  });
});
