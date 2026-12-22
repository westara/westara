import { describe, expect, it } from "vitest";

import {
  buildCashOverview,
  type CashBookingRow,
  type CashWalletLink,
  cashAutoBookCandidates,
  cashSplitOpenAfter,
  cashSplitOutcome,
  cashSplitSavedRemainderCategory,
  cashSplitValidation,
  cashUndoDepositRefs,
  planCashWalletLink,
  planCashWalletUndo,
  portemonnaieReuseAccounts,
  resolveCashWalletDestination,
  selectFxCashWallets,
  topCashSplitCategories,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { cashWithdrawalLogbookExternalRef } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_CASH_SPENT_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  bookingCashActualsBook,
  bookingCashFleetRows,
} from "@/lib/captain/fleet/booking-cash-fleet-shared";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const HH = "hh-1";
const HH_OTHER = "hh-2";
const GIRO = "giro-a";
const GIRO_B = "giro-b";
const WALLET = "wallet-a";
const TODAY = "2026-10-15";

const link: CashWalletLink = {
  userId: OWNER_A,
  bankAccountId: GIRO,
  walletAccountId: WALLET,
  applyFrom: TODAY,
};

function atm(
  id: string,
  date: string,
  amount = 100,
  extra: Partial<CashBookingRow> = {},
): CashBookingRow {
  return {
    id,
    userId: OWNER_A,
    accountId: GIRO,
    date,
    amount,
    payee: "Sparkasse",
    bankPayee: "Bargeldauszahlung GA 12345678",
    flow: "expense",
    splitRole: null,
    category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    ...extra,
  };
}

const banks = [
  { id: GIRO, userId: OWNER_A, householdId: HH, ownerLabel: "Alex" },
  { id: GIRO_B, userId: OWNER_A, householdId: HH, ownerLabel: "Sam" },
];
const wallets = [
  {
    id: WALLET,
    userId: OWNER_A,
    householdId: HH,
    ownerLabel: "Alex",
    name: "Portemonnaie Alex",
    balance: 0,
  },
];

const ref = cashWithdrawalLogbookExternalRef;

describe("B1 forward-only wallet link", () => {
  it("never deposits an ATM booking dated before the link", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: WALLET,
        bankAccountId: GIRO,
        bookingDate: "2026-09-01",
        links: [link],
      }),
    ).toEqual({ kind: "blocked", reason: "before_apply_from" });
  });

  it("deposits a new ATM booking into the linked wallet", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "some-other-tin",
        bankAccountId: GIRO,
        bookingDate: TODAY,
        links: [link],
      }),
    ).toEqual({ kind: "linked", destinationAccountId: WALLET });
  });

  it("an old ATM booking leaves wallet saldo, open list and net worth unchanged", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [atm("old-1", "2026-09-01")],
      deposits: [],
      wallets,
      bankAccounts: banks,
      links: [link],
    });
    expect(overview.total).toBe(0);
    expect(overview.wallets[0]?.balance).toBe(0);
    expect(overview.open).toEqual([]);
    expect(overview.openTotal).toBe(0);
  });

  it("keeps legacy hand-made rules working", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO,
        bookingDate: "2026-01-01",
        links: [],
      }),
    ).toEqual({ kind: "legacy", destinationAccountId: "petty-cash" });
  });
});

