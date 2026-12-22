import { describe, expect, it } from "vitest";

import { activationStepsRemainingForFreshFocus } from "@/lib/captain/bridge/bridge-activation-checklist-shared";

describe("activationStepsRemainingForFreshFocus", () => {
  it("counts required steps before the captain has started", () => {
    expect(activationStepsRemainingForFreshFocus("household")).toBe(2);
    expect(activationStepsRemainingForFreshFocus("portfolio")).toBe(2);
    expect(activationStepsRemainingForFreshFocus("unified")).toBe(2);
  });
});
