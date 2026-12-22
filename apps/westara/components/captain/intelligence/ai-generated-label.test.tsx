import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  AI_TAG_FOCUS_PRESS_GRACE_MS,
  AI_TAG_INITIAL_STATE,
  aiTagEventFromOpenChange,
  reduceAiTagOpen,
} from "@/lib/captain/ai/ai-generated-label-shared";
import {
  AI_GENERATED_HEADER,
  aiGeneratedDataProps,
  appendAiCopySuffix,
  isModelGeneratedSource,
  withAiGeneratedHeader,
} from "@/lib/captain/ai/ai-generated-marking-shared";

const appRoot = path.resolve(__dirname, "../../..");

function readMessages(locale: string): Record<string, Record<string, string>> {
  return JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  );
}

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

/** Legal review 08.10.2026, C8 — exact strings (view-neutral wording). */
const C8 = {
  de: {
    aiShortLine:
      "KI-generiert aus den Daten dieser Ansicht, kann Fehler enthalten. Keine Anlage-, Steuer-, Rechts- oder Versicherungsberatung – du entscheidest selbst.",
    computedShortLine:
      "Berechnet aus den Daten dieser Ansicht, kann unvollständig sein. Keine Anlage-, Steuer-, Rechts- oder Versicherungsberatung – du entscheidest selbst.",
    copySuffix: "— KI-generiert (Westara)",
    aiTag: "KI",
    aiTagAria: "KI-generiert",
  },
  en: {
    aiShortLine:
      "AI-generated from the data in this view, may contain mistakes. Not investment, tax, legal or insurance advice – the decision is yours.",
    computedShortLine:
      "Calculated from the data in this view, may be incomplete. Not investment, tax, legal or insurance advice – the decision is yours.",
    copySuffix: "— AI-generated (Westara)",
    aiTag: "AI",
    aiTagAria: "AI-generated",
  },
} as const;

const de = readMessages("de");

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => (key: string) => {
    const table = de[ns] as Record<string, string> | undefined;
    return table?.[key] ?? `${ns}.${key}`;
  },
}));

import {
  AiCompactNote,
  AiComputedNote,
  AiGeneratedNote,
  AiGeneratedTag,
  AiSourceNote,
  aiCompactLineSegments,
} from "@/components/captain/intelligence/ai-generated-label";

describe("aiShared short lines (Legal C8)", () => {
  it("DE and EN match the approved strings exactly", () => {
    for (const locale of ["de", "en"] as const) {
      const ns = readMessages(locale).aiShared;
      expect(ns.aiShortLine).toBe(C8[locale].aiShortLine);
      expect(ns.aiTagAria).toBe(C8[locale].aiTagAria);
      expect(ns.computedShortLine).toBe(C8[locale].computedShortLine);
      expect(ns.copySuffix).toBe(C8[locale].copySuffix);
      expect(ns.aiTag).toBe(C8[locale].aiTag);
    }
  });

  it("every locale has all four keys and none uses the old 'own data' wording", () => {
    for (const locale of LOCALES) {
      const ns = readMessages(locale).aiShared;
      for (const key of [
        "aiTag",
        "aiTagAria",
        "aiShortLine",
        "computedShortLine",
        "copySuffix",
      ]) {
        expect(ns[key], `${locale}.${key}`).toBeTruthy();
      }
    }
    const de = readMessages("de").aiShared;
    const en = readMessages("en").aiShared;
    expect(de.aiShortLine).not.toMatch(/eigenen Daten/);
    expect(de.computedShortLine).not.toMatch(/eigenen Daten/);
    expect(en.aiShortLine).not.toMatch(/your own data/i);
    expect(en.computedShortLine).not.toMatch(/your own data/i);
  });
});

