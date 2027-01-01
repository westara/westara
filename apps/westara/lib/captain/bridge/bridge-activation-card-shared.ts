/**
 * Pure helpers for the Übersicht Einrichten card.
 * Which row is open, and how many core steps are left.
 */

import type {
  ActivationChecklistModel,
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

/**
 * Sentence under Einrichten. Before the first number it names the one thing
 * that brings it; after that it counts what is done, and only ever goes up.
 */
export function activationGoalLabel(
  model: Pick<
    ActivationChecklistModel,
    | "steps"
    | "goalRemaining"
    | "goalCompleted"
    | "goalTotal"
    | "goalPromisesNumber"
  >,
  copy: {
    activationGoal: string;
    activationGoalBooking: string;
    activationGoalCount: string;
    activationCompleteTitle: string;
  },
  format: (template: string, values: Record<string, number>) => string,
  /** The step the card has open. Defaults to the first open core step. */
  openStepId?: ActivationStepId | null,
): string {
  if (model.goalRemaining <= 0) return copy.activationCompleteTitle;
  if (model.goalPromisesNumber) {
    const next = openStepId ?? activationOpenCoreSteps(model.steps)[0]?.id;
    if (next === "setup-accounts") return copy.activationGoal;
    if (next === "fetch-activity") return copy.activationGoalBooking;
  }
  return format(copy.activationGoalCount, {
    done: model.goalCompleted,
    total: model.goalTotal,
  });
}
