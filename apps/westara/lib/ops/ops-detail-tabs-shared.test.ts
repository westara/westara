import { describe, expect, it } from "vitest";

import { resolveOpsTabKeyboardIndex } from "@/lib/ops/ops-detail-tabs-shared";

describe("resolveOpsTabKeyboardIndex", () => {
  it("wraps forward and backward", () => {
    expect(resolveOpsTabKeyboardIndex("ArrowRight", 0, 3)).toBe(1);
    expect(resolveOpsTabKeyboardIndex("ArrowDown", 2, 3)).toBe(0);
    expect(resolveOpsTabKeyboardIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(resolveOpsTabKeyboardIndex("ArrowUp", 1, 3)).toBe(0);
  });

  it("jumps to ends", () => {
    expect(resolveOpsTabKeyboardIndex("Home", 2, 3)).toBe(0);
    expect(resolveOpsTabKeyboardIndex("End", 0, 3)).toBe(2);
  });

  it("ignores unrelated keys and invalid state", () => {
    expect(resolveOpsTabKeyboardIndex("Enter", 0, 3)).toBeNull();
    expect(resolveOpsTabKeyboardIndex("ArrowRight", -1, 3)).toBeNull();
    expect(resolveOpsTabKeyboardIndex("ArrowRight", 0, 0)).toBeNull();
  });
});
