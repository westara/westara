import { describe, expect, it } from "vitest";

import {
  AUTH_FIELD_ERROR_CLASS,
  AUTH_TEXT_LINK_BUTTON_GOLD_CLASS,
  AUTH_TEXT_LINK_BUTTON_MUTED_CLASS,
  AUTH_TEXT_LINK_GOLD_CLASS,
  AUTH_TEXT_LINK_MUTED_CLASS,
} from "@/lib/captain/auth/auth-conversion-ui-shared";

describe("auth-conversion-ui-shared", () => {
  it("exports readable field error floor (not text-xs only)", () => {
    expect(AUTH_FIELD_ERROR_CLASS).toContain("text-sm");
    expect(AUTH_FIELD_ERROR_CLASS).toContain("text-destructive");
  });

  it("exports gold and muted text-link classes without filled chip styles", () => {
    for (const cls of [
      AUTH_TEXT_LINK_GOLD_CLASS,
      AUTH_TEXT_LINK_MUTED_CLASS,
      AUTH_TEXT_LINK_BUTTON_GOLD_CLASS,
      AUTH_TEXT_LINK_BUTTON_MUTED_CLASS,
    ]) {
      expect(cls).toMatch(/underline/);
      expect(cls).not.toMatch(/captain-bg-gold|bg-\[var\(--captain-gold/);
    }
  });
});
