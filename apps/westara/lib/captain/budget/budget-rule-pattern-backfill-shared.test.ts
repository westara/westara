import { describe, expect, it } from "vitest";

import { budgetRulePatternUpdates } from "@/lib/captain/budget/budget-rule-pattern-backfill-shared";

describe("budgetRulePatternUpdates", () => {
  it("folds ä, ß, accents, legal forms, and trailing punctuation", () => {
    expect(
      budgetRulePatternUpdates([
        {
          id: "ae",
          payeeContains: "Bäckerei",
          normalizedPattern: "bäckerei",
        },
        {
          id: "ss",
          payeeContains: "Straße GmbH",
          normalizedPattern: "straße gmbh",
        },
        {
          id: "accent",
          payeeContains: "Café Müller AG",
          normalizedPattern: null,
        },
        {
          id: "punct",
          payeeContains: "ACME, Inc.",
          normalizedPattern: "acme, inc.",
        },
      ]),
    ).toEqual([
      { id: "ae", from: "bäckerei", to: "baeckerei" },
      { id: "ss", from: "straße gmbh", to: "strasse" },
      { id: "accent", from: null, to: "cafe mueller" },
      { id: "punct", from: "acme, inc.", to: "acme" },
    ]);
  });

  it("skips a row that already matches the normalizer", () => {
    expect(
      budgetRulePatternUpdates([
        { id: "ok", payeeContains: "REWE GmbH", normalizedPattern: "rewe" },
        { id: "empty", payeeContains: "  ", normalizedPattern: null },
      ]),
    ).toEqual([]);
  });
});