describe("AiGeneratedTag (T1/T2)", () => {
  it("renders a focusable button chip whose aria-label names AI-generated", () => {
    const html = renderToStaticMarkup(createElement(AiGeneratedTag));
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain(`aria-label="${C8.de.aiTagAria}"`);
    expect(html).toContain('data-slot="ai-generated-tag"');
    expect(html).toContain(">KI<");
    // T2: never title-only.
    expect(html).not.toMatch(/\stitle=/);
    // T1: never hidden, truncated or shrunk away.
    const classAttr = /class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(classAttr).not.toMatch(
      /(^|\s)(hidden|invisible|truncate|sr-only|overflow-hidden)(\s|$)/,
    );
    expect(classAttr).toContain("flex-none");
    expect(classAttr).toContain("whitespace-nowrap");
  });

  it("opens on keyboard focus and stays open on the click that follows focus", () => {
    const t0 = 1_000_000;
    const focused = reduceAiTagOpen(
      AI_TAG_INITIAL_STATE,
      { type: "focus" },
      t0,
    );
    expect(focused.open).toBe(true);
    const clicked = reduceAiTagOpen(focused, { type: "press" }, t0 + 30);
    expect(clicked.open).toBe(true);
  });

  it("opens on tap/click and toggles closed on a second press", () => {
    const opened = reduceAiTagOpen(AI_TAG_INITIAL_STATE, { type: "press" }, 5);
    expect(opened.open).toBe(true);
    const closed = reduceAiTagOpen(opened, { type: "press" }, 10_000);
    expect(closed.open).toBe(false);
  });

  it("a press long after a focus-open closes it; dismiss always closes", () => {
    const focused = reduceAiTagOpen(AI_TAG_INITIAL_STATE, { type: "focus" }, 0);
    expect(
      reduceAiTagOpen(
        focused,
        { type: "press" },
        AI_TAG_FOCUS_PRESS_GRACE_MS + 1,
      ).open,
    ).toBe(false);
    expect(reduceAiTagOpen(focused, { type: "dismiss" }, 1).open).toBe(false);
  });

  it("maps Base UI open-change reasons to chip events", () => {
    expect(aiTagEventFromOpenChange(true, "trigger-press")).toEqual({
      type: "press",
    });
    expect(aiTagEventFromOpenChange(false, "trigger-press")).toEqual({
      type: "press",
    });
    expect(aiTagEventFromOpenChange(true, "trigger-focus")).toEqual({
      type: "focus",
    });
    expect(aiTagEventFromOpenChange(false, "escape-key")).toEqual({
      type: "dismiss",
    });
    expect(aiTagEventFromOpenChange(false, "outside-press")).toEqual({
      type: "dismiss",
    });
  });

  it("the component wires onFocus and a controlled popover (not title)", () => {
    const src = readFileSync(
      path.join(__dirname, "ai-generated-label.tsx"),
      "utf8",
    );
    expect(src).toContain('onFocus={() => dispatch({ type: "focus" })}');
    expect(src).toContain("open={state.open}");
    expect(src).toContain("<PopoverContent");
    expect(src).toContain("aria-label={labels.aiTagAria}");
    expect(src).toContain('data-slot="ai-generated-tag-popover"');
    expect(src).toContain("{labels.aiShortLine}");
  });
});

describe("notes", () => {
  it("AiGeneratedNote and AiComputedNote print the C8 lines", () => {
    expect(renderToStaticMarkup(createElement(AiGeneratedNote))).toContain(
      C8.de.aiShortLine,
    );
    expect(renderToStaticMarkup(createElement(AiComputedNote))).toContain(
      C8.de.computedShortLine,
    );
  });

  it("AiSourceNote picks the line by source", () => {
    expect(
      renderToStaticMarkup(createElement(AiSourceNote, { aiGenerated: true })),
    ).toContain(C8.de.aiShortLine);
    const computed = renderToStaticMarkup(
      createElement(AiSourceNote, { aiGenerated: false }),
    );
    expect(computed).toContain(C8.de.computedShortLine);
    expect(computed).not.toContain("data-ai-generated");
  });
});