describe("flagged tin from the repair day", () => {
  const repair = "2026-10-20";
  const tin = "cash-beetle";
  const revolutLink: CashWalletLink = {
    userId: OWNER_A,
    bankAccountId: GIRO,
    walletAccountId: "revolut-book",
    applyFrom: "2026-10-16",
  };

  it("keeps the bank-book link before the repair day", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO,
        bookingDate: "2026-10-18",
        links: [revolutLink],
        tinAccountId: tin,
        tinApplyFrom: repair,
      }),
    ).toEqual({ kind: "linked", destinationAccountId: "revolut-book" });
  });

  it("sends a withdrawal on the repair day to the tin", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO,
        bookingDate: repair,
        links: [revolutLink],
        tinAccountId: tin,
        tinApplyFrom: repair,
      }),
    ).toEqual({ kind: "linked", destinationAccountId: tin });
  });

  it("keeps the rule destination before the repair day when the giro has no link", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO_B,
        bookingDate: "2026-10-18",
        links: [revolutLink],
        tinAccountId: tin,
        tinApplyFrom: repair,
      }),
    ).toEqual({ kind: "legacy", destinationAccountId: "petty-cash" });
  });

  it("sends an unlinked giro to the tin from the repair day", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO_B,
        bookingDate: repair,
        links: [revolutLink],
        tinAccountId: tin,
        tinApplyFrom: repair,
      }),
    ).toEqual({ kind: "linked", destinationAccountId: tin });
  });

  it("keeps a legacy petty-cash rule when there is no tin", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: "petty-cash",
        bankAccountId: GIRO_B,
        bookingDate: repair,
        links: [],
      }),
    ).toEqual({ kind: "legacy", destinationAccountId: "petty-cash" });
  });
});

describe("B2 no double count", () => {
  it("100 withdrawal with a 41.50 leg: -41.50 spend, wallet 58.50", () => {
    const outcome = cashSplitOutcome(100, [
      { amount: 41.5, category: "Groceries" },
      { amount: 58.5, category: BUDGET_ACCOUNT_TRANSFER_CATEGORY },
    ]);
    expect(outcome.budgetSpend).toBe(-41.5);
    expect(outcome.walletBalance).toBe(58.5);
    // Net worth moves only by what was really spent, never twice.
    expect(outcome.netWorthDelta).toBe(-41.5);
  });

  it("the withdrawal alone does not change net worth", () => {
    const outcome = cashSplitOutcome(100, []);
    expect(outcome.budgetSpend).toBe(-0);
    expect(outcome.walletBalance).toBe(100);
    expect(outcome.netWorthDelta).toBe(0);
  });

  it("a split remainder in the wallet stays open (auto-category OFF)", () => {
    const fresh = atm("new-1", TODAY);
    const split = atm("new-2", TODAY, 100, { splitRole: "identity" });
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [fresh, split],
      deposits: [
        {
          externalRef: cashWithdrawalLogbookExternalRef("new-1"),
          accountId: WALLET,
          amount: 100,
        },
        {
          externalRef: cashWithdrawalLogbookExternalRef("new-2"),
          accountId: WALLET,
          amount: 58.5,
        },
      ],
      wallets: [
        { ...(wallets[0] as (typeof wallets)[number]), balance: 158.5 },
      ],
      bankAccounts: banks,
      links: [link],
    });
    expect(overview.open.map((row) => row.budgetTransactionId).sort()).toEqual([
      "new-1",
      "new-2",
    ]);
    expect(overview.openTotal).toBe(158.5);
    expect(overview.total).toBe(158.5);
  });

  it("a split slip with nothing left in the wallet is not open", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [atm("new-3", TODAY, 120, { splitRole: "identity" })],
      deposits: [],
      wallets,
      bankAccounts: banks,
      links: [link],
    });
    expect(overview.open).toEqual([]);
    expect(overview.openTotal).toBe(0);
  });
});

