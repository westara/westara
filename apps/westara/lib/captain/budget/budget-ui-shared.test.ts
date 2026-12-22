import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import {
  BUDGET_CATEGORY_INDEX_LIST_CLASS,
  BUDGET_DECISION_AMOUNT_CLASS,
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
  BUDGET_FILTER_CHIPS_ROW_CLASS,
  BUDGET_FORECAST_KPI_SCROLL_CLASS,
  BUDGET_FORECAST_MOBILE_GROUP_CLASS,
  BUDGET_FORECAST_MOBILE_LINE_CLASS,
  BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS,
  BUDGET_INBOX_ROW_CATEGORY_CLASS,
  BUDGET_KPI_ZERO_VALUE_CLASS,
  BUDGET_MOBILE_LIST_CLASS,
  BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS,
  BUDGET_OFF_PLAN_TOGGLE_CLASS,
  BUDGET_VIEW_ACTION_CLASS,
  budgetActualsNetValueClass,
} from "@/lib/captain/budget/budget-ui-shared";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";

describe("budget filter chips", () => {
  it("does not override the .captain-filter-chip mobile type floor", () => {
    expect(BUDGET_FILTER_CHIP_CLASS).toContain("captain-filter-chip");
    expect(BUDGET_FILTER_CHIP_CLASS).not.toMatch(/text-xs/);
    expect(BUDGET_FILTER_CHIP_CLASS).not.toMatch(/text-\[10px\]/);
  });

  it("paints the selected chip with foreground type, not gold-dim", () => {
    expect(BUDGET_FILTER_CHIP_ACTIVE_CLASS).toContain("text-foreground");
    expect(BUDGET_FILTER_CHIP_ACTIVE_CLASS).toContain("captain-gold");
    expect(BUDGET_FILTER_CHIP_ACTIVE_CLASS).not.toContain("captain-gold-dim");
  });

  it("keeps idle chips scannable (no extra mute stack)", () => {
    expect(BUDGET_FILTER_CHIP_IDLE_CLASS).toContain("text-foreground/70");
    expect(BUDGET_FILTER_CHIP_IDLE_CLASS).not.toMatch(/muted-foreground\/\d+/);
  });

  it("keeps the period rail a nowrap scroller on phones", () => {
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).toContain("captain-scroll-hint");
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).toContain("overflow-x-auto");
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).toContain("flex-nowrap");
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).toContain("md:flex-wrap");
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).toContain("gap-2");
    expect(BUDGET_FILTER_CHIPS_ROW_CLASS).not.toContain("gap-1.5");
  });
});

describe("budget view actions", () => {
  it("keeps a 44 px well and idle ink that matches chips, not gold", () => {
    expect(BUDGET_VIEW_ACTION_CLASS).toContain("captain-touch");
    expect(BUDGET_VIEW_ACTION_CLASS).toContain("size-11");
    expect(BUDGET_VIEW_ACTION_CLASS).toContain("md:size-10");
    expect(BUDGET_VIEW_ACTION_CLASS).toContain("bg-muted/45");
    expect(BUDGET_VIEW_ACTION_CLASS).toContain("text-foreground/70");
    expect(BUDGET_VIEW_ACTION_CLASS).not.toContain("captain-gold");
  });
});

describe("budget off-plan toggle", () => {
  it("stays a text control until on, then uses a gold well", () => {
    expect(BUDGET_OFF_PLAN_TOGGLE_CLASS).toContain("captain-type-meta");
    expect(BUDGET_OFF_PLAN_TOGGLE_CLASS).toContain("whitespace-nowrap");
    expect(BUDGET_OFF_PLAN_TOGGLE_CLASS).not.toContain("captain-gold");
    expect(BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS).toContain("captain-gold");
    expect(BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS).toContain("text-foreground");
  });
});

describe("budget inbox category tile", () => {
  it("leaves room for the 32px wash tile beside the label", () => {
    expect(BUDGET_INBOX_ROW_CATEGORY_CLASS).toContain("min-h-8");
    expect(BUDGET_INBOX_ROW_CATEGORY_CLASS).not.toContain("h-5");
    expect(BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS).toBe("pl-11");
  });
});

describe("budget decision amount", () => {
  it("uses 16 px phone / 14 px desktop money floors", () => {
    expect(BUDGET_DECISION_AMOUNT_CLASS).toContain("text-base");
    expect(BUDGET_DECISION_AMOUNT_CLASS).toContain("sm:text-sm");
    expect(BUDGET_DECISION_AMOUNT_CLASS).toContain("font-mono");
    expect(BUDGET_DECISION_AMOUNT_CLASS).toContain("tabular-nums");
  });
});

