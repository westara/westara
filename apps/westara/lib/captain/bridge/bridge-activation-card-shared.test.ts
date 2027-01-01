import { describe, expect, it } from "vitest";

import {
  activationGoalLabel,
  nextExpandedActivationStep,
} from "@/lib/captain/bridge/bridge-activation-card-shared";
import type { ActivationChecklistStep } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";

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
  });

  const copy = {
    activationGoal: "account",
    activationGoalBooking: "booking",
    activationGoalCount: "{done}/{total}",
    activationCompleteTitle: "complete",
  };
  const label = (
    steps: ActivationChecklistStep[],
    promises: boolean,
    openStepId?: ActivationChecklistStep["id"],
  ) =>
    activationGoalLabel(
      {
        steps,
        goalRemaining: steps.filter((s) => s.status === "todo").length,
        goalCompleted: steps.filter((s) => s.status === "done").length,
        goalTotal: steps.length,
        goalPromisesNumber: promises,
      },
      copy,
      formatFamilyWealthMessage,
      openStepId,
    );

  it("names what brings the first number, then counts what is done", () => {
    const fresh = [
      step("setup-accounts", "todo"),
      step("fetch-activity", "todo"),
      step("plan-budget", "todo"),
    ];
    expect(label(fresh, true)).toBe("account");
    // Haushalt opens with the statement: its own promise, not the account's.
    expect(label(fresh, true, "fetch-activity")).toBe("booking");
    const booked = [step("setup-accounts", "done"), ...fresh.slice(1)];
    expect(label(booked, false)).toBe("1/3");
  });

  it("promises no number once the steps that bring it are put off", () => {
    expect(
      label(
        [
          step("setup-accounts", "skipped"),
          step("fetch-activity", "skipped"),
          step("plan-budget", "todo"),
        ],
        true,
      ),
    ).toBe("0/3");
  });
});