describe("B3 owner + household scope", () => {
  it("reuses this member's wallet even when the owner label differs", () => {
    expect(
      planCashWalletLink({ bank: banks[0] as (typeof banks)[number], wallets }),
    ).toEqual({ kind: "link", walletAccountId: WALLET });
    expect(
      planCashWalletLink({ bank: banks[1] as (typeof banks)[number], wallets }),
    ).toEqual({ kind: "link", walletAccountId: WALLET });
    expect(
      planCashWalletLink({
        bank: {
          id: "giro-other",
          userId: OTHER,
          householdId: HH,
          ownerLabel: "Sam",
        },
        wallets,
      }),
    ).toEqual({ kind: "create", ownerLabel: "Sam" });
  });

  it("reuses a flagged wallet or an existing link, not a Giro or open banking", () => {
    const bargeld = {
      id: "linked-tin",
      userId: OWNER_A,
      householdId: HH,
      ownerLabel: "Alex",
      name: "Bargeld",
      isPortemonnaie: false,
    };
    const plain = { ...bargeld, id: "plain" };
    const giro = {
      ...bargeld,
      id: "giro-book",
      name: "Giro Nord",
      isPortemonnaie: true,
    };
    const openBanking = {
      ...bargeld,
      id: "ais",
      name: "Bargeld",
      isPortemonnaie: true,
      hasBankLink: true,
    };
    const flagged = { ...bargeld, id: "flagged", isPortemonnaie: true };
    const chf = {
      ...bargeld,
      id: "chf",
      name: "QA Portemonnaie CHF (synthetisch)",
      isPortemonnaie: true,
      nativeCurrency: "CHF",
    };
    expect(
      portemonnaieReuseAccounts(
        [plain, bargeld, giro, openBanking, flagged, chf],
        new Set(["linked-tin"]),
      ).map((row) => row.id),
    ).toEqual(["linked-tin", "flagged"]);
  });

  it("a managed wallet never takes slips from an unlinked bank account", () => {
    expect(
      resolveCashWalletDestination({
        ruleDestinationId: WALLET,
        bankAccountId: GIRO_B,
        bookingDate: TODAY,
        links: [link],
      }),
    ).toEqual({ kind: "blocked", reason: "unlinked_bank_account" });
  });

  it("another household's wallets, slips and links stay invisible", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH_OTHER, userIds: [OTHER] },
      today: TODAY,
      bookings: [atm("new-1", TODAY)],
      deposits: [
        {
          externalRef: cashWithdrawalLogbookExternalRef("new-1"),
          accountId: WALLET,
          amount: 100,
        },
      ],
      wallets,
      bankAccounts: banks,
      links: [link],
    });
    expect(overview.wallets).toEqual([]);
    expect(overview.open).toEqual([]);
    expect(overview.setup).toEqual([]);
  });

  it("same member but a foreign household id is filtered out", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [atm("x", TODAY)],
      deposits: [],
      wallets: [],
      bankAccounts: [
        { ...(banks[0] as (typeof banks)[number]), householdId: HH_OTHER },
      ],
      links: [],
    });
    expect(overview.setup).toEqual([]);
  });

  it("offers setup for recent ATM slips when there is no wallet", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [
        atm("a", "2026-10-01"),
        atm("b", "2026-10-10"),
        atm("too-old", "2026-01-01"),
      ],
      deposits: [],
      wallets: [],
      bankAccounts: banks,
      links: [],
    });
    expect(overview.setup).toEqual([
      { bankAccountId: GIRO, ownerLabel: "Alex", count: 2 },
    ]);
  });
});

describe("S4-c dimmed non-EUR wallets", () => {
  const eur = {
    ...(wallets[0] as (typeof wallets)[number]),
    balance: 10,
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    isPortemonnaie: true,
    hasBankLink: false,
    isActive: true,
  };
  const linkedChf = {
    ...eur,
    id: "chf-linked",
    name: "Franken",
    balance: 20,
    nativeCurrency: "CHF",
    isPortemonnaie: false,
  };
  const unlinkedChf = {
    ...linkedChf,
    id: "chf-flag",
    name: "Portemonnaie CHF",
    isPortemonnaie: true,
  };
  const sparkonto = {
    ...linkedChf,
    id: "chf-spark",
    name: "Sparkonto CHF",
    isPortemonnaie: false,
    balance: 500,
  };

  it("keeps linked and unlinked non-EUR wallets out of the total", () => {
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [],
      deposits: [],
      wallets: [linkedChf, eur],
      bankAccounts: banks,
      links: [
        link,
        {
          userId: OWNER_A,
          bankAccountId: GIRO_B,
          walletAccountId: "chf-linked",
          applyFrom: TODAY,
        },
      ],
      cashAccounts: [unlinkedChf, sparkonto],
    });
    expect(overview.wallets.map((row) => row.id)).toEqual([WALLET]);
    expect(overview.total).toBe(10);
    expect(
      selectFxCashWallets([
        { ...linkedChf, isLinkedWallet: true },
        { ...unlinkedChf, isLinkedWallet: false },
        { ...sparkonto, isLinkedWallet: false },
        { ...eur, isLinkedWallet: false },
      ]).map((row) => [row.id, row.currency, row.balance]),
    ).toEqual([
      ["chf-linked", "CHF", 20],
      ["chf-flag", "CHF", 20],
    ]);
  });
});

