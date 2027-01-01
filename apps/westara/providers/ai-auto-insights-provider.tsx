"use client";

import { createContext, useContext, useState } from "react";

type AiAutoInsightsContextValue = {
  autoInsightsOff: boolean;
  setAutoInsightsOff: (off: boolean) => void;
};

const noop = () => {};

const AiAutoInsightsContext = createContext<AiAutoInsightsContextValue>({
  autoInsightsOff: false,
  setAutoInsightsOff: noop,
});

/**
 * Exposes the user's "No AI" (automatic AI off) preference from the server
 * shell layout so inline NoBuiltInAiHint spots resolve to "no_ai" without
 * per-view prop drilling. Defaults to false outside the provider in unit tests.
 *
 * The value is client state seeded from the layout, so the automatic-AI
 * switch can update every hint at once without a page reload
 * (card 364692990).
 */
export function AiAutoInsightsProvider({
  autoInsightsOff,
  children,
}: {
  autoInsightsOff: boolean;
  children: React.ReactNode;
}) {
  const [off, setOff] = useState(autoInsightsOff);
  const [seed, setSeed] = useState(autoInsightsOff);

  // Follow a fresh server value (e.g. router.refresh) when it changes.
  if (seed !== autoInsightsOff) {
    setSeed(autoInsightsOff);
    setOff(autoInsightsOff);
  }

  return (
    <AiAutoInsightsContext.Provider
      value={{ autoInsightsOff: off, setAutoInsightsOff: setOff }}
    >
      {children}
    </AiAutoInsightsContext.Provider>
  );
}

export function useAiAutoInsightsOffOptional(): boolean {
  return useContext(AiAutoInsightsContext).autoInsightsOff;
}

/** Setter for the automatic-AI switch; a no-op outside the provider. */
export function useSetAiAutoInsightsOffOptional(): (off: boolean) => void {
  return useContext(AiAutoInsightsContext).setAutoInsightsOff;
}
