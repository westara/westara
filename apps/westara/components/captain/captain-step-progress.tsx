"use client";

import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";

export type CaptainStep = {
  id: string;
  label: string;
};

export type CaptainStepProgressLayout = "compact" | "horizontal" | "vertical";

export type CaptainStepProgressProps = {
  steps: CaptainStep[];
  currentStep: string;
  completedStepIds?: string[];
  progressValue?: number;
  goalGradient?: boolean;
  headStart?: number;
  minFloor?: number;
  layout?: CaptainStepProgressLayout;
  showProgressBar?: boolean;
  progressCaption?: string;
  className?: string;
  "aria-label"?: string;
  /**
   * When set, steps with `clickable` state become buttons (e.g. jump back
   * in onboarding). Parent decides which indices are allowed.
   */
  onStepSelect?: (stepId: string) => void;
  /** Step ids that may be selected when `onStepSelect` is set. */
  selectableStepIds?: readonly string[];
};

type StepState = {
  done: boolean;
  active: boolean;
};

function resolveStepStates(
  steps: CaptainStep[],
  currentStep: string,
  completedStepIds?: string[],
): StepState[] {
  const currentIdx = steps.findIndex((step) => step.id === currentStep);

  return steps.map((step, index) => {
    const done = completedStepIds
      ? completedStepIds.includes(step.id)
      : currentIdx >= 0 && index < currentIdx;
    const active = step.id === currentStep;
    return { done, active };
  });
}

function useStepChangePulse(currentStep: string): boolean {
  const reducedMotion = usePrefersReducedMotion();
  const previousStep = useRef(currentStep);
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      previousStep.current = currentStep;
      return;
    }
    if (previousStep.current !== currentStep) {
      setPulse(true);
      const timer = window.setTimeout(() => setPulse(false), 600);
      previousStep.current = currentStep;
      return () => window.clearTimeout(timer);
    }
  }, [currentStep, reducedMotion]);

  return pulse;
}

function StepDisc({
  index,
  state,
  pulse,
  compact,
}: {
  index: number;
  state: StepState;
  pulse?: boolean;
  compact?: boolean;
}) {
  const { done, active } = state;

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold transition-colors duration-captain-whisper ease-captain-calm",
        compact ? "size-8 text-xs sm:size-7" : "size-7 text-xs",
        active && "bg-[var(--captain-gold-cta)] text-[var(--captain-on-gold)]",
        active && pulse && "onboarding-step-disc-pulse",
        done && !active && "bg-emerald-500/15 text-emerald-500",
        !done && !active && "border border-border/80 bg-muted/30",
      )}
      aria-hidden
    >
      {done && !active ? (
        <Check className="size-3.5" strokeWidth={2.5} />
      ) : (
        index + 1
      )}
    </span>
  );
}

function stepIsSelectable(
  stepId: string,
  state: StepState,
  onStepSelect?: (stepId: string) => void,
  selectableStepIds?: readonly string[],
): boolean {
  if (!onStepSelect) return false;
  if (selectableStepIds) return selectableStepIds.includes(stepId);
  return state.done || state.active;
}

/**
 * Phone / tablet onboarding rail. Equal columns: disc, then a reserved
 * one-line name. Every name stays mounted so the discs do not slide when
 * the active step changes.
 */
