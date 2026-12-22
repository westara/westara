"use client";

import { useMemo } from "react";

import { CaptainStepProgress } from "@/components/captain/captain-step-progress";
import { useImportCopy } from "@/hooks/use-import-copy";
import type { ImportWizardStep } from "@/lib/captain/import/import-preview-shared";
import { IMPORT_WIZARD_STEP_IDS } from "@/lib/captain/import/import-preview-shared";

type ImportStepIndicatorProps = {
  active: ImportWizardStep;
};

const VISIBLE_STEP_IDS = IMPORT_WIZARD_STEP_IDS.filter(
  (id) => id !== "importing",
);

function stepIndex(id: ImportWizardStep) {
  return IMPORT_WIZARD_STEP_IDS.indexOf(id);
}

function resolveImportCurrentStep(active: ImportWizardStep): string {
  if (active === "importing") return "confirm";
  return active;
}

export function ImportStepIndicator({ active }: ImportStepIndicatorProps) {
  const copy = useImportCopy();

  const steps = useMemo(
    () =>
      VISIBLE_STEP_IDS.map((stepId) => {
        const step = copy.steps.find((candidate) => candidate.id === stepId);
        return { id: stepId, label: step?.label ?? stepId };
      }),
    [copy.steps],
  );

  const currentStep = resolveImportCurrentStep(active);
  const activeIdx = stepIndex(active === "importing" ? "confirm" : active);

  const completedStepIds = useMemo(() => {
    if (active === "complete") return steps.map((step) => step.id);
    return steps.slice(0, activeIdx).map((step) => step.id);
  }, [active, activeIdx, steps]);

  return (
    <CaptainStepProgress
      className="fleet-stagger"
      layout="horizontal"
      steps={steps}
      currentStep={currentStep}
      completedStepIds={completedStepIds}
      aria-label={copy.wizard.stepIndicatorAria}
    />
  );
}
