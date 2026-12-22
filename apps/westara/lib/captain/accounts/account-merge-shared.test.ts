import { describe, expect, it } from "vitest";

import {
  type AccountMergeLedger,
  accountMergeRollupCents,
  applyAccountMergePlan,
  undoAccountMergePlan,
} from "@/lib/captain/accounts/account-merge-ledger-shared";
import {
  type AccountMergeAccount,
  type AccountMergeBooking,
  accountMergeActorsOwnBoth,
  accountMergePublicSnapshot,
  planAccountMerge,
} from "@/lib/captain/accounts/account-merge-shared";
import {
  type BudgetRuleRow,
  compareBudgetRulesByRecency,
  findMatchingBudgetRule,
  ruleMatchesTransaction,
} from "@/lib/captain/budget/budget-rules-shared";

function account(
  id: string,
  patch: Partial<AccountMergeAccount> = {},
): AccountMergeAccount {
  return {
    id,
    userId: "user-1",
    name: id,
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    createdAt:
      id === "keep" ? "2024-01-01T00:00:00.000Z" : "2025-06-01T00:00:00.000Z",
    productKind: "kontokorrent",
    ...patch,
  };
}

function booking(
  id: string,
  patch: Partial<AccountMergeBooking> &
    Pick<AccountMergeBooking, "accountId" | "date" | "amountCents">,
): AccountMergeBooking {
  return {
    id,
    payee: "REWE",
    category: "Groceries",
    ...patch,
  };
}

const keep = account("keep");
const drop = account("drop", { hasLiveLink: true });

