import { describe, expect, it } from "vitest";

import { budgetRowRuleNames } from "@/lib/captain/budget/budget-row-rule-names-shared";
import { payeeMatchesRule } from "@/lib/captain/budget/budget-rules-shared";

describe("names a rule from a booking can look for", () => {
  it.each([
    ["Cafe Beispiel 46/Musterweg 7/Neuberg", "cafe beispiel"],
    ["REWE SAGT DANKE 12345678", "rewe"],
    ["dm-drogerie markt 2416 Neuberg", "dm-drogerie"],
    ["K-Eta KR Seoul", "k-eta kr seoul"],
    ["Friseur Beispiel", "friseur beispiel"],
    ["Max Beispiel", "max beispiel"],
    ["PAYPAL *SPOTIFY", "spotify"],
    ["Deutsche Bahn", "deutsche bahn"],
    ["Star Tankstelle", "star tankstelle"],
    ["Shop Apotheke", "shop apotheke"],
    ["Markt Apotheke", "markt apotheke"],
    ["Miete Januar", "miete januar"],
    ["Kita Gebuehr", "kita gebuehr"],
  ])("offers a safe name first for %s", (payee, first) => {
    expect(budgetRowRuleNames(payee).first).toBe(first);
  });

  it("only offers names that match the booking itself", () => {
    for (const payee of [
      "K-Eta KR Seoul",
      "Cafe Beispiel 46/Musterweg 7/Neuberg",
      "Stadtwerke Neuberg GmbH",
    ]) {
      const { names } = budgetRowRuleNames(payee);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) {
        expect(payeeMatchesRule(payee, name), name).toBe(true);
        expect(name.length).toBeLessThanOrEqual(32);
      }
    }
  });

  it("has nothing to offer without a name", () => {
    expect(budgetRowRuleNames("")).toEqual({ names: [], first: null });
  });
});
