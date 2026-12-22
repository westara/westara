import { describe, expect, it } from "vitest";

import { validateOverviewPhrase } from "@/lib/captain/ai/overview-insights-validate-shared";

const NUM = "+20,00 €";

describe("validateOverviewPhrase", () => {
  it("accepts a clean, view-neutral sentence with the exact number", () => {
    expect(
      validateOverviewPhrase(
        "Im September lagen die Ausgaben für Lebensmittel +20,00 € über dem Plan.",
        [NUM],
      ),
    ).toEqual({
      ok: true,
      text: "Im September lagen die Ausgaben für Lebensmittel +20,00 € über dem Plan.",
    });
  });

  it.each([
    [
      "changed number",
      "Lebensmittel lagen +21,00 € über dem Plan.",
      "missing_number",
    ],
    [
      "extra digit",
      "Lebensmittel lagen +20,00 € über dem Plan, 3 Mal.",
      "extra_digit",
    ],
    [
      "banned word",
      "Du solltest Lebensmittel um +20,00 € senken.",
      "banned_word",
    ],
    ["DE possessive", "Deine Abos kosten +20,00 € pro Jahr.", "possessive"],
    ["EN possessive", "Your plan was +20,00 € over.", "possessive"],
    ["markup", "Lebensmittel lagen **+20,00 €** über dem Plan.", "markup"],
    ["empty", "   ", "empty"],
    [
      "too long",
      `Lebensmittel lagen +20,00 € über dem Plan${" und so weiter".repeat(10)}.`,
      "too_long",
    ],
  ])("rejects %s", (_label, text, reason) => {
    const result = validateOverviewPhrase(text, [NUM]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe(reason);
  });

  it("rejects EN advice words", () => {
    for (const text of [
      "You should cut +20,00 € from groceries.",
      "We recommend saving +20,00 €.",
      "+20,00 € may be deductible.",
    ]) {
      expect(validateOverviewPhrase(text, [NUM]).ok).toBe(false);
    }
  });
});