describe("planAccountMerge", () => {
  it("refuses a card, loan, membership, or depot into a giro", () => {
    for (const productKind of ["card", "loan", "membership", "depot"]) {
      const plan = planAccountMerge(keep, account("drop", { productKind }), []);
      expect(plan.ok).toBe(false);
      expect(plan.reason).toBe("kind");
    }
    expect(
      planAccountMerge(
        keep,
        account("drop", { accountType: "bank_portfolio" }),
        [],
      ).reason,
    ).toBe("kind");
  });

  it("refuses a different currency and a different owner", () => {
    expect(
      planAccountMerge(keep, account("drop", { nativeCurrency: "CHF" }), [])
        .reason,
    ).toBe("currency");
    expect(
      planAccountMerge(keep, account("drop", { userId: "other" }), []).reason,
    ).toBe("owner");
  });

  it("refuses products that only share a last-4", () => {
    const savings = planAccountMerge(
      account("keep", { ibanLast4: "1502", productKind: "kontokorrent" }),
      account("drop", { ibanLast4: "1502", productKind: "sparkonto" }),
      [],
    );
    expect(savings.ok).toBe(false);
    expect(savings.reason).toBe("kind");

    const product = planAccountMerge(
      account("keep", { ibanLast4: "1502", productKind: "kontokorrent" }),
      account("drop", { ibanLast4: "1502", productKind: "geschaeftskonto" }),
      [],
    );
    expect(product.ok).toBe(false);
    expect(product.reason).toBe("product");
  });

  it("needs the duplicate-account rule when both sides have a live bank link", () => {
    const iban = "DE89370400440532013000";
    const notTwins = planAccountMerge(
      account("keep", { iban, hasLiveLink: true, aisTwinIds: [] }),
      account("drop", { iban, hasLiveLink: true, aisTwinIds: [] }),
      [],
    );
    expect(notTwins.reason).toBe("iban");
    const twins = planAccountMerge(
      account("keep", { iban, hasLiveLink: true, aisTwinIds: ["drop"] }),
      account("drop", { iban, hasLiveLink: true, aisTwinIds: ["keep"] }),
      [],
    );
    expect(twins.ok).toBe(true);
    const manualTwin = planAccountMerge(
      account("keep", { iban, hasLiveLink: true, aisTwinIds: [] }),
      account("drop", { iban: null, productKind: null, hasLiveLink: false }),
      [],
    );
    expect(manualTwin.ok).toBe(true);
  });

  it("refuses when a broker or wallet sync writes to either account", () => {
    for (const side of ["keep", "drop"] as const) {
      const plan = planAccountMerge(
        account("keep", { hasNonAisSource: side === "keep" }),
        account("drop", { hasNonAisSource: side === "drop" }),
        [],
      );
      expect(plan.ok).toBe(false);
      expect(plan.reason).toBe("linked");
    }
  });

  it("leaves two equal same-day bookings ambiguous", () => {
    const rows = [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-12",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("k2", {
        accountId: "keep",
        date: "2026-08-12",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-12",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("d2", {
        accountId: "drop",
        date: "2026-08-12",
        amountCents: -350,
        payee: "Bäcker",
      }),
    ];
    const plan = planAccountMerge(keep, drop, rows);
    expect(plan.ok).toBe(true);
    expect(plan.pairs).toEqual([]);
    expect(plan.moves).toEqual([]);
    expect(plan.ambiguous.flatMap((group) => group.rowIds).sort()).toEqual([
      "d1",
      "d2",
      "k1",
      "k2",
    ]);
    expect(plan.reconciliation.holds).toBe(true);
  });

  it("moves a different same-day payee instead of pairing it", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-12",
        amountCents: -350,
        payee: "REWE",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-12",
        amountCents: -350,
        payee: "ALDI",
      }),
    ]);
    expect(plan.pairs).toEqual([]);
    expect(plan.moves).toEqual(["d1"]);
    expect(plan.ambiguous).toEqual([]);
  });

  it("pairs across a two-day lag and moves a three-day lag", () => {
    const paired = planAccountMerge(keep, drop, [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-10",
        amountCents: -1200,
        payee: "Stadtwerke",
        liveProvider: true,
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-12",
        amountCents: -1200,
        payee: "Stadtwerke",
      }),
    ]);
    expect(paired.pairs.map((pair) => pair.survivorId)).toEqual(["k1"]);
    expect(paired.pairs.map((pair) => pair.loserId)).toEqual(["d1"]);

    const late = planAccountMerge(keep, drop, [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-10",
        amountCents: -1200,
        payee: "Stadtwerke",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-13",
        amountCents: -1200,
        payee: "Stadtwerke",
      }),
    ]);
    expect(late.pairs).toEqual([]);
    expect(late.moves).toEqual(["d1"]);
  });

  it("does not pair an EREF conflict", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-12",
        amountCents: -999,
        payee: "REWE EREF: ABCDEF12",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-12",
        amountCents: -999,
        payee: "REWE EREF: ZZZZZZ99",
      }),
    ]);
    expect(plan.pairs).toEqual([]);
    expect(plan.moves).toEqual(["d1"]);
  });

  it("keeps the split identity when the other copy is untouched", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("plain", {
        accountId: "keep",
        date: "2026-08-01",
        amountCents: -5000,
        payee: "Amazon",
        liveProvider: true,
      }),
      booking("split", {
        accountId: "drop",
        date: "2026-08-01",
        amountCents: -5000,
        payee: "Amazon",
        splitRole: "identity",
      }),
      booking("leg", {
        accountId: "drop",
        date: "2026-08-01",
        amountCents: -2000,
        payee: "Amazon",
        splitRole: "leg",
        splitParentId: "split",
        category: "Groceries",
      }),
    ]);
    expect(plan.pairs).toHaveLength(1);
    expect(plan.pairs[0]?.survivorId).toBe("split");
    expect(plan.pairs[0]?.loserId).toBe("plain");
    expect(plan.moves).toContain("leg");
  });

  it("re-points a receipt match onto the survivor before the drop", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("keep-row", {
        accountId: "keep",
        date: "2026-08-03",
        amountCents: -2200,
        payee: "Apotheke",
        categoryUserSet: true,
        merken: true,
      }),
      booking("drop-row", {
        accountId: "drop",
        date: "2026-08-03",
        amountCents: -2200,
        payee: "Apotheke",
        receiptMatchIds: ["receipt-9"],
        liveProvider: true,
      }),
    ]);
    expect(plan.pairs[0]?.survivorId).toBe("keep-row");
    expect(plan.pairs[0]?.carry.receiptMatchIds).toEqual(["receipt-9"]);
    expect(plan.refs.receipts).toEqual(["receipt-9"]);
  });

  it("re-points a reconcile pair whose partner is dropped", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-02",
        amountCents: -800,
        payee: "Edeka",
        liveProvider: true,
        transferPairId: "d1",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-02",
        amountCents: -800,
        payee: "Edeka",
        transferPairId: "k1",
      }),
    ]);
    expect(plan.pairs[0]?.loserId).toBe("d1");
    expect(plan.refs.reconcilePairs.sort()).toEqual(["d1", "k1"]);
  });

  it("lets the user-edited copy win over the live provider copy", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("live", {
        accountId: "keep",
        date: "2026-08-04",
        amountCents: -1500,
        payee: "Bahn",
        category: "Other",
        liveProvider: true,
      }),
      booking("edited", {
        accountId: "drop",
        date: "2026-08-04",
        amountCents: -1500,
        payee: "Bahn",
        category: "Transport",
        categoryUserSet: true,
        notes: "Monatskarte",
      }),
    ]);
    expect(plan.pairs[0]?.survivorId).toBe("edited");
    expect(plan.pairs[0]?.loserId).toBe("live");
    expect(plan.pairs[0]?.carry.notes).toBeNull();
  });

  it("carries notes onto an empty survivor", () => {
    const plan = planAccountMerge(keep, drop, [
      booking("edited", {
        accountId: "keep",
        date: "2026-08-04",
        amountCents: -1500,
        payee: "Bahn",
        categoryUserSet: true,
        merken: true,
        notes: "",
      }),
      booking("noted", {
        accountId: "drop",
        date: "2026-08-04",
        amountCents: -1500,
        payee: "Bahn",
        notes: "Monatskarte",
        liveProvider: true,
      }),
    ]);
    expect(plan.pairs[0]?.survivorId).toBe("edited");
    expect(plan.pairs[0]?.carry.notes).toBe("Monatskarte");
  });

  it("reconciles a partial overlap: after = kept + moved, before = after + dropped", () => {
    const rows = [
      booking("old", {
        accountId: "keep",
        date: "2026-01-01",
        amountCents: -1000,
        payee: "Alt",
      }),
      booking("k-pair", {
        accountId: "keep",
        date: "2026-02-01",
        amountCents: -500,
        payee: "Miete",
        liveProvider: true,
      }),
      booking("k-stay", {
        accountId: "keep",
        date: "2026-02-02",
        amountCents: -700,
        payee: "Strom",
      }),
      booking("d-pair", {
        accountId: "drop",
        date: "2026-02-01",
        amountCents: -500,
        payee: "Miete",
      }),
      booking("d-move", {
        accountId: "drop",
        date: "2026-02-03",
        amountCents: -300,
        payee: "Wasser",
      }),
      booking("d-late", {
        accountId: "drop",
        date: "2026-04-01",
        amountCents: -900,
        payee: "Spaeter",
      }),
    ];
    const plan = planAccountMerge(keep, drop, rows);
    expect(plan.pairs.map((pair) => [pair.survivorId, pair.loserId])).toEqual([
      ["k-pair", "d-pair"],
    ]);
    expect(plan.moves.sort()).toEqual(["d-late", "d-move"]);
    expect(plan.reconciliation).toMatchObject({
      beforeKeepCents: -1200,
      beforeDropCents: -800,
      keptCents: -1200,
      movedCents: -300,
      droppedCents: -500,
      afterKeepCents: -1500,
      holds: true,
    });
    expect(
      plan.reconciliation.keptCents +
        plan.reconciliation.movedCents -
        plan.reconciliation.droppedCents,
    ).toBe(
      plan.reconciliation.afterKeepCents - plan.reconciliation.droppedCents,
    );
  });

  it("prefers the live connection's statement as the balance source", () => {
    const plan = planAccountMerge(keep, drop, [], {
      statements: [
        {
          id: "old",
          accountId: "keep",
          periodEnd: "2026-07-31",
          closingCents: 100,
        },
        {
          id: "live",
          accountId: "drop",
          periodEnd: "2026-08-09",
          closingCents: 31671,
        },
      ],
    });
    expect(plan.balanceSource).toEqual({
      accountId: "drop",
      statementId: "live",
      amountCents: 31671,
      asOf: "2026-08-09",
    });
  });
});