describe("Alle Offen is the actor's slips only", () => {
  const partner = "33333333-3333-4333-8333-333333333333";
  const partnerWallet = "wallet-p";
  const partnerGiro = "giro-p";

  function both(openActorUserId?: string) {
    return buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A, partner] },
      today: TODAY,
      ...(openActorUserId ? { openActorUserId } : {}),
      bookings: [
        atm("mine", TODAY, 80),
        atm("theirs", TODAY, 40, {
          userId: partner,
          accountId: partnerGiro,
        }),
      ],
      deposits: [
        { externalRef: ref("mine"), accountId: WALLET, amount: 80 },
        { externalRef: ref("theirs"), accountId: partnerWallet, amount: 40 },
      ],
      wallets: [
        ...(wallets as (typeof wallets)[number][]),
        {
          id: partnerWallet,
          userId: partner,
          householdId: HH,
          ownerLabel: "Sam",
          name: "Portemonnaie Sam",
          balance: 40,
        },
      ],
      bankAccounts: [
        ...(banks as (typeof banks)[number][]),
        {
          id: partnerGiro,
          userId: partner,
          householdId: HH,
          ownerLabel: "Sam",
        },
      ],
      links: [
        link,
        {
          userId: partner,
          bankAccountId: partnerGiro,
          walletAccountId: partnerWallet,
          applyFrom: TODAY,
        },
      ],
    });
  }

  it("drops the other member's slip and recomputes openTotal", () => {
    const filtered = both(OWNER_A);
    expect(filtered.open.map((row) => row.budgetTransactionId)).toEqual([
      "mine",
    ]);
    expect(filtered.openTotal).toBe(80);
    const scoped = both();
    expect(scoped.open.map((row) => row.budgetTransactionId).sort()).toEqual([
      "mine",
      "theirs",
    ]);
    expect(scoped.openTotal).toBe(120);
  });
});

