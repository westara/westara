import { describe, expect, it } from "vitest";

import {
  localizedAccountSelectionLabel,
  localizedYearRangeLabel,
} from "@/lib/captain/core/filter-copy-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

function commonFilterTranslator(locale: "en" | "de") {
  const messages = locale === "de" ? deMessages : enMessages;
  return createTestNamespaceTranslator(
    messages.common.filters as Record<string, unknown>,
  );
}

describe("filter-copy-shared", () => {
  it("formats localized year ranges in English", () => {
    const t = commonFilterTranslator("en");
    expect(localizedYearRangeLabel([], (key, values) => t(key, values))).toBe(
      "All years",
    );
    expect(
      localizedYearRangeLabel([2020, 2022, 2024], (key, values) =>
        t(key, values),
      ),
    ).toBe("3 years");
  });

  it("formats localized year ranges in German", () => {
    const t = commonFilterTranslator("de");
    expect(localizedYearRangeLabel([], (key, values) => t(key, values))).toBe(
      "Alle Jahre",
    );
    expect(
      localizedYearRangeLabel([2020, 2022, 2024], (key, values) =>
        t(key, values),
      ),
    ).toBe("3 Jahre");
  });

  it("formats localized account selection labels", () => {
    const en = commonFilterTranslator("en");
    expect(
      localizedAccountSelectionLabel(["A", "B", "C"], (key, values) =>
        en(key, values),
      ),
    ).toBe("3 accounts");

    const de = commonFilterTranslator("de");
    expect(
      localizedAccountSelectionLabel(["A", "B", "C"], (key, values) =>
        de(key, values),
      ),
    ).toBe("3 Konten");
  });
});
