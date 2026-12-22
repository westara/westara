import { describe, expect, it } from "vitest";

import { CFO_PACK_DEPOT_FUNDING_CATEGORY } from "@/lib/captain/ai/cfo-pack-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  isOwnSavingsAccount,
  OWN_TRANSFER_APPLY_CAP,
  OWN_TRANSFER_SAVINGS_CATEGORY,
  ownTransferApplyChanges,
  ownTransferDetailLines,
  ownTransferLookbackStart,
  planOwnAccountTransferProposals,
  publicOwnTransferAccountName,
  toOwnTransferProposalCard,
  withOwnTransferDismissal,
} from "@/lib/captain/budget/own-account-transfer-proposal-shared";

const GIRO = "11111111-1111-4111-8111-111111111111";
const SAVE = "22222222-2222-4222-8222-222222222222";
const CARD = "33333333-3333-4333-8333-333333333333";

const ACCOUNTS = [
  { id: GIRO, name: "Kontokorrent", accountType: "bank_cash" },
  { id: SAVE, name: "Tagesgeld", accountType: "bank_cash" },
  { id: CARD, name: "Visa", accountType: "bank_cash" },
];

function leg(input: {
  id: string;
  flow: "income" | "expense";
  accountId: string;
  category: string;
  amount?: number;
  date?: string;
  cleared?: boolean;
  transferPairId?: string | null;
}) {
  return {
    id: input.id,
    date: input.date ?? "2026-09-01",
    amount: input.amount ?? 500,
    flow: input.flow,
    accountId: input.accountId,
    category: input.category,
    cleared: input.cleared,
    transferPairId: input.transferPairId,
  };
}