describe("AiCompactNote (Legal L-41)", () => {
  it("renders the compact line plus „Mehr erfahren“ as a real button", () => {
    const html = renderToStaticMarkup(createElement(AiCompactNote));
    const ns = de.aiShared;
    expect(html).toMatch(/^<p[^>]*data-slot="ai-compact-note"/);
    for (const segment of aiCompactLineSegments(ns.compactLine)) {
      expect(html).toContain(segment);
    }
    expect(html).toMatch(
      new RegExp(
        `<button[^>]*data-slot="ai-compact-note-more"[^>]*>${ns.compactLearnMore}</button>`,
      ),
    );
    expect(html).toContain('type="button"');
    // Never truncated or clipped away.
    expect(html).not.toMatch(
      /truncate|text-ellipsis|overflow-hidden|line-clamp/,
    );
    expect(html).not.toMatch(/\stitle=/);
  });

  it("breaks only at „ · “ (segments stay whole)", () => {
    expect(aiCompactLineSegments(de.aiShared.compactLine)).toEqual([
      "KI-generiert, kann Fehler enthalten",
      "keine Beratung",
    ]);
  });

  it("the popover shows aiShortLine verbatim and dismisses on Esc / outside press", () => {
    const src = readFileSync(
      path.join(__dirname, "ai-generated-label.tsx"),
      "utf8",
    );
    const body = src.slice(src.indexOf("export function AiCompactNote"));
    expect(body).toMatch(
      /<PopoverContent[\s\S]*?>\s*\{labels\.aiShortLine\}\s*<\/PopoverContent>/,
    );
    expect(body).toContain("aiTagEventFromOpenChange(open, details?.reason)");
    const opened = reduceAiTagOpen(AI_TAG_INITIAL_STATE, { type: "press" }, 1);
    for (const reason of ["escape-key", "outside-press"]) {
      const event = aiTagEventFromOpenChange(false, reason);
      expect(event).toEqual({ type: "dismiss" });
      expect(reduceAiTagOpen(opened, event, 2).open).toBe(false);
    }
  });

  it("all 11 locales carry both keys; the line is never only „no investment advice“", () => {
    for (const locale of LOCALES) {
      const ns = readMessages(locale).aiShared;
      expect(ns.compactLine, `${locale}.compactLine`).toBeTruthy();
      expect(ns.compactLearnMore, `${locale}.compactLearnMore`).toBeTruthy();
      expect(ns.compactLine).toContain(" · ");
      expect(ns.compactLine).not.toMatch(
        /keine Anlageberatung|not investment advice/i,
      );
    }
    expect(de.aiShared.compactLine).toBe(
      "KI-generiert, kann Fehler enthalten · keine Beratung",
    );
    expect(de.aiShared.compactLearnMore).toBe("Mehr erfahren");
    const en = readMessages("en").aiShared;
    expect(en.compactLine).toBe(
      "AI-generated, may contain mistakes · not advice",
    );
    expect(en.compactLearnMore).toBe("Learn more");
  });
});

describe("marking helpers (Art. 50(2))", () => {
  it("only model sources count as AI-generated", () => {
    expect(isModelGeneratedSource("grok")).toBe(true);
    expect(isModelGeneratedSource("local")).toBe(false);
    expect(isModelGeneratedSource(null)).toBe(false);
    expect(isModelGeneratedSource(undefined)).toBe(false);
  });

  it("sets X-AI-Generated true|false", () => {
    expect(withAiGeneratedHeader(true).get(AI_GENERATED_HEADER)).toBe("true");
    expect(withAiGeneratedHeader(false).get(AI_GENERATED_HEADER)).toBe("false");
  });

  it("data attribute is present for model text and absent otherwise", () => {
    expect(aiGeneratedDataProps(true)).toEqual({ "data-ai-generated": "true" });
    expect(aiGeneratedDataProps(false)).toEqual({});
  });

  it("copy suffix is one final line, added once", () => {
    const out = appendAiCopySuffix("Mara: 120 € over plan.", C8.de.copySuffix);
    expect(out).toBe(`Mara: 120 € over plan.\n\n${C8.de.copySuffix}`);
    expect(appendAiCopySuffix(out, C8.de.copySuffix)).toBe(out);
  });
});
