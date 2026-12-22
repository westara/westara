import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  restoreUnusedRuleInMemory,
  unusedRuleConfirmMessage,
  unusedRuleInsertValues,
  unusedRuleSnapshot,
} from "@/lib/captain/budget/budget-rules-unused-restore-shared";
import { isBudgetRuleUnused } from "@/lib/captain/budget/budget-rules-zustand-shared";

const NOW = new Date("2026-10-11T00:00:00.000Z");
const NEVER =
  "Zuletzt angewendet: nie. Ob sie noch trifft, ist hier nicht geprüft.";

function rule(overrides: Partial<BudgetRuleRow> = {}): BudgetRuleRow {
  return {
    id: "rule-old",
    payeeContains: "rewe",
    amountMin: null,
    amountMax: null,
    category: "Groceries",
    flow: "expense",
    priority: 100,
    source: "merken",
    createdAt: "2025-09-01T00:00:00.000Z",
    lastAppliedAt: null,
    ...overrides,
  };
}

describe("unused rule restore", () => {
  it("restores the same unused rule and leaves booking categories", () => {
    const deleted = rule();
    const snapshot = unusedRuleSnapshot(deleted);
    const bookings = [{ id: "booking-1", category: "Cafe" }];
    const kept = rule({ id: "other", payeeContains: "cafe", category: "Cafe" });
    const result = restoreUnusedRuleInMemory({
      rules: [kept],
      bookings,
      snapshot,
      uniqueViolation: false,
    });

    expect(result.restored).toMatchObject({
      id: deleted.id,
      createdAt: deleted.createdAt,
      source: "merken",
      lastAppliedAt: null,
      category: "Groceries",
    });
    if (!result.restored) throw new Error("missing restore");
    expect(isBudgetRuleUnused(result.restored, NOW)).toBe(true);
    expect(result.rules.map((row) => row.id)).toEqual(["other", deleted.id]);
    expect(result.bookings).toEqual(bookings);
  });

  it("keeps a null source and does not mark the row superseded", () => {
    const snapshot = unusedRuleSnapshot(rule({ source: null }));
    const values = unusedRuleInsertValues("user-1", snapshot);
    expect(values.source).toBeNull();
    expect(values.superseded).toBe(false);
    expect(values.createdAt.toISOString()).toBe(snapshot.createdAt);
    expect(values.lastAppliedAt).toBeNull();
    expect(values.id).toBe(snapshot.id);
  });

  it("leaves the deleted row deleted when undo hits a unique violation", () => {
    const snapshot = unusedRuleSnapshot(rule());
    const bookings = [{ id: "booking-1", category: "Groceries" }];
    const result = restoreUnusedRuleInMemory({
      rules: [],
      bookings,
      snapshot,
      uniqueViolation: true,
    });
    expect(result.restored).toBeNull();
    expect(result.rules).toEqual([]);
    expect(result.bookings).toEqual(bookings);
  });

  it("does not claim zero hits in the confirm", () => {
    const copy = {
      never: NEVER,
      applied: (date: string) => `Zuletzt angewendet: ${date}.`,
    };
    const never = unusedRuleConfirmMessage(null, copy);
    const dated = unusedRuleConfirmMessage("2026-09-11T00:00:00.000Z", copy);
    expect(never).toBe(NEVER);
    expect(dated).toBe("Zuletzt angewendet: 2026-09-11.");
    expect(never).not.toMatch(/Trifft 0|0 Buchungen/);
    expect(dated).not.toMatch(/Trifft 0|0 Buchungen/);
  });

  it("keeps the null-stamp sentence in German and English", () => {
    const root = path.resolve(__dirname, "../../..");
    const de = readFileSync(
      path.join(
        root,
        "lib/i18n/namespace-snippets/budget-fleet-logbook-de.json",
      ),
      "utf8",
    );
    const en = readFileSync(
      path.join(
        root,
        "lib/i18n/namespace-snippets/budget-fleet-logbook-en.json",
      ),
      "utf8",
    );
    expect(de).toContain(NEVER);
    expect(en).toContain(
      "Last applied: never. Whether it still matches is not checked here.",
    );
    expect(de).not.toContain("Trifft 0 Buchungen");
    expect(en).not.toContain("hits zero");
  });
});
