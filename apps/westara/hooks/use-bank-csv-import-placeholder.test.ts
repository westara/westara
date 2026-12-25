import { describe, expect, it } from "vitest";

import { bankBalancePlaceholder } from "@/hooks/use-bank-csv-import";

describe.each(["de-DE", "en-DE", "fr-FR"])(
  "bank balance placeholder (%s)",
  (formatLocale) => {
    it("uses European input separators", () => {
      expect(bankBalancePlaceholder(formatLocale)).toBe("0,00");
    });
  },
);
