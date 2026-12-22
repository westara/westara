import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children?: unknown;
    [key: string]: unknown;
  }) => {
    const { onClick: _onClick, ...attrs } = rest;
    return createElement("a", { href, ...attrs }, children as never);
  },
}));

import {
  AiAnswerMarkdown,
  ASK_ANSWER_ALLOWED_ELEMENTS,
} from "@/components/captain/intelligence/ai-answer-markdown";

/** Synthetic household „Mara“ + „Tom“ (mock `ANSWER_MD`, Design 08.10.2026). */
const SAMPLE = [
  "**+1.798,45 € sind im September übrig geblieben.** Einnahmen 4.872,80 €, Ausgaben 3.074,35 €.",
  "",
  "### Einnahmen",
  "- Gehälter Mara und Tom: **4.600,00 €** [1]",
  "- Kindergeld: **255,00 €** [1]",
  "- Dividenden und Zinsen: **17,80 €** [3]",
  "",
  "Quellen: [Ausgaben · September](/budget/spend?year=2026&month=9) · [Budget · September](/budget?year=2026&month=9) · [Depot](/fleet)",
  "",
  "### Ausgaben",
  "- Wohnen: **1.150,00 €**, größter Posten [1]",
  "- Lebensmittel: **741,90 €**, **+21,90 €** über dem Plan [2]",
  "- Kleidung: **112,75 €**, **+22,75 €** über dem Plan [2]",
  "",
  "Quellen: [Ausgaben · September](/budget/spend?year=2026&month=9) · [Budget · September](/budget?year=2026&month=9)",
  "",
  "### Plan",
  "- **96,1 %** des September-Plans genutzt [2]",
  "",
  "Quellen: [Budget · September](/budget?year=2026&month=9)",
].join("\n");

const render = (markdown: string, person?: string) =>
  renderToStaticMarkup(
    createElement(AiAnswerMarkdown, {
      markdown,
      person,
      sourceAria: (n: number, label: string) => `Quelle ${n}: ${label}`,
    }),
  );

function tagNames(html: string): string[] {
  return [...html.matchAll(/<([a-z][a-z0-9]*)\b/g)].map((m) => m[1] ?? "");
}

const ALLOWED = new Set<string>([
  ...ASK_ANSWER_ALLOWED_ELEMENTS,
  "div",
  "svg",
  "path",
]);

describe("AiAnswerMarkdown (P4 renderer)", () => {
  it("renders the sample answer", () => {
    expect(render(SAMPLE)).toMatchSnapshot();
  });

  it("uses only allowed tags; lead, sections, tabular numbers (no mono)", () => {
    const html = render(SAMPLE);
    for (const tag of tagNames(html)) {
      expect(ALLOWED.has(tag), tag).toBe(true);
    }
    expect(html).toContain('class="ask-lead"');
    expect(html.match(/<section class="ask-sec">/g)).toHaveLength(3);
    expect(html.match(/<h3>/g)).toHaveLength(3);
    expect(html).not.toMatch(/font-mono|ui-monospace/);
    for (const value of [
      "+1.798,45\u00a0€",
      "4.600,00\u00a0€",
      "+21,90\u00a0€",
    ]) {
      expect(html).toContain(`<span class="ask-num">${value}</span>`);
    }
    expect(html).toContain(`<span class="ask-num">96,1\u00a0%</span>`);
    expect(html).toContain('class="ask-srcline"');
  });

  it("turns • lines into a real list", () => {
    const html = render(
      "**−150 % Sparquote** – Kurz.\n\n**Kennzahlen**\n• Einnahmen 9.991,90 €\n• Ausgaben 24.984,60 €",
    );
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>");
    expect(html).not.toContain("• Einnahmen");
    expect(html).toContain('class="ask-sec-label"');
  });

  it("a bold section label right under the lead stays its own label", () => {
    const html = render(
      "Verkaufserlöse 180 € als einzige Kategorie über Plan.\n**Kennzahlen**\n- Geplant: 0 €\n- Ist: 180 €",
    );
    const lead = /<p class="ask-lead">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(lead).toContain("über Plan.");
    expect(lead).not.toContain("Kennzahlen");
    expect(html).toMatch(
      /<p class="ask-sec-label"><strong>Kennzahlen<\/strong><\/p>/,
    );
  });

  it("a bold section label after a list does not join the last item", () => {
    const html = render(
      "**Lead.**\n\n**Kennzahlen**\n- Ist: 180 €\n**Einordnung**\n- Einmalig.",
    );
    expect(html).not.toMatch(/180[^<]*<\/span>\s*<strong>Einordnung/);
    expect(html).toMatch(
      /<p class="ask-sec-label"><strong>Einordnung<\/strong><\/p>/,
    );
  });

  it("H1 / H2 become the one small heading", () => {
    const html = render("Lead.\n\n# Groß\n\nText\n\n## Mittel\n\nText");
    expect(html).not.toMatch(/<h[1245]/);
    expect(html.match(/<h3>/g)).toHaveLength(2);
  });

  it("a 6-row table unwraps, a 3-row table stays", () => {
    const head = "| Kategorie | Betrag |\n| --- | --- |";
    const row = (i: number) => `| Posten ${i} | ${i}0,00 € |`;
    const big = [head, ...[1, 2, 3, 4, 5, 6].map(row)].join("\n");
    const small = [head, ...[1, 2, 3].map(row)].join("\n");
    const bigHtml = render(`Lead.\n\n${big}`);
    expect(bigHtml).not.toContain("<table");
    expect(bigHtml).toContain("Posten 6");
    const smallHtml = render(`Lead.\n\n${small}`);
    expect(smallHtml).toContain('<table class="ask-table">');
    expect(smallHtml.match(/<tr>/g)).toHaveLength(4);
  });

  it("external and javascript: links render as text; raw HTML is dropped", () => {
    const html = render(
      "Siehe [extern](https://example.com/x) und [böse](javascript:alert(1)).\n\n<img src=x onerror=alert(1)> <b>roh</b>\n\n![Bild](/bild.png)",
    );
    expect(html).not.toMatch(/href="(https?:|javascript:)/);
    expect(html).toContain("extern");
    expect(html).toContain("böse");
    expect(html).not.toMatch(/<img|onerror|<b>/);
  });

  it("marker [2] links to the second source; an unmatched [9] disappears", () => {
    const html = render(
      "Lebensmittel **741,90 €** [2], Rest [9].\n\nQuellen: [Ausgaben](/budget/spend) · [Budget](/budget)",
    );
    expect(html).toMatch(
      /<a href="\/budget" class="ask-mk" aria-label="Quelle 2: Budget">2<\/a>/,
    );
    expect(html).not.toContain("[9]");
    expect(html).not.toMatch(/>9</);
  });

  it("carries the open view's person into source links", () => {
    const html = render("Lead.\n\nQuellen: [Ausgaben](/budget/spend)", "me");
    expect(html).toContain('href="/budget/spend?person=me"');
  });

  it("never shows raw markdown mid-stream", () => {
    const html = render("**+1.798,45 € sind im Sept");
    expect(html).not.toContain("**");
    expect(html).toContain("<strong>");
  });
});