describe("applyAccountMergePlan undo", () => {
  it("round-trips bookings, refs, and rollup cents", () => {
    const ledger: AccountMergeLedger = {
      accounts: [keep, drop],
      bookings: [
        booking("k1", {
          accountId: "keep",
          date: "2026-08-01",
          amountCents: -4000,
          payee: "Miete",
          liveProvider: true,
          importHash: "bankais:finapi:k1",
        }),
        booking("d1", {
          accountId: "drop",
          date: "2026-08-01",
          amountCents: -4000,
          payee: "Miete",
          importHash: "bankais:banksapi:d1",
          categoryUserSet: true,
          category: "Rent",
          notes: "Dauerauftrag",
        }),
        booking("d2", {
          accountId: "drop",
          date: "2026-08-20",
          amountCents: -250,
          payee: "Bäcker",
          importHash: "bankais:banksapi:d2",
        }),
      ],
      statements: [
        {
          id: "st-drop",
          accountId: "drop",
          periodEnd: "2026-08-31",
          closingCents: 10,
        },
      ],
      rules: [{ id: "rule-1", destinationAccountId: "drop" }],
      contracts: [{ id: "contract-1", paymentAccountId: "drop" }],
      connections: [
        { id: "link-drop", accountId: "drop", status: "linked", live: true },
      ],
      linkedLoans: [{ accountId: "loan-1", linkedLoanAccountId: "drop" }],
    };
    const beforeRollup = accountMergeRollupCents(ledger.bookings);
    const applied = applyAccountMergePlan(ledger, "keep", "drop");
    expect(applied.plan.pairs[0]?.survivorId).toBe("d1");
    expect(applied.ledger.bookings.some((row) => row.id === "k1")).toBe(false);
    expect(
      applied.ledger.bookings.find((row) => row.id === "d2")?.accountId,
    ).toBe("keep");
    expect(applied.ledger.rules[0]?.destinationAccountId).toBe("keep");
    expect(applied.ledger.contracts[0]?.paymentAccountId).toBe("keep");
    expect(applied.ledger.statements[0]?.accountId).toBe("keep");
    expect(applied.ledger.linkedLoans[0]?.linkedLoanAccountId).toBe("keep");
    expect(applied.ledger.connections[0]?.accountId).toBe("keep");
    expect(applied.tombstoneIds).toContain("tombstone:k1");

    const undone = undoAccountMergePlan(applied.ledger, applied.snapshot);
    expect(undone.bookings).toEqual(ledger.bookings);
    expect(undone.rules).toEqual(ledger.rules);
    expect(undone.contracts).toEqual(ledger.contracts);
    expect(undone.statements).toEqual(ledger.statements);
    expect(undone.connections).toEqual(ledger.connections);
    expect(undone.linkedLoans).toEqual(ledger.linkedLoans);
    expect(accountMergeRollupCents(undone.bookings)).toBe(beforeRollup);
  });
});

