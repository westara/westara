import { describe, expect, it } from "vitest";

import { createBudgetRulesCopy } from "@/lib/captain/budget/budget-rules-copy-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import en from "@/messages/en.json";

function enRulesCopy() {
  const t = createTestNamespaceTranslator(en.budget.autopilot);
  return createBudgetRulesCopy(
    {
      ruleSummary: t("ruleSummary"),
      ruleSavedDescriptionWithSummary: t("ruleSavedDescriptionWithSummary"),
      mostActiveLine: t("analytics.mostActiveLine"),
      mostActivePayee: t("analytics.mostActivePayee"),
    },
    {
      categoryDisplayLabel: (category) =>
        category === "Groceries" ? "Groceries" : category,
    },
  );
}

describe("createBudgetRulesCopy", () => {
  it("localizes rule summaries with category labels", () => {
    const copy = enRulesCopy();
    expect(
      copy.ruleSummary({ payeeContains: "rewe", category: "Groceries" }),
    ).toBe("“rewe” → Groceries");
  });

  it("builds a calm most-active footnote with shortened payees", () => {
    const copy = enRulesCopy();
    expect(
      copy.mostActiveLine([
        { payee: "REWE", count: 4 },
        { payee: "Netflix", count: 2 },
      ]),
    ).toBe("Most active: REWE (4×), Netflix (2×)");
    expect(
      copy.mostActiveLine([
        {
          payee:
            "Rundfunk 07.2026 - 09.2026 Beitragsnr. 123456789 EREF: 123456789",
          count: 1,
        },
      ]),
    ).toBe("Most active: Rundfunk 07.2026 - 09.2026 (1×)");
  });
});
