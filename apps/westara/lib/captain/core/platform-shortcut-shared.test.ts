import { describe, expect, it } from "vitest";

import {
  PLATFORM_SEARCH_SHORTCUT_NEUTRAL,
  platformSearchShortcutLabel,
} from "@/lib/captain/core/platform-shortcut-shared";

describe("platformSearchShortcutLabel", () => {
  it("returns apple and other labels when known", () => {
    expect(platformSearchShortcutLabel("apple", "⌘K", "Ctrl+K")).toBe("⌘K");
    expect(platformSearchShortcutLabel("other", "⌘K", "Ctrl+K")).toBe("Ctrl+K");
  });

  it("returns neutral dual label when unknown (SSR-safe)", () => {
    expect(platformSearchShortcutLabel("unknown", "⌘K", "Ctrl+K")).toBe(
      PLATFORM_SEARCH_SHORTCUT_NEUTRAL,
    );
  });
});
