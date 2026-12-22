"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";

type CaptainFocusContextValue = {
  focus: CaptainFocus;
  setFocus: (next: CaptainFocus) => void;
};

const CaptainFocusContext = createContext<CaptainFocusContextValue | null>(
  null,
);

type CaptainFocusProviderProps = {
  children: ReactNode;
  initialFocus?: CaptainFocus | string | null;
};

export function CaptainFocusProvider({
  children,
  initialFocus = DEFAULT_CAPTAIN_FOCUS,
}: CaptainFocusProviderProps) {
  const serverFocus = normalizeCaptainFocus(initialFocus);
  const [focus, setFocusState] = useState<CaptainFocus>(serverFocus);
  const [seenServerFocus, setSeenServerFocus] = useState(serverFocus);
  // Layout passes a new focus after router.refresh(). useState would
  // otherwise keep the focus from the first mount.
  if (serverFocus !== seenServerFocus) {
    setSeenServerFocus(serverFocus);
    setFocusState(serverFocus);
  }

  const value = useMemo(
    () => ({
      focus,
      setFocus: (next: CaptainFocus) => {
        setFocusState(normalizeCaptainFocus(next));
      },
    }),
    [focus],
  );

  return (
    <CaptainFocusContext.Provider value={value}>
      {children}
    </CaptainFocusContext.Provider>
  );
}

export function useCaptainFocus(): CaptainFocusContextValue {
  const context = useContext(CaptainFocusContext);
  if (!context) {
    return {
      focus: DEFAULT_CAPTAIN_FOCUS,
      setFocus: () => {},
    };
  }
  return context;
}
