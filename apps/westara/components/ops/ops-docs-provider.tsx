"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import type { OpsDocRef } from "@/lib/ops/ops-docs-shared";

const OpsDocSheet = dynamic(
  () => import("@/components/ops/ops-doc-sheet").then((mod) => mod.OpsDocSheet),
  { ssr: false },
);

type OpsDocsContextValue = {
  openDoc: (ref: OpsDocRef) => void;
};

const OpsDocsContext = createContext<OpsDocsContextValue | null>(null);

/**
 * One in-app docs sheet for the Ops console (or staff MFA chrome).
 * Cards and page headers call `useOpsDocs().openDoc`.
 */
export function OpsDocsProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<OpsDocRef | null>(null);
  const [open, setOpen] = useState(false);
  const [generation, setGeneration] = useState(0);

  const openDoc = useCallback((ref: OpsDocRef) => {
    setTarget(ref);
    setOpen(true);
    setGeneration((n) => n + 1);
  }, []);

  const value = useMemo(() => ({ openDoc }), [openDoc]);

  return (
    <OpsDocsContext.Provider value={value}>
      {children}
      {target !== null ? (
        <OpsDocSheet
          target={target}
          open={open}
          generation={generation}
          onOpenChange={setOpen}
        />
      ) : null}
    </OpsDocsContext.Provider>
  );
}

export function useOpsDocs(): OpsDocsContextValue {
  const ctx = useContext(OpsDocsContext);
  if (!ctx) {
    throw new Error("useOpsDocs must be used within OpsDocsProvider");
  }
  return ctx;
}
