"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

import { useEntitlements } from "@/hooks/use-entitlements";
import {
  DEFAULT_CONTRACTS_ENABLED,
  normalizeContractsEnabled,
  resolveContractsNavEnabled,
} from "@/lib/captain/core/contracts-preference-shared";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type CaptainContractsContextValue = {
  contractsEnabled: boolean;
  setContractsEnabled: (next: boolean) => void;
};

const CaptainContractsContext =
  createContext<CaptainContractsContextValue | null>(null);

export function CaptainContractsProvider({
  children,
  initialEnabled = DEFAULT_CONTRACTS_ENABLED,
}: {
  children: ReactNode;
  initialEnabled?: boolean | null;
}) {
  const { focus } = useCaptainFocus();
  const { entitlements } = useEntitlements();
  const resolved = resolveContractsNavEnabled({
    focus,
    entitled: entitlements
      ? hasFeatureAccess(entitlements, "household_contracts")
      : null,
    serverEnabled: normalizeContractsEnabled(initialEnabled),
  });
  const [contractsEnabled, setEnabled] = useState(resolved);
  const [seenResolved, setSeenResolved] = useState(resolved);
  // Focus switches and router.refresh() pass a new flag. useState would
  // otherwise keep the first paint and leave Contracts out of the sidebar.
  if (resolved !== seenResolved) {
    setSeenResolved(resolved);
    setEnabled(resolved);
  }

  const value = useMemo(
    () => ({
      contractsEnabled,
      setContractsEnabled: (next: boolean) => {
        setEnabled(normalizeContractsEnabled(next));
      },
    }),
    [contractsEnabled],
  );

  return (
    <CaptainContractsContext.Provider value={value}>
      {children}
    </CaptainContractsContext.Provider>
  );
}

export function useCaptainContracts(): CaptainContractsContextValue {
  const context = useContext(CaptainContractsContext);
  if (!context) {
    return {
      contractsEnabled: DEFAULT_CONTRACTS_ENABLED,
      setContractsEnabled: () => {},
    };
  }
  return context;
}
