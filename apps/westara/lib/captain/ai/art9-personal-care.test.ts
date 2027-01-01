/** Medical stays protected, Personal Care is an ordinary category. */
import { describe, expect, it } from "vitest";
import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import {
  budgetCategoryDisplayLabel,
  createAskArt9ModelMaskState,
  maskAskPayloadForModel,
  userMessageNamesCategory,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import { opsSubcategoryLabel } from "@/lib/ops/ops-subcategory-labels-shared";

describe("medical and personal care", () => {
  it.each(CAPTAIN_LOCALES)("reads both labels right in %s", (locale) => {
    const medical = budgetCategoryDisplayLabel("Health & Medical", locale);
    const care = budgetCategoryDisplayLabel("Personal Care", locale);
    expect(care).not.toBe(medical);
    expect(isArt9ExcludedCategory(medical)).toBe(true);
    expect(isArt9ExcludedCategory(care)).toBe(false);
    for (const key of [
      "personalCareDrugstore",
      "personalCareGrooming",
      "personalCareWellness",
    ]) {
      const label = opsSubcategoryLabel(key, locale);
      expect(isArt9ExcludedCategory(label), label).toBe(false);
    }
  });

  it("keeps the stored category protected", () => {
    expect(isArt9ExcludedCategory("Health & Medical")).toBe(true);
    expect(isArt9ExcludedCategory("Personal Care")).toBe(false);
  });

  it("leaves drugstores and hairdressers alone, not pharmacies or nursing", () => {
    for (const payee of [
      "dm",
      "dm-drogerie markt",
      "Rossmann",
      "Müller Drogerie",
      "Douglas",
      "Sephora",
      "Friseur Max",
      "Day Spa",
    ]) {
      expect(matchesArt9CustomLabel(payee), payee).toBe(false);
    }
    for (const label of [
      "Apotheke",
      "DocMorris",
      "Zahnarzt",
      "Pflege",
      "Pflegeheim",
      "Drogerie & Pflegeheim",
    ]) {
      expect(matchesArt9CustomLabel(label), label).toBe(true);
    }
  });

  it("answers when the captain names it, by today's label or an older word", () => {
    for (const message of [
      "Wie viel ging an Arzt & Apotheke?",
      "Was habe ich für Gesundheit ausgegeben?",
    ]) {
      expect(userMessageNamesCategory(message, "Health & Medical", "de")).toBe(
        true,
      );
    }
    expect(
      userMessageNamesCategory("Drogerie im Mai?", "Health & Medical", "de"),
    ).toBe(false);
  });

  it("masks medical rows for the AI and passes personal care through", () => {
    const masked = JSON.stringify(
      maskAskPayloadForModel(
        {
          rows: [
            { category: "Health & Medical", payee: "Dr. Weber", amount: 80 },
            { category: "Personal Care", payee: "Rossmann", amount: 12 },
          ],
        },
        { locale: "de", latestUserMessage: "Was war teuer?" },
        createAskArt9ModelMaskState(),
      ),
    );
    expect(masked).not.toContain("Health & Medical");
    expect(masked).not.toContain("Dr. Weber");
    expect(masked).toContain("Personal Care");
    expect(masked).toContain("Rossmann");
  });
});
