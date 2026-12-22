import { describe, expect, it } from "vitest";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import {
  canWriteCashWalletAccount,
  cashActiveWalletId,
  cashFaceBalance,
  cashFaceOwnerName,
  cashFaceWallets,
  cashHouseholdTotal,
  cashMemberTotals,
  cashTinChoices,
} from "@/lib/captain/budget/budget-cash-members-shared";

const wallets = [
  { id: "w1", userId: "user-a", ownerLabel: "Owner", balance: 120.1 },
  { id: "w2", userId: "user-b", ownerLabel: null, balance: -35 },
  { id: "w3", userId: "user-a", ownerLabel: null, balance: 0.2 },
];

const household = ["user-a", "user-b"] as const;

describe("cashMemberTotals", () => {
  it("groups by member and sums", () => {
    const rows = cashMemberTotals(wallets);
    expect(rows).toEqual([
      {
        userId: "user-a",
        label: "Owner",
        total: 120.3,
        walletIds: ["w1", "w3"],
      },
      { userId: "user-b", label: null, total: -35, walletIds: ["w2"] },
    ]);
    expect(cashHouseholdTotal(rows)).toBe(85.3);
  });

  it("empty household totals 0", () => {
    expect(cashMemberTotals([])).toEqual([]);
    expect(cashHouseholdTotal([])).toBe(0);
  });
});

describe("cashFaceWallets", () => {
  it("Alle sums the actor's wallets; a member sums every wallet of that member", () => {
    const actor = cashFaceWallets(wallets, null, "user-a");
    expect(actor.map((row) => row.id)).toEqual(["w1", "w3"]);
    expect(cashFaceBalance(actor)).toBe(120.3);
    const member = cashFaceWallets(wallets, "user-b", "user-a");
    expect(member.map((row) => row.id)).toEqual(["w2"]);
    expect(cashFaceBalance(member)).toBe(-35);
    expect(cashFaceWallets(wallets, "nobody", "user-a")).toEqual([]);
    expect(cashFaceBalance([])).toBe(0);
  });
});

describe("cashFaceOwnerName", () => {
  const members = cashMemberTotals(wallets);

  it("stays unnamed for one member", () => {
    expect(cashFaceOwnerName(members.slice(0, 1), null, "user-a")).toBeNull();
  });

  it("names the face's member when the household has two", () => {
    expect(cashFaceOwnerName(members, null, "user-a")).toBe("Owner");
    expect(cashFaceOwnerName(members, "user-b", "user-a")).toBeNull();
    expect(
      cashFaceOwnerName(
        [
          { userId: "user-a", label: "Jonas" },
          { userId: "user-b", label: "Lea" },
        ],
        "user-b",
        "user-a",
      ),
    ).toBe("Lea");
  });
});

describe("cashActiveWalletId", () => {
  it("picks the member's own wallet, else the actor's, never another's", () => {
    expect(cashActiveWalletId(wallets, "user-b", "user-a")).toBe("w2");
    expect(cashActiveWalletId(wallets, null, "user-b")).toBe("w2");
    expect(cashActiveWalletId(wallets, null, "user-a")).toBe("w1");
    // Picked member without a wallet: empty state, not the actor's wallet.
    expect(cashActiveWalletId(wallets, "nobody", "user-a")).toBeNull();
    expect(cashActiveWalletId(wallets, null, "nobody")).toBeNull();
    expect(cashActiveWalletId([], "user-b", "user-a")).toBeNull();
  });
});

describe("flagged tin is the stand", () => {
  const books = [
    {
      id: "altes",
      userId: "user-a",
      ownerLabel: "Alex",
      name: "Altes Leder",
      balance: 1.32,
    },
    {
      id: "leder",
      userId: "user-a",
      ownerLabel: "Sam",
      name: "Leder 2",
      balance: 0,
      isPortemonnaie: true,
    },
    {
      id: "partner",
      userId: "user-b",
      ownerLabel: "Lea",
      name: "Leas Leder",
      balance: 4,
    },
  ];

  it("uses only the flag for that member and keeps an unflagged member's books", () => {
    expect(cashActiveWalletId(books, null, "user-a")).toBe("leder");
    expect(cashFaceWallets(books, null, "user-a").map((row) => row.id)).toEqual(
      ["leder"],
    );
    expect(cashFaceBalance(cashFaceWallets(books, null, "user-a"))).toBe(0);
    expect(cashMemberTotals(books)).toEqual([
      {
        userId: "user-a",
        label: "Sam",
        total: 0,
        walletIds: ["leder"],
      },
      {
        userId: "user-b",
        label: "Lea",
        total: 4,
        walletIds: ["partner"],
      },
    ]);
    expect(cashHouseholdTotal(cashMemberTotals(books))).toBe(4);
  });

  it("lists the flag, the linked book, and another eligible book", () => {
    expect(
      cashTinChoices(
        books,
        [{ id: "neu", userId: "user-a", name: "Neu" }],
        "user-a",
      ),
    ).toEqual([
      { id: "leder", name: "Leder 2" },
      { id: "altes", name: "Altes Leder" },
      { id: "neu", name: "Neu" },
    ]);
    expect(cashTinChoices(books, [], "user-b").map((row) => row.id)).toEqual([
      "partner",
    ]);
  });
});

describe("canWriteCashWalletAccount", () => {
  it("allows own Portemonnaie with no person pick (default)", () => {
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-a",
        isPortemonnaie: true,
        personFilter: { kind: "all" },
        householdMemberUserIds: household,
      }),
    ).toBe(true);
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-a",
        isPortemonnaie: true,
        personFilter: { kind: "me" },
        householdMemberUserIds: household,
      }),
    ).toBe(true);
  });

  it("allows an explicit same-household partner write", () => {
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-b",
        isPortemonnaie: true,
        personFilter: { kind: "person", userId: "user-b" },
        householdMemberUserIds: household,
      }),
    ).toBe(true);
  });

  it("rejects a partner write when no person is given (own wallet only)", () => {
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-b",
        isPortemonnaie: true,
        personFilter: { kind: "all" },
        householdMemberUserIds: household,
      }),
    ).toBe(false);
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-b",
        isPortemonnaie: true,
        personFilter: { kind: "me" },
        householdMemberUserIds: household,
      }),
    ).toBe(false);
  });

  it("rejects a partner from another household (403 path)", () => {
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "stranger",
        isPortemonnaie: true,
        personFilter: { kind: "person", userId: "stranger" },
        householdMemberUserIds: household,
      }),
    ).toBe(false);
  });

  it("does not restrict non-wallet accounts", () => {
    expect(
      canWriteCashWalletAccount({
        actorUserId: "user-a",
        accountUserId: "user-b",
        isPortemonnaie: false,
        personFilter: { kind: "all" },
        householdMemberUserIds: household,
      }),
    ).toBe(true);
  });
});

describe("CASH_WALLET_OWN_ONLY", () => {
  it("maps to HTTP 403", () => {
    expect(BUDGET_DOMAIN_ERROR_MAP.CASH_WALLET_OWN_ONLY.status).toBe(403);
  });
});
