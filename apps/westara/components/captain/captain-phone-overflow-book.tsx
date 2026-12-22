"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useState,
} from "react";

import type { HouseholdSnapshotExportInput } from "@/lib/captain/bridge/household-snapshot-export";

export type PhoneOverflowBookActions = {
  snapshot: HouseholdSnapshotExportInput | null;
  showTransactionsImport: boolean;
  showBookingsImport: boolean;
};

const PhoneOverflowBookContext = createContext<PhoneOverflowBookActions | null>(
  null,
);
const PhoneOverflowBookSetContext = createContext<
  (actions: PhoneOverflowBookActions | null) => void
>(() => {});

export function CaptainPhoneOverflowBookProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [actions, setActions] = useState<PhoneOverflowBookActions | null>(null);
  return (
    <PhoneOverflowBookSetContext.Provider value={setActions}>
      <PhoneOverflowBookContext.Provider value={actions}>
        {children}
      </PhoneOverflowBookContext.Provider>
    </PhoneOverflowBookSetContext.Provider>
  );
}

export function usePhoneOverflowBookActions(): PhoneOverflowBookActions | null {
  const actions = useContext(PhoneOverflowBookContext);
  if (!actions) return null;
  if (
    actions.snapshot == null &&
    !actions.showTransactionsImport &&
    !actions.showBookingsImport
  ) {
    return null;
  }
  return actions;
}

/** Übersicht registers import and snapshot rows for the phone header menu. */
export function RegisterPhoneOverflowBookActions(
  props: PhoneOverflowBookActions,
) {
  const setActions = useContext(PhoneOverflowBookSetContext);
  const { snapshot, showTransactionsImport, showBookingsImport } = props;
  useLayoutEffect(() => {
    setActions({ snapshot, showTransactionsImport, showBookingsImport });
    return () => setActions(null);
  }, [setActions, snapshot, showTransactionsImport, showBookingsImport]);
  return null;
}
