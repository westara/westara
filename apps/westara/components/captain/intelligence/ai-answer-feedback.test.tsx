/**
 * Static markup for the shared AI thumb. No jsdom — click behavior is the
 * route test plus the unlayered `[aria-pressed="true"]` paint in globals.css.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AiAnswerFeedback } from "@/components/captain/intelligence/ai-answer-feedback";

const source = readFileSync(
  path.resolve(__dirname, "./ai-answer-feedback.tsx"),
  "utf8",
);

const copy = {
  up: "Hilfreich",
  down: "Nicht hilfreich",
  thanks: "Danke",
  wrongBecause: "Warum?",
  reasons: {
    wrong_number: "Zahl",
    wrong_scope: "Umfang",
    not_helpful: "Nicht hilfreich",
    other: "Sonstiges",
  },
} as const;

describe("AiAnswerFeedback markup", () => {
  it("renders both thumbs ready to vote", () => {
    const html = renderToStaticMarkup(
      createElement(AiAnswerFeedback, {
        task: "overview_insights",
        fingerprint: "abcd1234",
        copy,
      }),
    );
    expect(html).toContain("ai-answer-feedback");
    expect(html).toContain('aria-label="Hilfreich"');
    expect(html).toContain('aria-label="Nicht hilfreich"');
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(2);
    expect(html).not.toMatch(/<button[^>]*\sdisabled[=\s>]/);
    expect(html).not.toContain("Danke");
    expect(html).not.toContain("Warum?");
    expect(source).toContain("ai-answer-feedback__reasons");
    expect(source).not.toContain("rounded-full");
  });

  it("paints the pressed glyph in unlayered CSS", () => {
    const css = readFileSync(
      path.resolve(__dirname, "../../../app/globals.css"),
      "utf8",
    );
    expect(css).toContain('.ai-answer-feedback [aria-pressed="true"] svg');
    expect(css).toContain('.help-useful [aria-pressed="true"] svg');
    expect(css).toContain("stroke: var(--captain-gold)");
    expect(css).toContain(
      '.ai-answer-feedback [aria-pressed="true"] svg {\n  fill: none;',
    );
  });
});
