"use client";

import { createContext, type ReactNode, useContext } from "react";

const CaptainRadarAccessContext = createContext(false);

/**
 * Server-resolved Radar preview flag (ops staff via `isStaffUser`).
 * Keeps sidebar / palette in sync without waiting on client session.
 * Default `false` = fail-closed outside the provider tree.
 */
export function CaptainRadarAccessProvider({
  allowed,
  children,
}: {
  allowed: boolean;
  children: ReactNode;
}) {
  return (
    <CaptainRadarAccessContext.Provider value={allowed}>
      {children}
    </CaptainRadarAccessContext.Provider>
  );
}

export function useRadarPreviewAccess(): boolean {
  return useContext(CaptainRadarAccessContext);
}
