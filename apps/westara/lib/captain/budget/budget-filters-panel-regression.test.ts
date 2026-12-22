import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();

const panelSource = readFileSync(
  path.join(ROOT, "components/captain/budget/budget-filters-panel.tsx"),
  "utf8",
);

const globalsCssSource = readFileSync(
  path.join(ROOT, "app/globals.css"),
  "utf8",
);

describe("Actuals period chip rail (phone overflow)", () => {
  it("scrolls the pressed month into the rail without scrollIntoView", () => {
    expect(panelSource).toContain("useHorizontalScrollHint");
    expect(panelSource).toContain("revealPressed");
    expect(panelSource).not.toContain("scrollIntoView");
  });

  it("does not format month chips with Intl short-month (Node Sept vs Chromium Sep)", () => {
    expect(panelSource).toContain("formatMonthShort");
    expect(panelSource).not.toMatch(/month:\s*"short"/);
  });

  it("hides the native scrollbar on the period rail", () => {
    expect(globalsCssSource).toMatch(
      /\.budget-filters-panel \.captain-scroll-hint\s*\{[^}]*scrollbar-width:\s*none/,
    );
    expect(globalsCssSource).toMatch(
      /\.budget-filters-panel \.captain-scroll-hint::-webkit-scrollbar\s*\{[^}]*display:\s*none/,
    );
  });

  it("applies the edge fade only while the rail still overflows", () => {
    expect(globalsCssSource).toContain(
      '.budget-filters-panel .captain-scroll-hint[data-scroll-overflow="end"]',
    );
    expect(globalsCssSource).toContain(
      '.budget-filters-panel .captain-scroll-hint[data-scroll-overflow="start"]',
    );
    expect(globalsCssSource).toContain(
      '.budget-filters-panel .captain-scroll-hint[data-scroll-overflow="both"]',
    );
    const panelHintBlock = globalsCssSource.match(
      /\.budget-filters-panel \.captain-scroll-hint\s*\{[^}]+\}/,
    )?.[0];
    expect(panelHintBlock).toBeDefined();
    expect(panelHintBlock).toMatch(/mask-image:\s*none/);
  });

  it("leaves trailing pad so the last month can sit left of the fade", () => {
    expect(globalsCssSource).toContain("--captain-scroll-hint-fade");
    expect(globalsCssSource).toMatch(
      /padding-inline-end:\s*var\(--captain-scroll-hint-fade/,
    );
  });
});
