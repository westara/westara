import { describe, expect, it } from "vitest";

import { CAPTAIN_GHOST_OVERFLOW_CLASS } from "./captain-ghost-overflow-button";

describe("CaptainGhostOverflowButton", () => {
  it("matches the Übersicht overflow: 32px, borderless, muted, soft hover, focus ring", () => {
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("size-8");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("border-0");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("bg-transparent");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("text-muted-foreground");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("hover:bg-muted/50");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain("self-center");
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).toContain(
      "focus-visible:ring-[var(--captain-gold)]/40",
    );
    expect(CAPTAIN_GHOST_OVERFLOW_CLASS).not.toContain("border-border");
  });
});
