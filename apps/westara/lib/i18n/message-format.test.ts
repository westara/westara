import { describe, expect, it } from "vitest";
import { formatMessage, formatMessageParts } from "@/lib/i18n/message-format";
import householdDe from "@/lib/i18n/namespace-snippets/household-de.json";
import householdEn from "@/lib/i18n/namespace-snippets/household-en.json";

describe("formatMessageParts", () => {
  it("keeps plain text as a single part", () => {
    expect(formatMessageParts("No placeholders")).toEqual([
      { type: "text", value: "No placeholders" },
    ]);
  });

  it("keeps terms and privacy slots in checkout consent copy", () => {
    for (const template of [
      householdEn.household.billing.withdrawalConsentCombined,
      householdDe.household.billing.withdrawalConsentCombined,
    ]) {
      const keys = formatMessageParts(template)
        .filter((part) => part.type === "var")
        .map((part) => part.key);
      expect(keys).toEqual(["terms", "privacy"]);
    }
  });

  it("splits terms and privacy placeholders", () => {
    expect(
      formatMessageParts("Confirm (§ 356(5) BGB) — {terms} · {privacy}"),
    ).toEqual([
      { type: "text", value: "Confirm (§ 356(5) BGB) — " },
      { type: "var", key: "terms" },
      { type: "text", value: " · " },
      { type: "var", key: "privacy" },
    ]);
  });
});

describe("formatMessage", () => {
  it("substitutes known vars and leaves unknown braces", () => {
    expect(formatMessage("See {terms} and {privacy}", { terms: "AGB" })).toBe(
      "See AGB and {privacy}",
    );
  });
});