describe("cashSplitSavedRemainderCategory", () => {
  it("is cash spent for auto-rest or auto-category, else the transfer", () => {
    expect(
      cashSplitSavedRemainderCategory({
        autoRest: true,
        autoCategory: false,
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(BUDGET_CASH_SPENT_CATEGORY);
    expect(
      cashSplitSavedRemainderCategory({
        autoCategory: true,
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(BUDGET_CASH_SPENT_CATEGORY);
    expect(
      cashSplitSavedRemainderCategory({
        autoCategory: false,
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
  });
});

describe("undo", () => {
  it("removes only the link's deposits dated on or after applyFrom", () => {
    const refs = cashUndoDepositRefs({
      link,
      deposits: [
        { externalRef: ref("n1"), accountId: WALLET, amount: 100 },
        { externalRef: ref("old"), accountId: WALLET, amount: 40 },
        { externalRef: ref("o1"), accountId: WALLET, amount: 20 },
        { externalRef: ref("n2"), accountId: "other-wallet", amount: 50 },
        { externalRef: "manual-1", accountId: WALLET, amount: 5 },
      ],
      bookingById: new Map([
        ["n1", { accountId: GIRO, date: TODAY }],
        ["old", { accountId: GIRO, date: "2026-09-30" }],
        ["o1", { accountId: GIRO_B, date: TODAY }],
        ["n2", { accountId: GIRO, date: TODAY }],
      ]),
    });
    expect(refs).toEqual([ref("n1")]);
  });

  it("never deletes a wallet the link did not create", () => {
    const plan = planCashWalletUndo({
      link: { ...link, walletCreated: false, createdRuleIds: [] },
      rules: [],
    });
    expect(plan.deleteWalletAccountId).toBeNull();
  });

  it("deletes the wallet only when the link created it", () => {
    const plan = planCashWalletUndo({
      link: { ...link, walletCreated: true, createdRuleIds: [] },
      rules: [],
    });
    expect(plan.deleteWalletAccountId).toBe(WALLET);
  });

  it("keeps hand-made rules, even ones pointing at the wallet", () => {
    const plan = planCashWalletUndo({
      link: { ...link, walletCreated: false, createdRuleIds: ["r-made"] },
      rules: [
        { id: "r-made", destinationAccountId: WALLET },
        { id: "r-hand", destinationAccountId: WALLET },
        { id: "r-other", destinationAccountId: "petty-cash" },
      ],
    });
    expect(plan.deleteRuleIds).toEqual(["r-made"]);
  });

  it("keeps a stored rule that was re-pointed elsewhere", () => {
    const plan = planCashWalletUndo({
      link: { ...link, walletCreated: false, createdRuleIds: ["r-made"] },
      rules: [{ id: "r-made", destinationAccountId: "petty-cash" }],
    });
    expect(plan.deleteRuleIds).toEqual([]);
  });
});

describe("B2 cross-view consistency", () => {
  it("card, fleet and budget agree after a 41.50 split of 100", () => {
    const outcome = cashSplitOutcome(100, [
      { amount: 41.5, category: "Groceries" },
      { amount: 58.5, category: BUDGET_ACCOUNT_TRANSFER_CATEGORY },
    ]);
    // Übersicht card: wallet saldo = deposit kept by syncCashWithdrawalTinBalance.
    const overview = buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      bookings: [atm("w1", TODAY, 100, { splitRole: "identity" })],
      deposits: [
        {
          externalRef: ref("w1"),
          accountId: WALLET,
          amount: outcome.walletBalance,
        },
      ],
      wallets: [
        {
          ...(wallets[0] as (typeof wallets)[number]),
          balance: outcome.walletBalance,
        },
      ],
      bankAccounts: banks,
      links: [link],
    });
    // Anlagen/Fleet: the wallet holds the deposit, so no second booking-cash row.
    const fleet = bookingCashFleetRows(
      [
        {
          id: WALLET,
          name: "Portemonnaie Alex",
          ownerLabel: "Alex",
          accountType: "bank_cash",
          nativeCurrency: "EUR",
          connectionStatus: "manual",
          hasBankLink: false,
          actualsNet: 0,
          actualsCount: 0,
          lastActualsDate: null,
        },
      ],
      new Set([WALLET]),
    );
    // Budget: legs count, the identity is excluded from the cash book.
    const book = bookingCashActualsBook([
      { flow: "expense", amount: 100, splitRole: "identity" },
      { flow: "expense", amount: 41.5, splitRole: "leg" },
      { flow: "expense", amount: 58.5, splitRole: "leg" },
    ]);
    expect(overview.total).toBe(58.5);
    // Remainder still in the wallet stays Offen (auto-category OFF path).
    expect(overview.open.map((row) => row.amount)).toEqual([58.5]);
    expect(fleet).toEqual([]);
    expect(book.net).toBe(-100);
    expect(outcome.budgetSpend).toBe(-41.5);
    expect(outcome.bankDelta + overview.total).toBe(outcome.netWorthDelta);
  });
});

describe("S4 autoRest: cash_spent stays Offen, the deposit does not", () => {
  function booked(input: {
    autoRestOpen: boolean;
    deposit?: number;
    legs: { category: string; amount: number }[];
  }) {
    const identity = atm("slip", TODAY, 120, { splitRole: "identity" });
    const legs = input.legs.map((leg, index) =>
      atm(`leg-${index}`, TODAY, leg.amount, {
        splitRole: "leg",
        splitParentId: "slip",
        category: leg.category,
      }),
    );
    return buildCashOverview({
      scope: { householdId: HH, userIds: [OWNER_A] },
      today: TODAY,
      forwardOnlyCutOff: true,
      autoRestOpen: input.autoRestOpen,
      bookings: [identity, ...legs],
      deposits:
        input.deposit == null
          ? []
          : [
              {
                externalRef: ref("slip"),
                accountId: WALLET,
                amount: input.deposit,
              },
            ],
      wallets: [
        {
          ...(wallets[0] as (typeof wallets)[number]),
          balance: input.deposit ?? 0,
        },
      ],
      bankAccounts: banks,
      links: [link],
    });
  }

  it("a pure auto-book is one optional Offen row and is not booked again", () => {
    const overview = booked({
      autoRestOpen: true,
      legs: [{ category: BUDGET_CASH_SPENT_CATEGORY, amount: 120 }],
    });
    expect(overview.openTotal).toBe(120);
    expect(overview.open).toEqual([
      expect.objectContaining({
        budgetTransactionId: "slip",
        amount: 120,
        autoRest: true,
        existingParts: [],
      }),
    ]);
    expect(overview.total).toBe(0);
    expect(cashAutoBookCandidates(overview.open)).toEqual([]);
  });

  it("a hand split keeps only the cash_spent rest Offen", () => {
    const overview = booked({
      autoRestOpen: true,
      legs: [
        { category: "Groceries", amount: 75 },
        { category: BUDGET_CASH_SPENT_CATEGORY, amount: 45 },
      ],
    });
    expect(overview.openTotal).toBe(45);
    expect(overview.open).toEqual([
      expect.objectContaining({
        amount: 45,
        autoRest: true,
        existingParts: [{ amount: 75, category: "Groceries", notes: null }],
      }),
    ]);
    expect(cashAutoBookCandidates(overview.open)).toEqual([]);
  });

  it("a leftover deposit is not added on top of the cash_spent rest", () => {
    const overview = booked({
      autoRestOpen: true,
      deposit: 45,
      legs: [
        { category: "Groceries", amount: 75 },
        { category: BUDGET_CASH_SPENT_CATEGORY, amount: 45 },
      ],
    });
    expect(overview.open).toHaveLength(1);
    expect(overview.openTotal).toBe(45);
    expect(overview.open[0]?.autoRest).toBe(true);
  });

  it("without autoRest the closed cash_spent booking is not Offen", () => {
    const overview = booked({
      autoRestOpen: false,
      legs: [{ category: BUDGET_CASH_SPENT_CATEGORY, amount: 120 }],
    });
    expect(overview.open).toEqual([]);
    expect(overview.openTotal).toBe(0);
  });
});

describe("quick split", () => {
  it("open line and validation", () => {
    expect(cashSplitOpenAfter(100, [41.5])).toBe(58.5);
    expect(cashSplitOpenAfter(100, [120])).toBe(0);
    expect(cashSplitValidation(null, 58.5)).toBe("empty");
    expect(cashSplitValidation(60, 58.5)).toBe("overOpen");
    expect(cashSplitValidation(58.5, 58.5)).toBeNull();
  });

  it("suggests the top 3 own categories, transfers excluded", () => {
    expect(
      topCashSplitCategories([
        { category: "Groceries", date: "2026-10-01" },
        { category: "Groceries", date: "2026-10-02" },
        { category: "Restaurants", date: "2026-10-03" },
        { category: "Transport", date: "2026-09-01" },
        { category: "Gifts", date: "2026-10-04" },
        { category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, date: "2026-10-05" },
        { category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, date: "2026-10-06" },
        { category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, date: "2026-10-07" },
      ]),
    ).toEqual(["Groceries", "Gifts", "Restaurants"]);
  });
});
