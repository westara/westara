import { describe, expect, it } from "vitest";

import { introAskExamples } from "@/lib/captain/intro-scene/intro-scene-ask-examples";
import {
  INTRO_SCENE_COPY_LOCALES,
  introSceneCopy,
} from "@/lib/captain/intro-scene/intro-scene-copy";
import {
  INTRO_SCENE_IDS,
  introSceneFill,
} from "@/lib/captain/intro-scene/intro-scene-shared";

const LOCALES = [
  "de",
  "en",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
];

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) strings(child, out);
  }
  return out;
}

describe("intro scene copy", () => {
  it("covers the eleven product locales", () => {
    expect([...INTRO_SCENE_COPY_LOCALES].sort()).toEqual([...LOCALES].sort());
  });

  it("fills a template and falls back only for an unknown locale", () => {
    expect(
      introSceneFill("{spent} von {plan}", { spent: "1", plan: "2" }),
    ).toBe("1 von 2");
    expect(introSceneCopy("de").titles.s1).toContain("Umsätze");
    expect(introSceneCopy("zz").titles.s1).toBe(introSceneCopy("en").titles.s1);
  });

  it("keeps every line filled and free of banned claims", () => {
    for (const locale of LOCALES) {
      const copy = introSceneCopy(locale);
      for (const id of INTRO_SCENE_IDS) {
        expect(copy.titles[id].trim().length).toBeGreaterThan(0);
        expect(copy.bodies[id].trim().length).toBeGreaterThan(0);
      }
      for (const id of ["s2", "s4", "s5"] as const) {
        const slides = copy.decks[id];
        expect(slides).toHaveLength(3);
        expect(slides[0]?.title).toBe(copy.titles[id]);
        expect(slides[0]?.body).toBe(copy.bodies[id]);
        const titles = new Set<string>();
        for (const slide of slides) {
          expect(slide.title.endsWith(".")).toBe(false);
          expect(slide.body.endsWith(".")).toBe(true);
          titles.add(slide.title);
        }
        expect(titles.size).toBe(3);
      }
      const examples = introAskExamples(locale);
      expect(examples).toHaveLength(3);
      for (const line of [...strings(copy), ...examples]) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line).not.toContain("—");
        expect(line.toLowerCase()).not.toContain("ruhig");
        expect(line.toLowerCase()).not.toContain("never miss");
        expect(line).not.toMatch(/\bgift\b/i);
        expect(line.toLowerCase()).not.toContain("geschenk");
        expect(line.toLowerCase()).not.toContain("reward");
      }
    }
  });
});
