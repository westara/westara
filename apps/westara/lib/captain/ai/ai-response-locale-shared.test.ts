import { describe, expect, it } from "vitest";

import {
  aiInsightsUserPromptTail,
  aiModelWriteInLanguageLine,
  captainLocaleForAi,
} from "@/lib/captain/ai/ai-response-locale-shared";

describe("aiModelWriteInLanguageLine", () => {
  it("names Spanish for es UI locale", () => {
    expect(captainLocaleForAi("es-ES")).toBe("es");
    expect(aiModelWriteInLanguageLine("es")).toContain("Spanish");
  });

  it("uses German instruction for de", () => {
    expect(aiModelWriteInLanguageLine("de")).toContain("Deutsch");
  });
});

describe("aiInsightsUserPromptTail", () => {
  it("asks for Italian output when locale is it", () => {
    expect(aiInsightsUserPromptTail("it")).toContain("Italian");
  });
});
