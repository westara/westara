import { HELP_SECTION_ORDER } from "@captain/marketing-shared/help-content-shared";
import { CalendarRange, Landmark, Package, Repeat } from "lucide-react";
import { describe, expect, it } from "vitest";

import { HELP_COLLECTION_ICONS } from "./help-collection-icons-shared";

describe("HELP_COLLECTION_ICONS", () => {
  it("covers every help topic with a unique glyph", () => {
    expect(Object.keys(HELP_COLLECTION_ICONS).sort()).toEqual(
      [...HELP_SECTION_ORDER].sort(),
    );
    const glyphs = Object.values(HELP_COLLECTION_ICONS);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });

  it("matches product chrome for budget, accounts, contracts, and illiquid", () => {
    expect(HELP_COLLECTION_ICONS.household).toBe(CalendarRange);
    expect(HELP_COLLECTION_ICONS.accounts).toBe(Landmark);
    expect(HELP_COLLECTION_ICONS.contracts).toBe(Repeat);
    expect(HELP_COLLECTION_ICONS.illiquid).toBe(Package);
  });
});
