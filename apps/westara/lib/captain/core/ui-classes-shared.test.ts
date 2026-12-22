import { describe, expect, it } from "vitest";

import {
  CAPTAIN_ACTION_LINK_CLASS,
  CAPTAIN_EMPTY_LINK_CLASS,
} from "@/lib/captain/core/ui-classes-shared";

describe("ui-classes-shared action links", () => {
  it("marks text actions as gold-dim, not muted info", () => {
    expect(CAPTAIN_ACTION_LINK_CLASS).toContain("captain-gold-dim");
    expect(CAPTAIN_ACTION_LINK_CLASS).toContain("font-medium");
    expect(CAPTAIN_ACTION_LINK_CLASS).toContain("hover:underline");
    expect(CAPTAIN_ACTION_LINK_CLASS).not.toContain("text-muted-foreground");
    expect(CAPTAIN_ACTION_LINK_CLASS).not.toMatch(
      /captain-bg-gold|bg-\[var\(--captain-gold/,
    );
  });

  it("keeps empty-state tertiary quieter than a filled gold CTA", () => {
    expect(CAPTAIN_EMPTY_LINK_CLASS).not.toMatch(
      /captain-bg-gold|bg-\[var\(--captain-gold/,
    );
  });
});
