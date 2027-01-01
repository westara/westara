/**
 * Header Einrichten menu.
 * Open work first (required, then optional). Settled steps follow as
 * one-line checks, in checklist order. Demnächst stays on the Übersicht card.
 */

import {
  type ActivationChecklistStep,
  activationStepOpensBankConnect,
  activationStepRowHref,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";

export type SetupMenuStepRole = "next" | "open" | "done";

export type SetupMenuStep = {
  id: ActivationChecklistStep["id"];
  role: SetupMenuStepRole;
  optional: boolean;
  planLocked: boolean;
  /** Row destination. Null when the step stays on this page, or was skipped. */
  href: string | null;
  opensBank: boolean;
};

const OPEN_STATUS = new Set<ActivationChecklistStep["status"]>([
  "todo",
  "plan_locked",
]);

const SETTLED_STATUS = new Set<ActivationChecklistStep["status"]>([
  "done",
  "skipped",
]);

function menuRow(
  step: ActivationChecklistStep,
  role: SetupMenuStepRole,
): SetupMenuStep {
  return {
    id: step.id,
    role,
    optional: step.tier === "optional",
    planLocked: step.status === "plan_locked",
    href: activationStepRowHref(step),
    // „Umsätze holen“ leads to the statement import, as its button does.
    opensBank:
      step.id !== "fetch-activity" && activationStepOpensBankConnect(step),
  };
}

/**
 * Work first, then what is already settled.
 * The first open row is the one expanded step. A finished list has no
 * expanded row. Roadmap / Demnächst never appears here.
 */
export function setupMenuSteps(
  steps: readonly ActivationChecklistStep[],
): SetupMenuStep[] {
  const openRequired: ActivationChecklistStep[] = [];
  const openOptional: ActivationChecklistStep[] = [];
  const settled: ActivationChecklistStep[] = [];

  for (const step of steps) {
    if (step.status === "coming_soon" || step.tier === "roadmap") continue;
    if (OPEN_STATUS.has(step.status)) {
      if (step.tier === "optional") openOptional.push(step);
      else openRequired.push(step);
    } else if (SETTLED_STATUS.has(step.status)) {
      settled.push(step);
    }
  }

  const ordered = [...openRequired, ...openOptional, ...settled];
  return ordered.map((step, index) =>
    menuRow(
      step,
      OPEN_STATUS.has(step.status) ? (index === 0 ? "next" : "open") : "done",
    ),
  );
}

/**
 * Keep the header ring after the post-setup window when a real todo remains.
 * Plan-locked upsells do not pin the icon on the bar forever.
 */
export function setupMenuKeepsHeader(
  steps: readonly ActivationChecklistStep[],
): boolean {
  return steps.some((step) => step.status === "todo");
}
