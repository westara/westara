import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildCashOverview,
  type CashBookingRow,
  type CashWalletLink,
  cashAutoBookCandidates,
  cashLinkCutOff,
  cashShouldAutoBook,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { cashWithdrawalLogbookExternalRef } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";

const OWNER = "11111111-1111-4111-8111-111111111111";
const HH = "hh-1";
const GIRO = "giro-a";
const WALLET = "wallet-a";
/** Link rule created_at (Europe/Berlin day) = applyFrom. */
const CUT_OFF = "2026-10-15";

const link: CashWalletLink = {
  userId: OWNER,
  bankAccountId: GIRO,
  walletAccountId: WALLET,
  applyFrom: CUT_OFF,
};
const banks = [{ id: GIRO, userId: OWNER, householdId: HH, ownerLabel: "A" }];
const wallets = [
  {
    id: WALLET,
    userId: OWNER,
    householdId: HH,
    ownerLabel: "A",
    name: "Portemonnaie",
    balance: 220,
  },
];

function atm(
  id: string,
  date: string,
  extra: Partial<CashBookingRow> = {},
): CashBookingRow {
  return {
    id,
    userId: OWNER,
    accountId: GIRO,
    date,
    amount: 120,
    payee: "Geldautomat",
    bankPayee: "Bargeldauszahlung GA 1",
    flow: "expense",
    splitRole: null,
    category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    ...extra,
  };
}

function overviewOf(
  bookings: CashBookingRow[],
  amounts: number[],
  forwardOnlyCutOff = true,
) {
  return buildCashOverview({
    forwardOnlyCutOff,
    scope: { householdId: HH, userIds: [OWNER] },
    today: "2026-10-18",
    bookings,
    deposits: bookings.map((row, index) => ({
      externalRef: cashWithdrawalLogbookExternalRef(row.id),
      accountId: WALLET,
      amount: amounts[index] ?? 120,
    })),
    wallets,
    bankAccounts: banks,
    links: [link],
  });
}

describe("S2-e D6 forward-only cut-off", () => {
  it("the cut-off is the link rule's applyFrom day", () => {
    expect(cashLinkCutOff([link], GIRO)).toBe(CUT_OFF);
    expect(cashLinkCutOff([link], "other")).toBeNull();
  });

  it("a withdrawal one day before the rule created_at is not Offen", () => {
    const overview = overviewOf([atm("before", "2026-10-14")], [120]);
    expect(overview.open).toEqual([]);
    expect(overview.openTotal).toBe(0);
  });

  it("a withdrawal on the cut-off day is Offen", () => {
    const overview = overviewOf([atm("on", CUT_OFF)], [120]);
    expect(overview.open.map((row) => row.budgetTransactionId)).toEqual(["on"]);
  });
});

describe("S2-d auto-category books only open, unsplit withdrawals", () => {
  it("a partly split withdrawal is shown Offen but never auto-booked", () => {
    const overview = overviewOf(
      [
        atm("fresh", "2026-10-16"),
        atm("split", "2026-10-17", { splitRole: "identity" }),
      ],
      [120, 45],
    );
    expect(overview.open.map((row) => row.budgetTransactionId).sort()).toEqual([
      "fresh",
      "split",
    ]);
    expect(
      cashAutoBookCandidates(overview.open).map(
        (row) => row.budgetTransactionId,
      ),
    ).toEqual(["fresh"]);
  });
});

describe("S2-2 flag off = behaviour like main", () => {
  it("no D6 cut-off: an older slip with a deposit stays Offen as on main", () => {
    const overview = overviewOf([atm("before", "2026-10-14")], [120], false);
    expect(overview.open.map((row) => row.budgetTransactionId)).toEqual([
      "before",
    ]);
  });
});

describe("S2-d0 / D10 auto-category OFF, no rebooking at the flip", () => {
  it("the DB default is OFF for every user (no ON default in code)", () => {
    const schema = readFileSync(
      path.resolve(__dirname, "../../db/auth-schema.ts"),
      "utf8",
    );
    expect(schema).toMatch(
      /cashAutoCategory: boolean\("cash_auto_category"\)\.notNull\(\)\.default\(false\)/,
    );
  });

  it("flag on + setting OFF books 0 open withdrawals (count before = after)", () => {
    const overview = overviewOf(
      [atm("a", "2026-10-16"), atm("b", "2026-10-17")],
      [120, 80],
    );
    const before = overview.open.length;
    expect(
      cashShouldAutoBook({ autoCategory: false, open: overview.open }),
    ).toBe(false);
    expect(overview.open.length).toBe(before);
    expect(before).toBe(2);
  });

  it("booking starts only once the user turns the toggle on", () => {
    const overview = overviewOf([atm("a", "2026-10-16")], [120]);
    expect(
      cashShouldAutoBook({ autoCategory: true, open: overview.open }),
    ).toBe(true);
  });
});