describe("account merge guards", () => {
  it("refuses another member even when both rows share an owner", () => {
    expect(accountMergeActorsOwnBoth("actor", "actor", "actor")).toBe(true);
    expect(accountMergeActorsOwnBoth("actor", "owner", "owner")).toBe(false);
    expect(accountMergeActorsOwnBoth("actor", "actor", "other")).toBe(false);
    expect(accountMergeActorsOwnBoth("", "", "")).toBe(false);
  });

  it("leaves credential fields out of the drop-account snapshot", () => {
    const snapshot = accountMergePublicSnapshot({
      id: "drop",
      name: "Kontokorrent",
      iban: "enc:book:v1:secret",
      ibanLast4: "1502",
      notes: "pin 1234",
      ownerLabel: "M K",
      externalAccountId: "vendor-1",
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
    });
    expect(snapshot).toEqual({
      id: "drop",
      name: "Kontokorrent",
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(JSON.stringify(snapshot)).not.toMatch(/enc:|pin|vendor-1|M K/);
  });
});

describe("account merge and the new rule order", () => {
  it("flips the survivor when only the new order changes which duplicate looks edited", () => {
    const rules: BudgetRuleRow[] = [
      {
        id: "broad",
        payeeContains: "bank",
        amountMin: null,
        amountMax: null,
        category: "Fees",
        flow: "expense",
        priority: 100,
        lastAppliedAt: null,
        createdAt: "2026-08-01T00:00:00.000Z",
        source: "user",
      },
      {
        id: "specific",
        payeeContains: "musterbank",
        amountMin: null,
        amountMax: null,
        category: "Account transfer",
        flow: "expense",
        priority: 100,
        lastAppliedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        source: "starter",
      },
    ];
    const input = {
      payee: "MUSTERBANK EG Umbuchung",
      amount: 40,
      flow: "expense" as const,
    };
    const next = findMatchingBudgetRule(rules, input);
    const previous = [...rules]
      .sort(compareBudgetRulesByRecency)
      .find((rule) => ruleMatchesTransaction(rule, input));
    expect(previous?.id).toBe("broad");
    expect(next?.id).toBe("specific");

    function scored(
      id: string,
      accountId: string,
      stored: string,
      winner: BudgetRuleRow | null | undefined,
    ): AccountMergeBooking {
      return booking(id, {
        accountId,
        date: "2026-08-12",
        amountCents: -4000,
        payee: input.payee,
        category: stored,
        categoryUserSet: Boolean(winner && winner.category !== stored),
        ruleCategory: winner?.category ?? null,
        merken: winner?.source === "merken",
      });
    }

    const withOldOrder = planAccountMerge(keep, drop, [
      scored("keep-row", "keep", "Fees", previous),
      scored("drop-row", "drop", "Account transfer", previous),
    ]);
    const withNewOrder = planAccountMerge(keep, drop, [
      scored("keep-row", "keep", "Fees", next),
      scored("drop-row", "drop", "Account transfer", next),
    ]);
    expect(withOldOrder.ok && withNewOrder.ok).toBe(true);
    if (!withOldOrder.ok || !withNewOrder.ok) return;
    expect(withOldOrder.pairs[0]?.survivorId).toBe("drop-row");
    expect(withNewOrder.pairs[0]?.survivorId).toBe("keep-row");
  });
});
