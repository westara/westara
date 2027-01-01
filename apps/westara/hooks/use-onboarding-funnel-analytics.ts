"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { trackOnboardingFunnelEvent } from "@/lib/onboarding/onboarding-funnel-analytics-client";
import {
  buildAbandonedPayload,
  buildStepCompletedPayload,
  createOnboardingFunnelTimer,
  type OnboardingFunnelStep,
  type OnboardingFunnelTimer,
} from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import type { OnboardingPortfolioChoice } from "@/lib/onboarding/onboarding-shared";

type FunnelContext = {
  step: OnboardingFunnelStep;
  captainFocus: CaptainFocus;
  portfolioChoice: OnboardingPortfolioChoice;
};

export function useOnboardingFunnelAnalytics() {
  const timerRef = useRef<OnboardingFunnelTimer>(createOnboardingFunnelTimer());
  const contextRef = useRef<FunnelContext | null>(null);
  const abandonedRef = useRef(false);

  const syncContext = useCallback((context: FunnelContext) => {
    contextRef.current = context;
  }, []);

  const trackStepCompleted = useCallback(
    (step: OnboardingFunnelStep, context: FunnelContext) => {
      trackOnboardingFunnelEvent(
        buildStepCompletedPayload({
          step,
          captainFocus: context.captainFocus,
          portfolioChoice: context.portfolioChoice,
          durationMs: timerRef.current.stepDurationMs(),
        }),
      );
      timerRef.current.resetStep();
    },
    [],
  );

  const getTotalDurationMs = useCallback(() => {
    return timerRef.current.totalDurationMs();
  }, []);

  useEffect(() => {
    function emitAbandoned() {
      if (abandonedRef.current) return;
      const context = contextRef.current;
      if (!context || context.step === "complete") return;
      abandonedRef.current = true;
      trackOnboardingFunnelEvent(
        buildAbandonedPayload({
          step: context.step,
          captainFocus: context.captainFocus,
          portfolioChoice: context.portfolioChoice,
          totalDurationMs: timerRef.current.totalDurationMs(),
        }),
        { keepalive: true, unload: true },
      );
    }

    window.addEventListener("pagehide", emitAbandoned);
    return () => window.removeEventListener("pagehide", emitAbandoned);
  }, []);

  return {
    syncContext,
    trackStepCompleted,
    getTotalDurationMs,
  };
}
