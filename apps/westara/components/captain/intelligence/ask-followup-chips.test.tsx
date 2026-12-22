import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ASK_FOLLOWUP_CHIP_CLASS,
  ASK_FOLLOWUP_CHIP_LABEL_CLASS,
  ASK_FOLLOWUP_RAIL_CLASS,
} from "@/components/captain/intelligence/ask-followup-chips-shared";

const appRoot = path.resolve(__dirname, "../../..");

const chipsSource = readFileSync(
  path.join(appRoot, "components/captain/intelligence/ask-followup-chips.tsx"),
  "utf8",
);

const globalsCssSource = readFileSync(
  path.join(appRoot, "app/globals.css"),
  "utf8",
);

function FollowupRailPreview() {
  return createElement(
    "div",
    { className: ASK_FOLLOWUP_RAIL_CLASS },
    createElement(
      "button",
      { type: "button", className: ASK_FOLLOWUP_CHIP_CLASS },
      createElement(
        "span",
        { className: ASK_FOLLOWUP_CHIP_LABEL_CLASS },
        "Mit dem Vormonat vergleichen",
      ),
    ),
  );
}

describe("Ask follow-up suggestion chips", () => {
  it("renders the scroll rail and nowrap shrink-0 chip hooks", () => {
    const html = renderToStaticMarkup(FollowupRailPreview());
    expect(html).toContain('class="ask-followups captain-scroll-hint min-w-0"');
    expect(html).toContain('class="ask-followup shrink-0"');
    expect(html).toContain('class="ask-followup__label"');
    expect(ASK_FOLLOWUP_CHIP_CLASS).toContain("shrink-0");
  });

  it("syncs overflow fade via useHorizontalScrollHint", () => {
    expect(chipsSource).toContain("useHorizontalScrollHint");
  });

  it("styles the rail for horizontal scroll, snap, and conditional edge fade", () => {
    expect(globalsCssSource).toMatch(
      /\.ask-followups\s*\{[^}]*overflow-x:\s*auto/,
    );
    expect(globalsCssSource).toMatch(
      /\.ask-followups\s*\{[^}]*scroll-snap-type:/,
    );
    expect(globalsCssSource).toMatch(
      /\.ask-followup\s*\{[^}]*flex-shrink:\s*0/,
    );
    expect(globalsCssSource).toMatch(
      /\.ask-followup\s*\{[^}]*white-space:\s*normal/,
    );
    expect(globalsCssSource).toContain(
      '.ask-sheet .ask-followups[data-scroll-overflow="end"]',
    );
    const railBase = globalsCssSource.match(/\.ask-followups\s*\{[^}]+\}/)?.[0];
    expect(railBase).toBeDefined();
    expect(railBase).toMatch(/mask-image:\s*none/);
  });

  it("truncates the composer scope pill before the message field", () => {
    expect(globalsCssSource).toMatch(
      /\.ask-scope-chip\s*\{[^}]*min-width:\s*0/,
    );
    expect(globalsCssSource).toMatch(
      /\.ask-scope-chip__label\s*\{[^}]*text-overflow:\s*ellipsis/,
    );
    expect(globalsCssSource).toMatch(
      /\.ask-pill__input\s*\{[^}]*min-width:\s*0/,
    );
  });
});
