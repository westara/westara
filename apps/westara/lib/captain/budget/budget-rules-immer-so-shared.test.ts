import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildImmerSoOffer,
  type ImmerSoBooking,
  type ImmerSoStorage,
  immerSoSuppressed,
  immerSoWinnerMismatchIds,
  planImmerSoCategorySave,
  planImmerSoConfirm,
  suppressImmerSo,
} from "@/lib/captain/budget/budget-rules-immer-so-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import { westaraAppRoot } from "@/lib/monorepo-root";

function rule(
  partial: Pick<BudgetRuleRow, "id" | "payeeContains" | "category"> &
    Partial<BudgetRuleRow>,
): BudgetRuleRow {
  return {
    amountMin: null,
    amountMax: null,
    flow: "expense",
    priority: 100,
    lastAppliedAt: null,
    createdAt: "2020-01-01T00:00:00.000Z",
    ...partial,
  };
}

function booking(
  partial: Pick<ImmerSoBooking, "id" | "payee" | "category"> &
    Partial<ImmerSoBooking>,
): ImmerSoBooking {
  return {
    bankPayee: null,
    amount: 20,
    flow: "expense",
    date: "2026-08-01",
    splitRole: null,
    ...partial,
  };
}

function memoryStorage(): ImmerSoStorage & { dump: Map<string, string> } {
  const dump = new Map<string, string>();
  return {
    dump,
    getItem: (key) => dump.get(key) ?? null,
    setItem: (key, value) => {
      dump.set(key, value);
    },
  };
}

describe("Immer-so offer", () => {
  const rewe = booking({ id: "edited", payee: "REWE", category: "Groceries" });
  const others = [
    rewe,
    booking({ id: "a", payee: "REWE", category: "Groceries" }),
    booking({ id: "b", payee: "REWE CITY", category: "Groceries" }),
    booking({ id: "c", payee: "REWE", category: "Fees" }),
  ];

  it("a category save does not insert a rule", () => {
    expect(planImmerSoCategorySave()).toEqual({
      insertsRule: false,
      appliesRules: false,
    });
  });

  it("returns null when a rule already agrees", () => {
    expect(
      buildImmerSoOffer({
        booking: rewe,
        rules: [
          rule({ id: "r", payeeContains: "rewe", category: "Groceries" }),
        ],
        bookings: others,
        suppressed: false,
        priorCount: 1,
      }),
    ).toBeNull();
  });

  it("returns null on a split identity", () => {
    expect(
      buildImmerSoOffer({
        booking: booking({
          id: "id",
          payee: "REWE",
          category: "Groceries",
          splitRole: "identity",
        }),
        rules: [],
        bookings: [],
        suppressed: false,
        priorCount: 0,
      }),
    ).toBeNull();
  });

  it("returns null when suppressed", () => {
    expect(
      buildImmerSoOffer({
        booking: rewe,
        rules: [],
        bookings: others,
        suppressed: true,
        priorCount: 2,
      }),
    ).toBeNull();
  });

  it("first change is the quiet row", () => {
    const offer = buildImmerSoOffer({
      booking: rewe,
      rules: [],
      bookings: others,
      suppressed: false,
      priorCount: 0,
    });
    expect(offer?.phase).toBe("quiet");
    expect(offer?.evidenceCount).toBe(2);
    expect(offer?.payeeLabel).toBe("REWE");
  });

  it("second change adds the evidence count", () => {
    const offer = buildImmerSoOffer({
      booking: rewe,
      rules: [],
      bookings: others,
      suppressed: false,
      priorCount: 1,
    });
    expect(offer?.phase).toBe("evidence");
    expect(offer?.evidenceCount).toBe(2);
    expect(offer?.payeeLabel).toBe("REWE");
    expect(offer?.category).toBe("Groceries");
  });

  it("confirm writes one future-only rule and leaves other rows", () => {
    const plan = planImmerSoConfirm({
      needle: "rewe",
      category: "Groceries",
      flow: "expense",
    });
    expect(plan).toEqual({
      payeeContains: "rewe",
      amountMin: null,
      amountMax: null,
      category: "Groceries",
      flow: "expense",
      source: "merken",
      applyToPast: false,
    });
    expect(plan).not.toHaveProperty("transactionIds");
  });

  it("Ja changes only that rule's mismatches", () => {
    const fees = rule({
      id: "fees",
      payeeContains: "bank",
      category: "Fees",
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    const transfer = rule({
      id: "transfer",
      payeeContains: "musterbank",
      category: "Account transfer",
      createdAt: "2020-01-01T00:00:00.000Z",
    });
    const rows = [
      booking({
        id: "move",
        payee: "MUSTERBANK EG Umbuchung",
        category: "Fees",
      }),
      booking({ id: "fee", payee: "bank fee", category: "Other" }),
      booking({
        id: "kept",
        payee: "MUSTERBANK EG",
        category: "Account transfer",
      }),
    ];
    expect(
      immerSoWinnerMismatchIds("transfer", [fees, transfer], rows),
    ).toEqual(["move"]);
    expect(immerSoWinnerMismatchIds("fees", [fees, transfer], rows)).toEqual([
      "fee",
    ]);
  });

  it("Nicht für suppresses the next edit", () => {
    const storage = memoryStorage();
    const offer = buildImmerSoOffer({
      booking: rewe,
      rules: [],
      bookings: others,
      suppressed: false,
      priorCount: 0,
    });
    expect(offer).not.toBeNull();
    if (!offer) return;
    expect(immerSoSuppressed(storage, "owner-a", offer.storageKey)).toBe(false);
    suppressImmerSo(storage, "owner-a", offer.storageKey);
    expect(immerSoSuppressed(storage, "owner-a", offer.storageKey)).toBe(true);
    expect(immerSoSuppressed(storage, "owner-b", offer.storageKey)).toBe(false);
    expect(
      buildImmerSoOffer({
        booking: rewe,
        rules: [],
        bookings: others,
        suppressed: true,
        priorCount: 1,
      }),
    ).toBeNull();
  });

  it("uses the German Immer-so sentences", () => {
    const text = readFileSync(
      path.join(
        westaraAppRoot(),
        "lib/i18n/namespace-snippets/budget-fleet-logbook-de.json",
      ),
      "utf8",
    );
    expect(text).toContain("Als {category} gespeichert.");
    expect(text).toContain(
      "Diesen Empfänger ab jetzt immer als {category} buchen?",
    );
    expect(text).toContain("{count} Buchungen von {payee} sind {category}.");
    expect(text).toContain(
      "{count} ältere Buchungen auch auf {category} ändern?",
    );
    expect(text).toContain('"sourceMerken": "Gelernt"');
  });
});
