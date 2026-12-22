"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import {
  type UseBridgeSignalsInput,
  useBridgeSignals,
} from "@/hooks/use-bridge-signals";
import type { BridgeSignalsVisibility } from "@/lib/captain/bridge/bridge-signals-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

export type BridgeMorningStoryInput = Omit<
  UseBridgeSignalsInput,
  "captainFocus"
>;

type BridgeMorningStoryContextValue = {
  signals: BridgeSignalsVisibility;
};

const BridgeMorningStoryContext =
  createContext<BridgeMorningStoryContextValue | null>(null);

/**
 * Owns Bridge setup-surface visibility once per page (activation + tracking).
 */
export function BridgeMorningStoryProvider({
  input,
  children,
}: {
  input: BridgeMorningStoryInput;
  children: ReactNode;
}) {
  const { focus } = useCaptainFocus();

  // Stable input identity so useBridgeSignals getSnapshot is not rebuilt every render.
  const signalsInput = useMemo(
    () => ({
      captainFocus: focus,
      onboardingSnapshot: input.onboardingSnapshot,
      features: input.features,
      firstNetWorthFacts: input.firstNetWorthFacts,
    }),
    [focus, input.onboardingSnapshot, input.features, input.firstNetWorthFacts],
  );

  const signals = useBridgeSignals(signalsInput);

  const value = useMemo(() => ({ signals }), [signals]);

  return (
    <BridgeMorningStoryContext.Provider value={value}>
      {children}
    </BridgeMorningStoryContext.Provider>
  );
}

export function useBridgeMorningStory(): BridgeMorningStoryContextValue {
  const ctx = useContext(BridgeMorningStoryContext);
  if (!ctx) {
    throw new Error(
      "useBridgeMorningStory must be used within BridgeMorningStoryProvider",
    );
  }
  return ctx;
}
