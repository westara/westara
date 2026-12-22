import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  ASK_STEP_KEYS,
  ASK_TOOL_STEP,
  askStepForTool,
  buildAskSteps,
} from "@/lib/captain/ai/ai-ask-steps-shared";
import { AI_READ_TOOL_NAMES } from "@/lib/captain/ai/ai-tools-shared";

const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

function readSteps(locale: string): Record<string, string> {
  const file = path.join(
    path.resolve(__dirname, "../../.."),
    "messages",
    `${locale}.json`,
  );
  return JSON.parse(readFileSync(file, "utf8")).aiAssistant.steps;
}

const BANNED = /web|such|search|news|\bX\b/i;

describe("ask steps (P4)", () => {
  it("maps every read tool to a step; unknown tools get the generic one", () => {
    expect(Object.keys(ASK_TOOL_STEP).sort()).toEqual(
      [...AI_READ_TOOL_NAMES].sort(),
    );
    for (const name of AI_READ_TOOL_NAMES) {
      expect(ASK_STEP_KEYS).toContain(askStepForTool(name));
    }
    expect(askStepForTool("search_web")).toBe("readingView");
  });

  it("contracts mode starts with „Prüfe Verträge“; no calls means the generic step", () => {
    expect(
      buildAskSteps({
        calls: [{ name: "query_rules", done: true }],
        mode: "contracts",
      }).map((step) => step.key),
    ).toEqual(["checkingContracts", "readingRules"]);
    expect(buildAskSteps({ calls: [] })).toEqual([
      { key: "readingView", done: false },
    ]);
    expect(
      buildAskSteps({ calls: [], pendingKey: "explainingFigure" }),
    ).toEqual([{ key: "explainingFigure", done: false }]);
    // Repeated calls collapse to one chip; it stays running until all are done.
    expect(
      buildAskSteps({
        calls: [
          { name: "query_actuals", done: true },
          { name: "query_actuals", done: false },
        ],
      }),
    ).toEqual([{ key: "readingBookings", done: false }]);
  });

  it("DE and EN labels exist for every step and name no web, news or search", () => {
    for (const locale of ["de", "en"] as const) {
      const labels = readSteps(locale);
      for (const key of ASK_STEP_KEYS) {
        const label = labels[key];
        expect(label, `${locale}.${key}`).toBeTruthy();
        expect(label).not.toMatch(BANNED);
      }
    }
    expect(readSteps("de").checkingContracts).toBe("Prüfe Verträge");
    expect(readSteps("de").readingView).toBe("Lese die Daten dieser Ansicht");
    expect(readSteps("en").checkingContracts).toBe("Checking contracts");
  });

  it("every locale translates every step", () => {
    for (const locale of LOCALES) {
      const labels = readSteps(locale);
      for (const key of ASK_STEP_KEYS) {
        expect(labels[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });
});
