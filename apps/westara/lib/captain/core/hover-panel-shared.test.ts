import { describe, expect, it } from "vitest";

import {
  CAPTAIN_HOVER_PANEL_CLASS,
  CAPTAIN_TOOLTIP_LABEL_CLASS,
  CAPTAIN_TOOLTIP_VARIANTS,
} from "@/lib/captain/core/hover-panel-shared";

describe("captain tooltip chrome", () => {
  it("keeps label inverted and panel theme-stable", () => {
    expect(CAPTAIN_TOOLTIP_VARIANTS).toEqual(["label", "panel"]);
    expect(CAPTAIN_TOOLTIP_LABEL_CLASS).toContain("bg-foreground");
    expect(CAPTAIN_TOOLTIP_LABEL_CLASS).toContain("text-background");
    expect(CAPTAIN_HOVER_PANEL_CLASS).toContain("bg-[var(--surface-elevated)]");
    expect(CAPTAIN_HOVER_PANEL_CLASS).toContain("text-foreground");
    expect(CAPTAIN_HOVER_PANEL_CLASS).not.toContain("bg-foreground");
  });
});
