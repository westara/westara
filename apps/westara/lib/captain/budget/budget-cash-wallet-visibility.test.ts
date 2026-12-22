import { describe, expect, it } from "vitest";

import { cashTinChoices } from "@/lib/captain/budget/budget-cash-members-shared";
import {
  buildCashOverview,
  type CashBookingRow,
  type CashCandidateAccount,
  cashWalletForAtmSlip,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";

const OWNER = "11111111-1111-4111-8111-111111111111";
const HH = "hh-1";
const GIRO = "giro-a";
const TODAY = "2026-10-15";
const scope = { householdId: HH, userIds: [OWNER] };

function cash(extra: Partial<CashCandidateAccount> = {}): CashCandidateAccount {
  return {
    id: "cash-1",
    userId: OWNER,
    householdId: HH,
    ownerLabel: null,
    name: "Test Portemonnaie",
    balance: 50,
    accountType: "bank_cash",
    isActive: true,
    connectionStatus: null,
    nativeCurrency: "EUR",
    hasBankLink: false,
    isPortemonnaie: true,
    ...extra,
  };
}

function atm(id: string): CashBookingRow {
  return {
    id,
    userId: OWNER,
    accountId: GIRO,
    date: TODAY,
    amount: 100,
    payee: "Sparkasse",
    bankPayee: "Bargeldauszahlung GA 12345678",
    flow: "expense",
    splitRole: null,
    category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  };
}

function overview(
  cashAccounts: CashCandidateAccount[],
  bookings: CashBookingRow[] = [],
) {
  return buildCashOverview({
    scope,
    today: TODAY,
    bookings,
    deposits: [],
    wallets: [],
    bankAccounts: [
      { id: GIRO, userId: OWNER, householdId: HH, ownerLabel: null },
    ],
    links: [],
    cashAccounts,
  });
}

describe("Bargeld card visibility", () => {
  it("lists an eligible unlinked bank_cash account with its balance", () => {
    const result = overview([cash()]);
    expect(result.wallets).toEqual([
      {
        id: "cash-1",
        userId: OWNER,
        name: "Test Portemonnaie",
        ownerLabel: null,
        balance: 50,
        isPortemonnaie: true,
      },
    ]);
    expect(result.total).toBe(50);
    expect(result.setup).toEqual([]);
  });

  it("no eligible account and no ATM slip: card stays hidden", () => {
    const result = overview([]);
    expect(result.wallets).toEqual([]);
    expect(result.setup).toEqual([]);
    expect(result.recentAtm).toBe(false);
  });

  it("an ATM slip older than the lookback keeps the card hidden", () => {
    const old = { ...atm("old"), date: "2026-01-01" };
    expect(overview([], [old]).recentAtm).toBe(false);
  });

  it("recent ATM slip without an eligible account: CTA data present", () => {
    const result = overview([], [atm("a")]);
    expect(result.wallets).toEqual([]);
    expect(result.recentAtm).toBe(true);
  });

  it("bank-linked, connected or ATM host accounts never count", () => {
    expect(overview([cash({ hasBankLink: true })]).wallets).toEqual([]);
    expect(overview([cash({ connectionStatus: "connected" })]).wallets).toEqual(
      [],
    );
    const host = cash({ id: GIRO });
    const hosted = overview([host], [atm("a")]);
    expect(hosted.wallets).toEqual([]);
    expect(hosted.promotable).toEqual([]);
  });

  it("inactive, non-EUR or non-cash accounts never count", () => {
    expect(overview([cash({ isActive: false })]).wallets).toEqual([]);
    expect(overview([cash({ nativeCurrency: "USD" })]).wallets).toEqual([]);
    expect(overview([cash({ accountType: "bank_giro" })]).wallets).toEqual([]);
  });

  it("another member's cash account stays out of scope", () => {
    expect(
      overview([cash({ userId: "22222222-2222-4222-8222-222222222222" })])
        .wallets,
    ).toEqual([]);
  });

  it("an ordinary Bargeld book is not a card until it is the Portemonnaie", () => {
    expect(
      overview([cash({ name: "Bargeld", isPortemonnaie: false })]).wallets,
    ).toEqual([]);
    expect(
      overview([
        cash({ name: "Bargeld", isPortemonnaie: false }),
      ]).promotable.map((row) => row.name),
    ).toEqual(["Bargeld"]);
  });

  it("a Giro link and a flagged tin both stay listed, and the stand is the flag", () => {
    const linked = cash({
      id: "altes",
      name: "Altes Leder",
      balance: 1.32,
      isPortemonnaie: false,
    });
    const flagged = cash({
      id: "leder",
      name: "Leder 2",
      balance: 0,
      isPortemonnaie: true,
    });
    const result = buildCashOverview({
      scope,
      today: TODAY,
      bookings: [],
      deposits: [],
      wallets: [linked],
      bankAccounts: [
        { id: GIRO, userId: OWNER, householdId: HH, ownerLabel: null },
      ],
      links: [
        {
          bankAccountId: GIRO,
          walletAccountId: "altes",
          applyFrom: "2026-10-16",
        },
      ],
      cashAccounts: [linked, flagged],
    });
    expect(result.wallets.map((row) => row.id)).toEqual(["altes", "leder"]);
    expect(result.wallets.map((row) => row.isPortemonnaie === true)).toEqual([
      false,
      true,
    ]);
    expect(result.total).toBe(0);
    expect(result.promotable).toEqual([]);
  });

  it("a manual book the captain spends from stays a switch choice after an atm row", () => {
    const flagged = cash({
      id: "leder",
      name: "Flagged tin",
      balance: 0,
      isPortemonnaie: true,
    });
    const former = cash({
      id: "altes",
      name: "Former tin",
      balance: 1.32,
      isPortemonnaie: false,
    });
    const result = buildCashOverview({
      scope,
      today: TODAY,
      bookings: [
        {
          ...atm("slip"),
          accountId: "altes",
          payee: "atm",
          bankPayee: null,
        },
        {
          ...atm("shop"),
          accountId: "altes",
          payee: "Market",
          bankPayee: null,
          category: "Groceries",
        },
      ],
      deposits: [],
      wallets: [flagged],
      bankAccounts: [
        { id: GIRO, userId: OWNER, householdId: HH, ownerLabel: null },
      ],
      links: [
        {
          bankAccountId: GIRO,
          walletAccountId: "leder",
          applyFrom: "2026-10-21",
        },
      ],
      cashAccounts: [former],
    });
    expect(result.wallets.map((row) => row.id)).toEqual(["leder"]);
    expect(result.total).toBe(0);
    expect(result.promotable.map((row) => row.id)).toEqual(["altes"]);
    expect(
      cashTinChoices(result.wallets, result.promotable, OWNER).map(
        (row) => row.name,
      ),
    ).toEqual(["Flagged tin", "Former tin"]);
  });

  it("a manual book whose only expense is an ATM slip stays out of the switch list", () => {
    const source = cash({
      id: "bare",
      name: "Bare",
      isPortemonnaie: false,
    });
    const result = overview(
      [source],
      [{ ...atm("only"), accountId: "bare", payee: "atm", bankPayee: null }],
    );
    expect(result.wallets).toEqual([]);
    expect(result.promotable).toEqual([]);
  });

  it("a Giro title is neither a card nor a promotable Bargeld account", () => {
    const giro = cash({ name: "Giro Nord", isPortemonnaie: true });
    const result = overview([giro]);
    expect(result.wallets).toEqual([]);
    expect(result.promotable).toEqual([]);
  });

  it("open banking is not a Portemonnaie even when the flag is set", () => {
    expect(overview([cash({ hasBankLink: true })]).wallets).toEqual([]);
    expect(overview([cash({ connectionStatus: "connected" })]).wallets).toEqual(
      [],
    );
  });

  it("prod shape: manual 'Cash (Giro / on hand)' 50 € shows without ATM", () => {
    const result = overview([
      cash({
        name: "Cash (Giro / on hand)",
        connectionStatus: "manual",
        nativeCurrency: "EUR",
        hasBankLink: false,
        householdId: null,
      }),
    ]);
    expect(result.wallets.map((w) => w.balance)).toEqual([50]);
    expect(result.recentAtm).toBe(false);
  });
});

describe("ATM slip on the Giro is open without a deposit (S1 15.10)", () => {
  it("single eligible wallet: slip open at |amount|, either stored sign", () => {
    for (const amount of [120, -120]) {
      const result = overview([cash()], [{ ...atm("slip"), amount }]);
      expect(result.open).toEqual([
        {
          budgetTransactionId: "slip",
          date: TODAY,
          payee: "Sparkasse",
          amount: 120,
          bankAccountId: GIRO,
          walletAccountId: "cash-1",
        },
      ]);
      expect(result.openTotal).toBe(120);
    }
  });

  it("no wallet: not open (setup offer instead)", () => {
    const result = overview([], [atm("slip")]);
    expect(result.open).toEqual([]);
    expect(result.setup).toHaveLength(1);
  });

  it("two unlinked wallets: ambiguous, not open", () => {
    const result = overview(
      [cash(), cash({ id: "cash-2", name: "Zweites" })],
      [atm("slip")],
    );
    expect(result.open).toEqual([]);
  });

  it("split or older than 90 days: not open", () => {
    expect(
      overview([cash()], [{ ...atm("s"), splitRole: "identity" }]).open,
    ).toEqual([]);
    expect(
      overview([cash()], [{ ...atm("o"), date: "2026-06-01" }]).open,
    ).toEqual([]);
  });
});

describe("cashWalletForAtmSlip ownership + creation cut-off (S2-3, S3)", () => {
  const base = { bankId: GIRO, date: TODAY, links: [] };
  it("missing slip owner never matches the partner's single wallet", () => {
    expect(
      cashWalletForAtmSlip({
        ...base,
        userId: null,
        wallets: [
          { id: "partner", userId: "22222222-2222-4222-8222-222222222222" },
        ],
      }),
    ).toBeNull();
  });
  it("wallet without an owner never matches", () => {
    expect(
      cashWalletForAtmSlip({
        ...base,
        userId: OWNER,
        wallets: [{ id: "w", userId: null }],
      }),
    ).toBeNull();
  });
  it("another member's wallet never matches", () => {
    expect(
      cashWalletForAtmSlip({
        ...base,
        userId: OWNER,
        wallets: [{ id: "w", userId: "22222222-2222-4222-8222-222222222222" }],
      }),
    ).toBeNull();
  });
  it("own wallet: slip on/after creation opens, earlier slip does not", () => {
    const wallets = [{ id: "w", userId: OWNER, createdAt: "2026-10-10" }];
    expect(cashWalletForAtmSlip({ ...base, userId: OWNER, wallets })).toBe("w");
    expect(
      cashWalletForAtmSlip({
        ...base,
        date: "2026-10-09",
        userId: OWNER,
        wallets,
      }),
    ).toBeNull();
  });
});
