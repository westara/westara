"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  readPnlVisualBarsEnabled,
  writePnlVisualBarsEnabled,
} from "@/lib/captain/core/pnl-bar-shared";
import {
  FLEET_DEFAULT_COLUMN_PRESET,
  type FleetColumnPreset,
  readFleetColumnPreset,
  subscribeFleetColumnPreset,
  writeFleetColumnPreset,
} from "@/lib/captain/fleet/fleet-table-shared";

const SESSION_PREFERENCE_EVENT = "captain-session-preference";

function subscribeSessionPreferences(onStoreChange: () => void) {
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SESSION_PREFERENCE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SESSION_PREFERENCE_EVENT, handler);
  };
}

function notifySessionPreferenceChange() {
  window.dispatchEvent(new Event(SESSION_PREFERENCE_EVENT));
}

export function useFleetColumnPreset(): [
  FleetColumnPreset,
  (preset: FleetColumnPreset) => void,
] {
  const preset = useSyncExternalStore(
    subscribeFleetColumnPreset,
    readFleetColumnPreset,
    (): FleetColumnPreset => FLEET_DEFAULT_COLUMN_PRESET,
  );

  const setPreset = useCallback((next: FleetColumnPreset) => {
    writeFleetColumnPreset(next);
  }, []);

  return [preset, setPreset];
}

export function usePnlVisualBarsEnabled(): [
  boolean,
  (enabled: boolean) => void,
] {
  const enabled = useSyncExternalStore(
    subscribeSessionPreferences,
    readPnlVisualBarsEnabled,
    () => true,
  );

  const setEnabled = useCallback((next: boolean) => {
    writePnlVisualBarsEnabled(next);
    notifySessionPreferenceChange();
  }, []);

  return [enabled, setEnabled];
}