function CompactStepRail({
  steps,
  states,
  ariaLabel,
  pulse,
  onStepSelect,
  selectableStepIds,
}: {
  steps: CaptainStep[];
  states: StepState[];
  ariaLabel?: string;
  pulse?: boolean;
  onStepSelect?: (stepId: string) => void;
  selectableStepIds?: readonly string[];
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="w-full [--step-disc:2rem] sm:[--step-disc:1.75rem]"
    >
      <ol
        className="grid w-full items-start"
        style={{
          gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
        }}
      >
        {steps.map((step, index) => {
          const state = states[index] ?? { done: false, active: false };
          const canSelect = stepIsSelectable(
            step.id,
            state,
            onStepSelect,
            selectableStepIds,
          );
          const controlClass = cn(
            "relative z-10 flex w-full min-w-0 flex-col items-center gap-1.5 rounded-lg",
            canSelect && "captain-focus-ring captain-touch",
            canSelect && !state.active && "hover:opacity-90",
          );
          const body = (
            <>
              <StepDisc index={index} state={state} pulse={pulse} compact />
              <span
                className={cn(
                  /* One reserved line — a wrap would push the progress bar. */
                  "captain-type-meta block h-5 w-full truncate px-0.5 text-center font-medium leading-5 transition-colors duration-captain-whisper ease-captain-calm",
                  state.active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {step.label}
              </span>
            </>
          );
          return (
            <li key={step.id} className="relative min-w-0">
              {index < steps.length - 1 ? (
                <span
                  className="pointer-events-none absolute top-[calc(var(--step-disc)/2)] left-full z-0 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-border/70 sm:w-6"
                  aria-hidden
                />
              ) : null}
              {canSelect ? (
                <button
                  type="button"
                  onClick={() => onStepSelect?.(step.id)}
                  aria-current={state.active ? "step" : undefined}
                  className={controlClass}
                >
                  {body}
                </button>
              ) : (
                <div
                  className={controlClass}
                  aria-current={state.active ? "step" : undefined}
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function HorizontalStepRail({
  steps,
  states,
  ariaLabel,
  pulse,
  onStepSelect,
  selectableStepIds,
}: {
  steps: CaptainStep[];
  states: StepState[];
  ariaLabel?: string;
  pulse?: boolean;
  onStepSelect?: (stepId: string) => void;
  selectableStepIds?: readonly string[];
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="flex items-center gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-3 [&::-webkit-scrollbar]:hidden"
    >
      {steps.map((step, index) => {
        const state = states[index] ?? { done: false, active: false };
        const canSelect = stepIsSelectable(
          step.id,
          state,
          onStepSelect,
          selectableStepIds,
        );
        const discAndLabel = (
          <>
            <StepDisc index={index} state={state} pulse={pulse} />
            <span
              className={cn(
                "captain-type-meta sr-only font-medium leading-tight sm:inline",
                state.active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {step.label}
            </span>
          </>
        );
        return (
          <div
            key={step.id}
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            {canSelect ? (
              <button
                type="button"
                onClick={() => onStepSelect?.(step.id)}
                aria-current={state.active ? "step" : undefined}
                className={cn(
                  "captain-focus-ring captain-touch flex shrink-0 items-center gap-1.5 rounded-lg sm:gap-2",
                  !state.active && "hover:opacity-90",
                )}
              >
                {discAndLabel}
              </button>
            ) : (
              <div
                className="flex shrink-0 items-center gap-1.5 sm:gap-2"
                aria-current={state.active ? "step" : undefined}
              >
                {discAndLabel}
              </div>
            )}
            {index < steps.length - 1 ? (
              <div
                className="hidden h-px w-6 shrink-0 bg-border/70 sm:block"
                aria-hidden
              />
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

function VerticalStepRail({
  steps,
  states,
  ariaLabel,
  pulse,
  onStepSelect,
  selectableStepIds,
}: {
  steps: CaptainStep[];
  states: StepState[];
  ariaLabel?: string;
  pulse?: boolean;
  onStepSelect?: (stepId: string) => void;
  selectableStepIds?: readonly string[];
}) {
  return (
    <nav aria-label={ariaLabel}>
      <ol className="space-y-1">
        {steps.map((step, index) => {
          const state = states[index];
          const canSelect =
            Boolean(onStepSelect) &&
            (selectableStepIds
              ? selectableStepIds.includes(step.id)
              : state.done || state.active);
          const rowClass = cn(
            "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors",
            state.active && "bg-[var(--captain-gold)]/10 text-foreground",
            state.done && !state.active && "text-muted-foreground",
            !state.done && !state.active && "text-muted-foreground/60",
            canSelect &&
              !state.active &&
              "hover:bg-muted/40 hover:text-foreground",
            canSelect && "captain-focus-ring captain-touch cursor-pointer",
            !canSelect && "cursor-default",
          );
          return (
            <li key={step.id}>
              {canSelect ? (
                <button
                  type="button"
                  onClick={() => onStepSelect?.(step.id)}
                  className={rowClass}
                  aria-current={state.active ? "step" : undefined}
                >
                  <StepDisc index={index} state={state} pulse={pulse} />
                  <span className="font-medium">{step.label}</span>
                </button>
              ) : (
                <div
                  className={rowClass}
                  aria-current={state.active ? "step" : undefined}
                >
                  <StepDisc index={index} state={state} pulse={pulse} />
                  <span className="font-medium">{step.label}</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Compound step rail + optional {@link CaptainProgress} for multi-step captain flows.
 */
export function CaptainStepProgress({
  steps,
  currentStep,
  completedStepIds,
  progressValue,
  goalGradient = false,
  headStart,
  minFloor,
  layout = "horizontal",
  showProgressBar = false,
  progressCaption,
  className,
  "aria-label": ariaLabel,
  onStepSelect,
  selectableStepIds,
}: CaptainStepProgressProps) {
  const states = useMemo(
    () => resolveStepStates(steps, currentStep, completedStepIds),
    [completedStepIds, currentStep, steps],
  );

  const currentIdx = steps.findIndex((step) => step.id === currentStep);
  const derivedProgress =
    progressValue ??
    (steps.length > 0 && currentIdx >= 0
      ? ((currentIdx + 1) / steps.length) * 100
      : 0);

  const stepPulse = useStepChangePulse(currentStep);

  return (
    <div
      className={cn(
        "flex flex-col",
        /* Compact onboarding: discs + names + bar stay a pair */
        layout === "compact" ? "gap-3.5 sm:gap-4" : "gap-2.5 sm:gap-3",
        className,
      )}
    >
      {layout === "compact" ? (
        <CompactStepRail
          steps={steps}
          states={states}
          ariaLabel={ariaLabel}
          pulse={stepPulse}
          onStepSelect={onStepSelect}
          selectableStepIds={selectableStepIds}
        />
      ) : null}
      {layout === "horizontal" ? (
        <HorizontalStepRail
          steps={steps}
          states={states}
          ariaLabel={ariaLabel}
          pulse={stepPulse}
          onStepSelect={onStepSelect}
          selectableStepIds={selectableStepIds}
        />
      ) : null}
      {layout === "vertical" ? (
        <VerticalStepRail
          steps={steps}
          states={states}
          ariaLabel={ariaLabel}
          pulse={stepPulse}
          onStepSelect={onStepSelect}
          selectableStepIds={selectableStepIds}
        />
      ) : null}
      {showProgressBar ? (
        <CaptainProgress
          value={derivedProgress}
          goalGradient={goalGradient}
          headStart={headStart}
          minFloor={minFloor}
          caption={progressCaption}
          aria-label={ariaLabel}
        />
      ) : null}
    </div>
  );
}
