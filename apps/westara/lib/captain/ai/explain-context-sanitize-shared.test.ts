import { describe, expect, it } from "vitest";
import { explainKpiInputSchema } from "@/lib/captain/ai/ai-tools-shared";
import {
  explainContextStringMin1,
  sanitizeExplainContextString,
  stripExplainContextControlChars,
} from "@/lib/captain/ai/explain-context-sanitize-shared";

describe("explain context sanitize", () => {
  it("strips control characters and caps length", () => {
    const bell = "\u0007";
    const dirty = `Rent${bell}${"x".repeat(100)}`;
    const sanitized = sanitizeExplainContextString(dirty);
    expect(sanitized).toHaveLength(80);
    expect(sanitized).not.toContain(bell);
  });

  it("parses category-gravity with sanitized strings", () => {
    const parsed = explainKpiInputSchema.parse({
      topic: "category-gravity",
      category: "  rent\u0001 ",
      categoryLabel: "Miete",
      weightPct: 10,
      variance: 0,
    });
    if (parsed.topic !== "category-gravity") throw new Error("wrong topic");
    expect(parsed.category).toBe("rent");
    expect(parsed.categoryLabel).toBe("Miete");
  });

  it("rejects empty strings after sanitize", () => {
    expect(() => explainContextStringMin1.parse("\u0000")).toThrow();
  });

  it("stripExplainContextControlChars removes ascii control", () => {
    expect(stripExplainContextControlChars("a\u0001b")).toBe("ab");
  });

  it("strips bidi and zero-width characters", () => {
    const zwsp = "\u200B";
    const bidi = "\u202E";
    const dirty = `Rent${zwsp}${bidi}Miete`;
    const sanitized = sanitizeExplainContextString(dirty);
    expect(sanitized).toBe("RentMiete");
  });
});
