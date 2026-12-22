import { describe, expect, it } from "vitest";

import {
  isAskProtectedPlaceholderLabel,
  normalizeArt9PlaceholderProbe,
  protectedCategoryLabel,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import { budgetCustomCategoriesPatchSchema } from "@/lib/validations/budget-custom-categories";
import {
  budgetRuleCreateSchema,
  budgetRulePatchSchema,
  budgetRulesAcceptSuggestionsSchema,
} from "@/lib/validations/budget-rules";
import {
  budgetEntryReclassifySchema,
  budgetTransactionCreateSchema,
} from "@/lib/validations/captain";
import { householdContractWriteSchema } from "@/lib/validations/contracts";

const accountId = "00000000-0000-4000-8000-000000000001";

function dePlaceholder(n = 1): string {
  return `${protectedCategoryLabel("de")} ${n}`;
}

describe("isAskProtectedPlaceholderLabel bypass hardening", () => {
  const base = protectedCategoryLabel("de");

  const bypassVariants = [
    `${base} #3`,
    `„${base} 3“`,
    `${base} 3.`,
    `${base}3`,
    `${base} (3)`,
    `${"Geschützte Kategorie".normalize("NFD")} 3`,
    `${base}  3`,
  ];

  for (const sample of bypassVariants) {
    it(`rejects bypass variant: ${sample}`, () => {
      expect(isAskProtectedPlaceholderLabel(sample)).toBe(true);
    });
  }

  it("rejects RU placeholder with е instead of ё", () => {
    const ruWithE = "Защищенная категория 2";
    expect(isAskProtectedPlaceholderLabel(ruWithE)).toBe(true);
  });

  it("rejects RU uppercase placeholder with Ё before lowercasing", () => {
    const ruUpperYo = "ЗАЩИЩЁННАЯ КАТЕГОРИЯ 12";
    expect(isAskProtectedPlaceholderLabel(ruUpperYo)).toBe(true);
    expect(
      budgetTransactionCreateSchema.safeParse({
        date: "2026-08-12",
        amount: 10,
        category: ruUpperYo,
        accountId,
      }).success,
    ).toBe(false);
  });

  it("accepts real category names", () => {
    expect(isAskProtectedPlaceholderLabel("Groceries")).toBe(false);
    expect(isAskProtectedPlaceholderLabel("Gesundheit & Medizin")).toBe(false);
  });

  it("matches every locale base label with index", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const label = `${protectedCategoryLabel(locale)} 1`;
      expect(isAskProtectedPlaceholderLabel(label)).toBe(true);
      expect(normalizeArt9PlaceholderProbe(label).length).toBeGreaterThan(3);
    }
  });
});

describe("Art.9 placeholder write guards", () => {
  const placeholder = dePlaceholder(1);
  const placeholderPayee = dePlaceholder(2);

  const writePaths: Array<{
    name: string;
    parse: (payload: unknown) => { success: boolean };
  }> = [
    {
      name: "budgetTransactionCreate",
      parse: (payload) => budgetTransactionCreateSchema.safeParse(payload),
    },
    {
      name: "budgetRuleCreate category",
      parse: (payload) => budgetRuleCreateSchema.safeParse(payload),
    },
    {
      name: "budgetRulePatch",
      parse: (payload) => budgetRulePatchSchema.safeParse(payload),
    },
    {
      name: "budgetRulesAcceptSuggestions",
      parse: (payload) => budgetRulesAcceptSuggestionsSchema.safeParse(payload),
    },
    {
      name: "budgetEntryReclassify",
      parse: (payload) => budgetEntryReclassifySchema.safeParse(payload),
    },
    {
      name: "householdContractWrite category",
      parse: (payload) => householdContractWriteSchema.safeParse(payload),
    },
    {
      name: "householdContractWrite displayName",
      parse: () =>
        householdContractWriteSchema.safeParse({
          displayName: placeholder,
        }),
    },
    {
      name: "budgetCustomCategoriesPatch",
      parse: (payload) => budgetCustomCategoriesPatchSchema.safeParse(payload),
    },
  ];

  for (const { name, parse } of writePaths) {
    it(`rejects Ask placeholder on ${name}`, () => {
      let payload: unknown;
      switch (name) {
        case "budgetTransactionCreate":
          payload = {
            date: "2026-08-12",
            amount: 10,
            category: placeholder,
            accountId,
          };
          break;
        case "budgetRuleCreate category":
          payload = {
            payeeContains: "rewe",
            category: placeholder,
          };
          break;
        case "budgetRulePatch":
          payload = { category: placeholder };
          break;
        case "budgetRulesAcceptSuggestions":
          payload = {
            suggestions: [
              {
                action: "create",
                payeeContains: "rewe",
                category: placeholder,
                flow: "expense",
                clusterId: "c-1",
              },
            ],
          };
          break;
        case "budgetEntryReclassify":
          payload = {
            year: 2026,
            category: placeholder,
            entryKind: "variable",
            newKind: "fixed",
            scope: "month",
            month: 8,
          };
          break;
        case "householdContractWrite category":
          payload = { displayName: "Miete", category: placeholder };
          break;
        case "budgetCustomCategoriesPatch":
          payload = {
            categories: [
              {
                label: placeholder,
                flow: "expense",
                defaultKind: "variable",
                defaultRecurrence: "monthly",
              },
            ],
          };
          break;
        default:
          payload = {};
      }
      if (name === "householdContractWrite displayName") {
        expect(parse({ displayName: placeholder }).success).toBe(false);
        return;
      }
      if (name === "budgetCustomCategoriesPatch") {
        const customParsed =
          budgetCustomCategoriesPatchSchema.safeParse(payload);
        expect(customParsed.success).toBe(false);
        if (!customParsed.success) {
          expect(
            customParsed.error.issues.some((issue) =>
              issue.path.includes("label"),
            ),
          ).toBe(true);
        }
        return;
      }
      expect(parse(payload).success).toBe(false);
    });
  }

  it("allows bare protected-category base labels without an index", () => {
    expect(isAskProtectedPlaceholderLabel("Protected Category")).toBe(false);
    expect(isAskProtectedPlaceholderLabel("Beskyttet kategori")).toBe(false);
    expect(isAskProtectedPlaceholderLabel("Categoria protegida")).toBe(false);
    expect(
      budgetCustomCategoriesPatchSchema.safeParse({
        categories: [
          {
            label: "Protected Category",
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects placeholder payeeContains on rule create", () => {
    expect(
      budgetRuleCreateSchema.safeParse({
        payeeContains: placeholderPayee,
        category: "Groceries",
      }).success,
    ).toBe(false);
  });
});