describe("planOwnAccountTransferProposals", () => {
  it("proposes a savings booking paired with the opposite own account", () => {
    const groups = planOwnAccountTransferProposals({
      accounts: ACCOUNTS,
      legs: [
        leg({
          id: "out",
          flow: "expense",
          accountId: GIRO,
          category: "Savings",
        }),
        leg({
          id: "in",
          flow: "income",
          accountId: SAVE,
          category: "Other income",
        }),
      ],
    });
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(2);
    expect(groups[0]?.savingsConflict).toBe(true);
    expect(groups[0]?.fromAccountName).toBe("Kontokorrent");
    expect(groups[0]?.toAccountName).toBe("Tagesgeld");
    expect(groups[0]?.lines.map((line) => line.category).sort()).toEqual([
      "Other income",
      "Savings",
    ]);
    expect(groups[0]?.lines[0]).not.toHaveProperty("payee");
  });

  it("pairs own accounts even when the text is not a transfer needle", () => {
    const groups = planOwnAccountTransferProposals({
      accounts: ACCOUNTS,
      legs: [
        leg({
          id: "out",
          flow: "expense",
          accountId: GIRO,
          category: "Groceries",
        }),
        leg({
          id: "in",
          flow: "income",
          accountId: CARD,
          category: "Salary — Full-time",
          amount: 500,
        }),
      ],
    });
    expect(groups).toHaveLength(1);
    const group = groups[0];
    expect(group?.savingsConflict).toBe(false);
    if (!group) return;
    expect(toOwnTransferProposalCard(group)).not.toHaveProperty("lines");
  });

  it("stays silent when two income legs share the amount", () => {
    expect(
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs: [
          leg({
            id: "out",
            flow: "expense",
            accountId: GIRO,
            category: "Savings",
          }),
          leg({
            id: "in-a",
            flow: "income",
            accountId: SAVE,
            category: "Other income",
          }),
          leg({
            id: "in-b",
            flow: "income",
            accountId: CARD,
            category: "Other income",
          }),
        ],
      }),
    ).toEqual([]);
  });

  it("drops pairs that are already transfers on both legs", () => {
    expect(
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs: [
          leg({
            id: "out",
            flow: "expense",
            accountId: GIRO,
            category: "Account transfer",
          }),
          leg({
            id: "in",
            flow: "income",
            accountId: SAVE,
            category: "Transfer",
          }),
        ],
      }),
    ).toEqual([]);
  });

  it("keeps the leg that is not a transfer yet", () => {
    const lines =
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs: [
          leg({
            id: "out",
            flow: "expense",
            accountId: GIRO,
            category: "Savings",
          }),
          leg({
            id: "in",
            flow: "income",
            accountId: SAVE,
            category: "Account transfer",
          }),
        ],
      })[0]?.lines ?? [];
    const changes = ownTransferApplyChanges(lines);
    expect(changes).toEqual([
      {
        transactionId: "out",
        fromCategory: "Savings",
        fromFlow: "expense",
        toCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        toFlow: "expense",
      },
    ]);
    expect(ownTransferDetailLines(lines).lines.map((line) => line.id)).toEqual([
      "in",
      "out",
    ]);
  });

  it("ignores a gap of two days, cleared rows, and reconcile links", () => {
    expect(
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs: [
          leg({
            id: "gap",
            flow: "expense",
            accountId: GIRO,
            category: "Savings",
            date: "2026-09-01",
          }),
          leg({
            id: "gap-in",
            flow: "income",
            accountId: SAVE,
            category: "Other income",
            date: "2026-09-03",
          }),
          leg({
            id: "cleared",
            flow: "expense",
            accountId: GIRO,
            category: "Savings",
            date: "2026-08-01",
            cleared: true,
          }),
          leg({
            id: "cleared-in",
            flow: "income",
            accountId: SAVE,
            category: "Other income",
            date: "2026-08-01",
          }),
          leg({
            id: "recon",
            flow: "expense",
            accountId: GIRO,
            category: "Savings",
            date: "2026-07-01",
            transferPairId: "keep-drop",
          }),
          leg({
            id: "recon-in",
            flow: "income",
            accountId: SAVE,
            category: "Other income",
            date: "2026-07-01",
          }),
        ],
      }),
    ).toEqual([]);
  });

  it("hides a dismissed pair for 90 days", () => {
    const legs = [
      leg({
        id: "out",
        flow: "expense",
        accountId: GIRO,
        category: "Savings",
      }),
      leg({
        id: "in",
        flow: "income",
        accountId: SAVE,
        category: "Other income",
      }),
    ];
    const first = planOwnAccountTransferProposals({
      accounts: ACCOUNTS,
      legs,
      todayIso: "2026-10-12",
    });
    const pairKey = first[0]?.pairKey ?? "";
    const dismissals = withOwnTransferDismissal([], pairKey, "2026-10-12");
    expect(dismissals[0]?.until).toBe("2027-01-10");
    expect(
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs,
        dismissals,
        todayIso: "2026-12-01",
      }),
    ).toEqual([]);
    expect(
      planOwnAccountTransferProposals({
        accounts: ACCOUNTS,
        legs,
        dismissals,
        todayIso: "2027-01-11",
      }),
    ).toHaveLength(1);
  });

  it("masks an IBAN used as an account name", () => {
    expect(publicOwnTransferAccountName("DE89 3704 0044 0532 0130 00")).toBe(
      "··3000",
    );
  });

  it("caps the confirm set", () => {
    const lines = Array.from(
      { length: OWN_TRANSFER_APPLY_CAP + 5 },
      (_, i) => ({
        id: `leg-${i}`,
        date: "2026-09-01",
        amount: 10,
        flow: "expense" as const,
        category: "Savings",
        accountName: "Giro",
      }),
    );
    expect(ownTransferApplyChanges(lines)).toHaveLength(OWN_TRANSFER_APPLY_CAP);
  });
});

describe("own savings accounts", () => {
  it("uses the same savings label as the household savings rate", () => {
    expect(OWN_TRANSFER_SAVINGS_CATEGORY).toBe(CFO_PACK_DEPOT_FUNDING_CATEGORY);
  });

  it("recognises savings products and depot accounts", () => {
    expect(
      isOwnSavingsAccount({ name: "Giro", accountType: "bank_cash" }),
    ).toBe(false);
    expect(
      isOwnSavingsAccount({
        name: "Extra",
        accountType: "bank_cash",
        productKind: "tagesgeld",
      }),
    ).toBe(true);
    expect(
      isOwnSavingsAccount({ name: "Depot", accountType: "bank_portfolio" }),
    ).toBe(true);
    expect(
      isOwnSavingsAccount({
        name: "Depot",
        accountType: "bank_portfolio",
        statementBook: true,
      }),
    ).toBe(false);
  });

  it("looks back thirteen calendar months", () => {
    expect(ownTransferLookbackStart("2026-10-12")).toBe("2025-09-12");
  });
});
