import type { ReactNode } from "react";

/**
 * Step content whisper enter — CSS only; disabled via prefers-reduced-motion.
 *
 * Callers must pass React `key={step}` on this component so the enter
 * animation re-runs on step change (remount). An inner key alone is easy to
 * get wrong; the prop documents the step for tests/debug without driving keys.
 */
type OnboardingStepTransitionProps = {
  /** Active step id — for debugging / future analytics; remount via parent `key`. */
  stepKey: string;
  children: ReactNode;
};

export function OnboardingStepTransition({
  stepKey,
  children,
}: OnboardingStepTransitionProps) {
  return (
    <div data-onboarding-step={stepKey} className="captain-whisper-enter">
      {children}
    </div>
  );
}
