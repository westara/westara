import { describe, expect, it } from "vitest";

import { budgetCategoryEmoji } from "@/lib/captain/budget/budget-category-icons-shared";
import { resolveBudgetCategoryLabel } from "@/lib/captain/budget/budget-category-label-shared";
import da from "@/messages/da.json";
import de from "@/messages/de.json";
import el from "@/messages/el.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";

const catalogs = { da, de, el, en, es, fr, it: it_, nl, pl, pt, ru };

describe("cash_spent label (PR #56 S2-2)", () => {
  for (const [locale, messages] of Object.entries(catalogs)) {
    it(`${locale}: maps cash_spent to cash.categoryName, never the raw key`, () => {
      const name = (messages as { cash: { categoryName: string } }).cash
        .categoryName;
      const label = resolveBudgetCategoryLabel(
        "cash_spent",
        (key) => `budget.${key}`,
        (key) => (key === "categoryName" ? name : key),
      );
      expect(label).toBe(name);
      expect(label).not.toContain("cash_spent");
    });
  }

  it("leaves other categories on the budget catalog", () => {
    expect(
      resolveBudgetCategoryLabel(
        "Groceries",
        (k) => `B:${k}`,
        (k) => `C:${k}`,
      ),
    ).toMatch(/^B:categories\./);
  });

  it("has its own emoji", () => {
    expect(budgetCategoryEmoji("cash_spent")).toBe("💶");
  });
});