describe("budget category index list", () => {
  it("uses grouped inset material, not the flush Buchungen list", () => {
    expect(BUDGET_CATEGORY_INDEX_LIST_CLASS).toContain("budget-category-index");
    expect(BUDGET_CATEGORY_INDEX_LIST_CLASS).not.toBe(BUDGET_MOBILE_LIST_CLASS);
    expect(BUDGET_MOBILE_LIST_CLASS).not.toContain("budget-category-index");
  });
});

describe("budget forecast mobile chrome", () => {
  it("reuses Actuals inset material for subsection groups", () => {
    expect(BUDGET_FORECAST_MOBILE_GROUP_CLASS).toContain(
      "budget-category-index",
    );
    expect(BUDGET_FORECAST_MOBILE_GROUP_CLASS).not.toContain(
      "captain-mobile-only",
    );
  });

  it("pads phone lines on both sides so the rate line clears the hairline", () => {
    expect(BUDGET_FORECAST_MOBILE_LINE_CLASS).toContain("px-3.5");
    expect(BUDGET_FORECAST_MOBILE_LINE_CLASS).toContain("py-3.5");
    expect(BUDGET_FORECAST_MOBILE_LINE_CLASS).not.toMatch(/\bpt-3\b/);
    expect(BUDGET_FORECAST_MOBILE_LINE_CLASS).not.toMatch(/\bpb-0\b/);
  });

  it("keeps forecast KPIs 2-up on phones (no sm 3-col squeeze)", () => {
    expect(BUDGET_FORECAST_KPI_SCROLL_CLASS).toContain("captain-kpi-scroll");
    expect(BUDGET_FORECAST_KPI_SCROLL_CLASS).toContain("budget-forecast-kpis");
    expect(BUDGET_FORECAST_KPI_SCROLL_CLASS).not.toMatch(/sm:grid-cols-3/);
  });
});

describe("budget year switch", () => {
  it("keeps each year on one line", () => {
    const actions = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-forecast-page-actions.tsx",
      ),
      "utf8",
    );
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );

    expect(actions).toContain(
      'className="captain-page-header__year captain-year-switch w-auto shrink-0"',
    );
    expect(css).toContain(
      '.captain-year-switch.captain-segmented[data-sliding-thumb="true"]',
    );
    expect(css).toMatch(
      /\.captain-year-switch\.captain-segmented\[data-sliding-thumb="true"\]\s+\.captain-segmented-item \{[^}]*white-space:\s*nowrap/,
    );
    expect(css).toMatch(
      /\.captain-page\.budget-page \.captain-page-header--band \.captain-page-header__actions \{[^}]*flex:\s*1 0 max-content;[^}]*max-width:\s*100%;[^}]*min-width:\s*0/,
    );
  });
});

describe("income and expenses period chrome", () => {
  it("uses one chip style for year and month and a quiet Booking button", () => {
    const filters = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-filters-panel.tsx",
      ),
      "utf8",
    );
    const booking = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-spend-toolbar-actions.tsx",
      ),
      "utf8",
    );
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );

    // Year and month share the gold filter chip (no grey segmented pill).
    expect(filters).not.toContain("SegmentedControl");
    expect(filters).toContain("data-budget-period-year={String(optionYear)}");
    expect(filters).toMatch(
      /optionYear === year\s*\?\s*BUDGET_FILTER_CHIP_ACTIVE_CLASS/,
    );
    // Booking uses the shared quiet page-header pill (one class for every page).
    expect(booking).toContain("className={CAPTAIN_HEADER_ACTION_CLASS}");
    expect(CAPTAIN_HEADER_ACTION_CLASS).toContain("captain-quiet-outline");
    expect(css).toMatch(
      /\.dark \.captain-quiet-outline \{[^}]*color-mix\(in srgb, var\(--foreground\) 7%, transparent\)/,
    );
  });
});

describe("budget KPI zero paint", () => {
  it("uses full muted, not extra-faded money", () => {
    expect(BUDGET_KPI_ZERO_VALUE_CLASS).toBe("text-muted-foreground");
    expect(BUDGET_KPI_ZERO_VALUE_CLASS).not.toContain("/");
  });
});

describe("budgetActualsNetValueClass", () => {
  it("paints leftover gold, overspend crimson, zero muted", () => {
    expect(budgetActualsNetValueClass(12)).toBe("text-[var(--captain-gold)]");
    expect(budgetActualsNetValueClass(-3)).toBe(
      "text-[var(--captain-crimson)]",
    );
    expect(budgetActualsNetValueClass(0)).toBe(BUDGET_KPI_ZERO_VALUE_CLASS);
  });
});
