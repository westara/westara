import { describe, expect, it } from "vitest";

import {
  ASK_SOURCE_PATHS,
  ASK_SOURCE_PERIOD_PATHS,
  AskSourceRegistry,
  askAnswerHasMore,
  closeStreamingAskMarkdown,
  formatAskNumberToken,
  isAskSourceLine,
  isAskTableAllowed,
  normalizeAskAnswerListMarkers,
  preprocessAskAnswerMarkdown,
  sanitizeAskHref,
  splitAskMarkers,
  splitAskNumberSpans,
  stripLoneInlineCodeNumbers,
} from "@/lib/captain/ai/ai-answer-markdown-shared";

const numbers = (text: string) =>
  splitAskNumberSpans(text)
    .filter((segment) => segment.number)
    .map((segment) => segment.text);

describe("path allowlist", () => {
  it("keeps the eight in-app pages and drops everything else", () => {
    expect([...ASK_SOURCE_PATHS]).toEqual([
      "/bridge",
      "/accounts",
      "/fleet",
      "/log",
      "/budget",
      "/budget/spend",
      "/budget/contracts",
      "/budget/rules",
    ]);
    for (const href of ASK_SOURCE_PATHS) {
      expect(sanitizeAskHref(href)).toBe(href);
    }
    for (const bad of [
      "https://example.com/budget",
      "http://westara.io/bridge",
      "//evil.example/budget",
      "javascript:alert(1)",
      "/settings",
      "/budget/../settings",
      "/api/ai/chat",
      "budget",
      "",
      null,
    ]) {
      expect(sanitizeAskHref(bad), String(bad)).toBeNull();
    }
  });

  it("keeps only the params each page reads; folds YYYY-MM", () => {
    expect([...ASK_SOURCE_PERIOD_PATHS]).toEqual(["/budget", "/budget/spend"]);
    expect(sanitizeAskHref("/budget/spend?year=2026&month=9")).toBe(
      "/budget/spend?year=2026&month=9",
    );
    expect(sanitizeAskHref("/budget/spend?month=2026-09")).toBe(
      "/budget/spend?year=2026&month=9",
    );
    expect(sanitizeAskHref("/budget?month=9")).toBe("/budget");
    expect(sanitizeAskHref("/budget?year=2026&month=13")).toBe(
      "/budget?year=2026",
    );
    expect(sanitizeAskHref("/log?year=2026&month=9")).toBe("/log?year=2026");
    expect(sanitizeAskHref("/bridge?month=2026-09&utm=x")).toBe("/bridge");
    expect(sanitizeAskHref("/fleet/")).toBe("/fleet");
  });

  it("carries the view's person filter only when it is me or a member id", () => {
    expect(sanitizeAskHref("/budget", { person: "me" })).toBe(
      "/budget?person=me",
    );
    expect(
      sanitizeAskHref("/fleet?person=me", {
        person: "8f14e45f-ceea-4e7a-9b1d-2a3c4d5e6f70",
      }),
    ).toBe("/fleet?person=8f14e45f-ceea-4e7a-9b1d-2a3c4d5e6f70");
    expect(sanitizeAskHref("/fleet", { person: "all" })).toBe("/fleet");
  });
});

describe("source lines", () => {
  it("detects links-only paragraphs with an optional short label", () => {
    expect(
      isAskSourceLine([
        { kind: "text", text: "Quellen: " },
        { kind: "link" },
        { kind: "text", text: " · " },
        { kind: "link" },
      ]),
    ).toBe(true);
    expect(isAskSourceLine([{ kind: "link" }])).toBe(true);
    expect(
      isAskSourceLine([
        { kind: "text", text: "Mehr dazu unter " },
        { kind: "link" },
      ]),
    ).toBe(false);
    expect(
      isAskSourceLine([{ kind: "link" }, { kind: "text", text: " und mehr" }]),
    ).toBe(false);
    expect(isAskSourceLine([{ kind: "text", text: "Quellen:" }])).toBe(false);
    expect(isAskSourceLine([{ kind: "other" }, { kind: "link" }])).toBe(false);
  });
});

describe("markers", () => {
  it("splits [n] markers and numbers sources by first appearance", () => {
    expect(splitAskMarkers("Wohnen 1.150,00 € [1], Plan [12]")).toEqual([
      { kind: "text", text: "Wohnen 1.150,00 € " },
      { kind: "marker", n: 1 },
      { kind: "text", text: ", Plan " },
      { kind: "marker", n: 12 },
    ]);
    const registry = new AskSourceRegistry();
    expect(registry.add("/budget/spend", "Ausgaben")).toBe(1);
    expect(registry.add("/budget", "Plan")).toBe(2);
    expect(registry.add("/budget/spend", "Ausgaben · September")).toBe(1);
    expect(registry.get(2)).toEqual({ href: "/budget", label: "Plan" });
    expect(registry.get(9)).toBeNull();
    expect(registry.size).toBe(2);
  });
});

