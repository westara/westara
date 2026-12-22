import { describe, expect, it } from "vitest";

import {
  activationStepsRemaining,
  nextExpandedActivationStep,
} from "@/lib/captain/bridge/bridge-activation-card-shared";
import type { ActivationChecklistStep } from "@/lib/captain/bridge/bridge-activation-checklist-shared";

function step(
  id: ActivationChecklistStep["id"],
  status: ActivationChecklistStep["status"],
  tier: ActivationChecklistStep["tier"] = "required",
): ActivationChecklistStep {
  return { id, status, tier, href: "/" };
}

describe("bridge activation card", () => {
  it("expands the next open core step and collapses the last one", () => {
    const steps = [
      step("setup-accounts", "done"),
      step("fetch-activity", "todo"),
      step("plan-budget", "todo"),
      step("invite-family", "todo", "optional"),
    ];
    expect(nextExpandedActivationStep(steps, null)).toBe("fetch-activity");
    expect(nextExpandedActivationStep(steps, "fetch-activity")).toBe(
      "plan-budget",
    );
    expect(nextExpandedActivationStep(steps, "plan-budget")).toBe(
      "fetch-activity",
    );
    expect(
      nextExpandedActivationStep(
        [step("setup-accounts", "done"), step("fetch-activity", "todo")],
        "fetch-activity",
      ),
    ).toBeNull();
    expect(activationStepsRemaining(steps)).toBe(2);
  });
});
