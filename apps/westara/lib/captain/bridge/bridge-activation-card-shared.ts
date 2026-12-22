/**
 * Pure helpers for the Übersicht Einrichten card.
 * Which row is open, and how many core steps are left.
 */

import type {
  ActivationChecklistStep,
  ActivationStepId,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";

/** Core rows still waiting on a real event. */
export function activationOpenCoreSteps(
  steps: readonly ActivationChecklistStep[],
): ActivationChecklistStep[] {
  return steps.filter(
    (step) => step.tier === "required" && step.status === "todo",
  );
}

/**
 * Später moves to the next open core step.
 * One open step collapses until the captain opens it again.
 */
export function nextExpandedActivationStep(
  steps: readonly ActivationChecklistStep[],
  current: ActivationStepId | null,
): ActivationStepId | null {
  const open = activationOpenCoreSteps(steps);
  if (open.length === 0) return null;
  if (current == null) return open[0]?.id ?? null;
  if (open.length === 1) return null;
  const index = open.findIndex((step) => step.id === current);
  const next = open[(index < 0 ? 0 : index + 1) % open.length];
  if (!next || next.id === current) return null;
  return next.id;
}

export function activationStepsRemaining(
  steps: readonly ActivationChecklistStep[],
): number {
  return activationOpenCoreSteps(steps).length;
}

/** Sentence under Set up. The real-number promise stops once that number exists. */
export function activationGoalLabel(
  remaining: number,
  promisesNumber: boolean,
  templates: {
    promise: string;
    promiseOne: string;
    later: string;
    laterOne: string;
    done: string;
  },
  format: (template: string, remaining: number) => string,
): string {
  if (remaining <= 0) return templates.done;
  if (remaining === 1) {
    return promisesNumber ? templates.promiseOne : templates.laterOne;
  }
  return format(
    promisesNumber ? templates.promise : templates.later,
    remaining,
  );
}
