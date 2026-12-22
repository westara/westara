import { describe, expect, it } from "vitest";

import {
  CAPTAIN_STATUS_DOT_BASE,
  CAPTAIN_STATUS_PILL_BASE,
  CAPTAIN_STATUS_PILL_SHEET,
  captainStatusDotClass,
  captainStatusIconClass,
  captainStatusPillToneClass,
} from "./status-pill-shared";

describe("status-pill-shared", () => {
  it("maps ok to solid emerald", () => {
    expect(captainStatusDotClass("ok")).toContain("bg-emerald-500");
    expect(captainStatusPillToneClass("ok")).toContain("border-emerald-500");
  });

  it("maps warn/error/idle distinctly", () => {
    expect(captainStatusDotClass("warn")).toContain("bg-amber-500");
    expect(captainStatusDotClass("error")).toContain("bg-red-500");
    expect(captainStatusDotClass("idle")).toContain("muted-foreground");
    expect(captainStatusDotClass("muted")).toContain("muted-foreground");
  });

  it("exports stable base class strings", () => {
    expect(CAPTAIN_STATUS_DOT_BASE).toContain("size-1.5");
    expect(CAPTAIN_STATUS_PILL_BASE).toContain("rounded-full");
    expect(CAPTAIN_STATUS_PILL_SHEET).toContain("whitespace-nowrap");
    expect(CAPTAIN_STATUS_PILL_SHEET).toContain("text-[0.8125rem]");
    expect(CAPTAIN_STATUS_PILL_SHEET).not.toContain("text-[10px]");
  });

  it("maps icon glyphs to the same tone family as dots", () => {
    expect(captainStatusIconClass("ok")).toContain("text-emerald-");
    expect(captainStatusIconClass("warn")).toContain("text-amber-");
    expect(captainStatusIconClass("error")).toContain("text-red-");
    expect(captainStatusIconClass("idle")).toContain("muted-foreground");
    expect(captainStatusIconClass("muted")).toContain("muted-foreground");
  });
});
