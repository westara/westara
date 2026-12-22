"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";

import { AuthFlowUtilities } from "@/components/auth/auth-flow-shell";
import { CaptainStepProgress } from "@/components/captain/captain-step-progress";
import { OnboardingShellActions } from "@/components/onboarding/onboarding-shell-actions";
import { OnboardingShellBrand } from "@/components/onboarding/onboarding-shell-brand";
import { OnboardingShellHeader } from "@/components/onboarding/onboarding-shell-header";
import { useOnboardingCopy } from "@/hooks/use-onboarding-copy";
import {
  ONBOARDING_ATMOSPHERE_CLASS,
  ONBOARDING_PANEL_CLASS,
} from "@/lib/captain/theme/quiet-surface-shared";
import { resolveOnboardingProgressIndex } from "@/lib/onboarding/onboarding-progress-shared";
import type { OnboardingStep } from "@/lib/onboarding/onboarding-shared";
import { cn } from "@/lib/utils";

type OnboardingFlowShellProps = {
  children: ReactNode;
  stepIndex: number;
  currentStep: OnboardingStep;
  visibleSteps: readonly OnboardingStep[];
  /** Jump to a visited step from the rail (sidebar + mobile). */
  onStepSelect?: (step: OnboardingStep) => void;
  /** Step ids the user may open (typically up to max visited). */
  selectableStepIds?: readonly OnboardingStep[];
};

export function OnboardingFlowShell({
  children,
  stepIndex,
  currentStep,
  visibleSteps,
  onStepSelect,
  selectableStepIds,
}: OnboardingFlowShellProps) {
  const copy = useOnboardingCopy();
  const totalSteps = visibleSteps.length;
  const progress = ((stepIndex + 1) / totalSteps) * 100;
  const { current: progressCurrent, total: progressTotal } =
    resolveOnboardingProgressIndex(currentStep, visibleSteps);
  const header = copy.shell.contextForStep(
    currentStep,
    progressCurrent,
    progressTotal,
  );
  /* Compact rail already shows the active step name — skip duplicate “Step n of m”. */

  const steps = useMemo(
    () =>
      visibleSteps.map((step) => ({
        id: step,
        label: copy.shell.stepLabels[step],
      })),
    [copy.shell.stepLabels, visibleSteps],
  );

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      {/* Shared Clean Light cream / night navy — see quiet-surface-shared */}
      <div className={ONBOARDING_ATMOSPHERE_CLASS} aria-hidden />

      <a
        href="#onboarding-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-30 focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-sm"
      >
        {copy.shell.skipToContent}
      </a>

      {/* onboarding-flow-shell: safe-area padding via globals.css */}
      <div className="onboarding-flow-shell relative z-10 mx-auto max-w-5xl sm:px-6 sm:py-12">
        {/*
          Mobile chrome: auth-style top bar (brand | utils), then full-width
          title + progress — not mark+H1+utils crammed in one items-start row.
        */}
        <header className="mb-8 sm:mb-10">
          <div className="onboarding-shell-chrome">
            <OnboardingShellBrand />
            {/*
              Order: Feedback · locale · theme · Sign out (far right).
              Logout last = standard account chrome; avoids “exit” sitting mid-cluster.
            */}
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <OnboardingShellActions variant="feedbackOnly" />
              <AuthFlowUtilities compact className="shrink-0" />
              <OnboardingShellActions variant="signOutOnly" />
            </div>
          </div>

          <div className="mt-6 sm:mt-8">
            <OnboardingShellHeader
              headerKey={currentStep}
              eyebrow={copy.shell.commandSetup}
              title={header.title}
              reassurance={header.reassurance}
            />
          </div>

          {/* Mobile / tablet: step rail + bar under title; desktop uses left rail */}
          <CaptainStepProgress
            className="mt-6 sm:mt-8 lg:hidden"
            layout="compact"
            showProgressBar
            goalGradient
            headStart={15}
            steps={steps}
            currentStep={currentStep}
            progressValue={progress}
            aria-label={copy.shell.progressAria}
            onStepSelect={
              onStepSelect
                ? (id) => onStepSelect(id as OnboardingStep)
                : undefined
            }
            selectableStepIds={selectableStepIds}
          />
        </header>

        <div className="mb-6 grid gap-5 sm:mb-8 sm:gap-6 lg:grid-cols-[220px_1fr]">
          <CaptainStepProgress
            className="hidden lg:block"
            layout="vertical"
            steps={steps}
            currentStep={currentStep}
            aria-label={copy.shell.progressAria}
            onStepSelect={
              onStepSelect
                ? (id) => onStepSelect(id as OnboardingStep)
                : undefined
            }
            selectableStepIds={selectableStepIds}
          />

          <div id="onboarding-main" className="min-w-0 scroll-mt-24">
            <div className={cn(ONBOARDING_PANEL_CLASS, "p-0 sm:p-8")}>
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
