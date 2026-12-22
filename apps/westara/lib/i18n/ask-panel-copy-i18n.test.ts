import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const appRoot = path.resolve(__dirname, "../..");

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

const MODES = [
  "bridge",
  "budget",
  "equities",
  "household",
  "contracts",
] as const;

type Starter = { tag: string; q: string };

type AskCopy = {
  starters: Record<string, Starter[]>;
  followUps: Record<string, string[]>;
  purpose: string;
  steps: Record<string, string>;
  errorTitle: string;
  errorBody: string;
};

function ask(locale: string): AskCopy {
  return JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  ).aiAssistant;
}

/** LEGAL-GUARDRAILS §3: describe, don't prescribe. */
const BANNED =
  /Risiko|solltest|empfehl|\bkaufen\b|\bverkaufen\b|\bhalten\b|\brisk|\bshould\b|recommend/i;

describe("Ask panel copy (P4)", () => {
  it("every locale has 3 {tag,q} starters and 4 follow-ups per mode", () => {
    for (const locale of LOCALES) {
      const copy = ask(locale);
      for (const mode of MODES) {
        const starters = copy.starters?.[mode];
        expect(starters, `${locale}.starters.${mode}`).toHaveLength(3);
        for (const starter of starters ?? []) {
          expect(starter.tag, `${locale}.${mode}.tag`).toBeTruthy();
          expect(starter.q, `${locale}.${mode}.q`).toBeTruthy();
        }
        const followUps = copy.followUps?.[mode];
        expect(followUps, `${locale}.followUps.${mode}`).toHaveLength(4);
        for (const item of followUps ?? []) expect(item).toBeTruthy();
      }
    }
  });

  it("DE and EN starters, follow-ups and panel lines never prescribe", () => {
    for (const locale of ["de", "en"] as const) {
      const copy = ask(locale);
      const lines = [
        copy.purpose,
        copy.errorTitle,
        copy.errorBody,
        ...Object.values(copy.steps),
        ...MODES.flatMap((mode) => [
          ...copy.starters[mode].flatMap((s) => [s.tag, s.q]),
          ...copy.followUps[mode],
        ]),
      ];
      for (const line of lines) {
        expect(line, `${locale}: ${line}`).not.toMatch(BANNED);
      }
    }
  });

  it("DE bridge starters match Design's copy", () => {
    expect(ask("de").starters.bridge).toEqual([
      {
        tag: "Ausgaben",
        q: "Welche Kategorie liegt am weitesten über dem Plan?",
      },
      {
        tag: "Verträge",
        q: "Was kosten alle laufenden Verträge zusammen pro Jahr?",
      },
      {
        tag: "Anlagen",
        q: "Was hat das Vermögen in den letzten 30 Tagen bewegt?",
      },
    ]);
  });
});
