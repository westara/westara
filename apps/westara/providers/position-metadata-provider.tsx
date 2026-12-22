"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { LogbookInstrumentFeedSheet } from "@/components/captain/logbook/logbook-instrument-feed-sheet";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  resolveFleetInstrumentForFeed,
  type SavedInstrumentMark,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";

type PositionMetadataListeners = {
  onUpdated?: (holding: FleetRow) => void;
  onDeleted?: (holdingId: string) => void;
  onFeedSaved?: (
    instrument: UserInstrumentRow,
    mark?: SavedInstrumentMark | null,
  ) => void;
};

type PositionMetadataContextValue = {
  openConfigureFeed: (row: FleetRow) => void;
  reportUpdated: (holding: FleetRow) => void;
  reportDeleted: (holdingId: string) => void;
  subscribe: (listeners: PositionMetadataListeners) => () => void;
};

const PositionMetadataContext =
  createContext<PositionMetadataContextValue | null>(null);

export function PositionMetadataProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [feedInstrument, setFeedInstrument] =
    useState<UserInstrumentRow | null>(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const listenersRef = useRef(new Set<PositionMetadataListeners>());

  const openConfigureFeed = useCallback((row: FleetRow) => {
    const instrument = resolveFleetInstrumentForFeed(row, new Map());
    if (!instrument) return;
    setFeedInstrument(instrument);
    setFeedOpen(true);
  }, []);

  const subscribe = useCallback((listeners: PositionMetadataListeners) => {
    listenersRef.current.add(listeners);
    return () => {
      listenersRef.current.delete(listeners);
    };
  }, []);

  const emit = useCallback(
    (fn: (listener: PositionMetadataListeners) => void) => {
      for (const listener of listenersRef.current) fn(listener);
    },
    [],
  );

  const reportUpdated = useCallback(
    (next: FleetRow) => {
      emit((listener) => listener.onUpdated?.(next));
    },
    [emit],
  );

  const reportDeleted = useCallback(
    (holdingId: string) => {
      emit((listener) => listener.onDeleted?.(holdingId));
    },
    [emit],
  );

  const handleFeedSaved = useCallback(
    (instrument: UserInstrumentRow, mark?: SavedInstrumentMark | null) => {
      emit((listener) => listener.onFeedSaved?.(instrument, mark));
    },
    [emit],
  );

  const value = useMemo(
    () => ({
      openConfigureFeed,
      reportUpdated,
      reportDeleted,
      subscribe,
    }),
    [openConfigureFeed, reportDeleted, reportUpdated, subscribe],
  );

  return (
    <PositionMetadataContext.Provider value={value}>
      {children}
      <LogbookInstrumentFeedSheet
        open={feedOpen}
        instrument={feedInstrument}
        onOpenChange={(nextOpen) => {
          setFeedOpen(nextOpen);
          if (!nextOpen) setFeedInstrument(null);
        }}
        onSaved={handleFeedSaved}
      />
    </PositionMetadataContext.Provider>
  );
}

export function usePositionMetadata(): PositionMetadataContextValue {
  const ctx = useContext(PositionMetadataContext);
  if (ctx === null) {
    throw new Error(
      "usePositionMetadata must be used within PositionMetadataProvider",
    );
  }
  return ctx;
}

export function useOptionalPositionMetadata(): PositionMetadataContextValue | null {
  return useContext(PositionMetadataContext);
}

/** Page-level refresh when position details save, delete, or a listing is saved. */
export function usePositionMetadataEvents(
  listeners: PositionMetadataListeners,
) {
  const ctx = useOptionalPositionMetadata();
  const { onUpdated, onDeleted, onFeedSaved } = listeners;

  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribe({ onUpdated, onDeleted, onFeedSaved });
  }, [ctx, onDeleted, onFeedSaved, onUpdated]);
}
