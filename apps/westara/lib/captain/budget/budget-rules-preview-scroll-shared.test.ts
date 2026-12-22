import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  BUDGET_RULE_PREVIEW_LIST_CLASS,
  budgetRulePreviewCloseScrollDelta,
  budgetRulePreviewOpenScrollDelta,
} from "@/lib/captain/budget/budget-rules-preview-scroll-shared";
import { westaraAppRoot } from "@/lib/monorepo-root";

const SCROLLER = { scrollerTop: 80, scrollerBottom: 900 };

describe("budget rule preview scroll", () => {
  it("keeps a visible rule where it was after the preview collapses", () => {
    expect(
      budgetRulePreviewCloseScrollDelta({
        beforeTop: 220,
        afterTop: 480,
        ...SCROLLER,
      }),
    ).toBe(260);
  });

  it("does nothing when the collapse left the rule in place", () => {
    expect(
      budgetRulePreviewCloseScrollDelta({
        beforeTop: 220,
        afterTop: 220,
        ...SCROLLER,
      }),
    ).toBe(0);
  });

  it("parks the rule at the top when the match list had scrolled it off", () => {
    expect(
      budgetRulePreviewCloseScrollDelta({
        beforeTop: -640,
        afterTop: 420,
        ...SCROLLER,
      }),
    ).toBe(332);
  });

  it("parks a rule whose header had slipped just above the scrollport", () => {
    expect(
      budgetRulePreviewCloseScrollDelta({
        beforeTop: 79,
        afterTop: 400,
        ...SCROLLER,
      }),
    ).toBe(312);
  });

  it("does not move the page when the capped preview already fits", () => {
    expect(
      budgetRulePreviewOpenScrollDelta({
        beforeTop: 160,
        rowTop: 160,
        rowBottom: 640,
        ...SCROLLER,
      }),
    ).toBe(0);
  });

  it("scrolls the minimum to reveal the preview", () => {
    expect(
      budgetRulePreviewOpenScrollDelta({
        beforeTop: 480,
        rowTop: 480,
        rowBottom: 1100,
        ...SCROLLER,
      }),
    ).toBe(208);
  });

  it("stops before the rule header leaves the scrollport", () => {
    expect(
      budgetRulePreviewOpenScrollDelta({
        beforeTop: 100,
        rowTop: 100,
        rowBottom: 1400,
        ...SCROLLER,
      }),
    ).toBe(12);
  });

  it("undoes an anchoring jump and still reveals the panel", () => {
    // Click left the header at 400 with the panel ending at 920.
    // Anchoring then shifted the row up by 220 (top 180, bottom 700).
    expect(
      budgetRulePreviewOpenScrollDelta({
        beforeTop: 400,
        rowTop: 180,
        rowBottom: 700,
        ...SCROLLER,
      }),
    ).toBe(-192);
  });

  it("pulls a rule back when anchoring shoved it above the scrollport", () => {
    expect(
      budgetRulePreviewOpenScrollDelta({
        beforeTop: null,
        rowTop: -300,
        rowBottom: 200,
        ...SCROLLER,
      }),
    ).toBe(-388);
  });

  it("caps the match list inside the rule card", () => {
    expect(BUDGET_RULE_PREVIEW_LIST_CLASS).toContain(
      "max-h-[min(22rem,50dvh)]",
    );
    expect(BUDGET_RULE_PREVIEW_LIST_CLASS).toContain("overscroll-y-auto");
    expect(BUDGET_RULE_PREVIEW_LIST_CLASS).not.toContain("overscroll-contain");
    expect(BUDGET_RULE_PREVIEW_LIST_CLASS).toContain("pe-3");
    expect(BUDGET_RULE_PREVIEW_LIST_CLASS).toContain(
      "[scrollbar-gutter:stable]",
    );
    const card = readFileSync(
      path.join(
        westaraAppRoot(),
        "components/captain/budget/budget-rule-card.tsx",
      ),
      "utf8",
    );
    // The match lists live in the rule detail panel; the card keeps the scroll hook.
    const detail = readFileSync(
      path.join(
        westaraAppRoot(),
        "components/captain/budget/budget-rule-detail.tsx",
      ),
      "utf8",
    );
    expect(detail).toContain("BUDGET_RULE_PREVIEW_LIST_CLASS");
    expect(card).toContain("useBudgetRulePreviewScroll");
    expect(card).not.toContain("scrollIntoView");
    expect(detail).not.toContain("scrollIntoView");
  });
});