describe("number spans", () => {
  it("DE money and percent", () => {
    expect(
      numbers(
        "+1.798,45 € übrig, Einnahmen 1.234,56 €, 96,1 % genutzt, −21,90 € und 1\u202f234,56 €.",
      ),
    ).toEqual([
      "+1.798,45\u00a0€",
      "1.234,56\u00a0€",
      "96,1\u00a0%",
      "−21,90\u00a0€",
      "1\u202f234,56\u00a0€",
    ]);
  });

  it("EN money and percent", () => {
    expect(numbers("Spent €1,234.56, used 96.1%, refund -€12.50, $40")).toEqual(
      ["€\u00a01,234.56", "96.1\u00a0%", "-€\u00a012.50", "$\u00a040"],
    );
  });

  it("leaves years, counts and markers alone", () => {
    expect(numbers("Im Jahr 2026 gab es 3 Buchungen [2] am 12.09.")).toEqual(
      [],
    );
  });
});

describe("tables, streaming, more", () => {
  it("tables only with 2–4 body rows and ≤ 3 columns", () => {
    expect(isAskTableAllowed(1, 2)).toBe(false);
    expect(isAskTableAllowed(2, 3)).toBe(true);
    expect(isAskTableAllowed(4, 3)).toBe(true);
    expect(isAskTableAllowed(5, 2)).toBe(false);
    expect(isAskTableAllowed(3, 4)).toBe(false);
  });

  it("closes what a half-streamed reply leaves open", () => {
    expect(closeStreamingAskMarkdown("**+1.798,45 € sind")).toBe(
      "**+1.798,45 € sind**",
    );
    expect(closeStreamingAskMarkdown("Lead.\n\n**")).toBe("Lead.\n\n");
    expect(closeStreamingAskMarkdown("Lead.\n\n###")).toBe("Lead.\n\n");
    expect(closeStreamingAskMarkdown("Quellen: [Ausgaben](/budget/sp")).toBe(
      "Quellen: ",
    );
    expect(closeStreamingAskMarkdown("Wohnen [1]")).toBe("Wohnen [1]");
    expect(closeStreamingAskMarkdown("**fett** fertig.")).toBe(
      "**fett** fertig.",
    );
  });

  it("offers „Mehr Infos“ only when the answer exceeds ~8 lines", () => {
    expect(askAnswerHasMore("**+1.798,45 € übrig.**")).toBe(false);
    const short = Array.from({ length: 8 }, (_, i) => `- Zeile ${i}`).join(
      "\n",
    );
    expect(askAnswerHasMore(short)).toBe(false);
    const long = Array.from({ length: 9 }, (_, i) => `- Zeile ${i}`).join("\n");
    expect(askAnswerHasMore(long)).toBe(true);
  });

  it("strips lone inline code around numbers", () => {
    expect(stripLoneInlineCodeNumbers("Antwort: `53,6 %`.")).toBe(
      "Antwort: 53,6 %.",
    );
  });

  it("binds number and unit with NBSP and U+2212 minus", () => {
    expect(formatAskNumberToken("96,1 %")).toBe("96,1\u00a0%");
    expect(formatAskNumberToken("-150 %")).toBe("−150\u00a0%");
    expect(formatAskNumberToken("9.991,90 €")).toContain("\u00a0€");
  });

  it("gives a lone bold section label its own paragraph", () => {
    expect(
      preprocessAskAnswerMarkdown(
        "Lead über Plan.\n**Kennzahlen**\n- Ist: 180 €\n**Einordnung:**\n- Einmalig.",
      ),
    ).toBe(
      "Lead über Plan.\n\n**Kennzahlen**\n\n- Ist: 180 €\n\n**Einordnung:**\n\n- Einmalig.",
    );
    // Already separated, inline bold and bold with trailing text stay as-is.
    const tidy = "**+180 € Ist.** Kurz.\n\n**Kennzahlen**\n\n- **180 €** Ist";
    expect(preprocessAskAnswerMarkdown(tidy)).toBe(tidy);
    expect(preprocessAskAnswerMarkdown("Lead\n**180 €** über Plan")).toBe(
      "Lead\n**180 €** über Plan",
    );
    // An all-bold lead on line 1 keeps its follow-on text.
    expect(preprocessAskAnswerMarkdown("**+180 € Ist.**\nKurz.")).toBe(
      "**+180 € Ist.**\nKurz.",
    );
  });

  it("normalizes bullet characters to markdown lists", () => {
    const raw = "Lead\n\n• Einnahmen 1 €\n· Ausgaben 2 €\n– Vergleich 3 %";
    expect(normalizeAskAnswerListMarkers(raw)).toBe(
      "Lead\n\n- Einnahmen 1 €\n- Ausgaben 2 €\n- Vergleich 3 %",
    );
    expect(preprocessAskAnswerMarkdown("• `53,6 %`")).toBe("- 53,6 %");
  });
});
