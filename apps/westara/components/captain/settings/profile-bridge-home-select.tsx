"use client";

import { History, Home, TrendingUp } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { writeBridgeHomeCookie } from "@/lib/captain/bridge/bridge-home-client";
import {
  BRIDGE_HOME_CHOICES,
  BRIDGE_HOME_PIN_COOKIE,
  type BridgeHomeChoice,
  readBridgeHomeChoiceFromCookie,
} from "@/lib/captain/bridge/bridge-home-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

const ICONS = { last: History, wealth: TrendingUp, household: Home } as const;

const noopSubscribe = () => () => {};

/**
 * Einstellungen → Startseite (2026-12-21): which Übersicht dashboard
 * `/bridge` opens on this device when the app shows both. A device cookie,
 * not account data, so the phone can open Haushalt and the desk Vermögen.
 */
export function ProfileBridgeHomeSelect({
  title,
  optionLabels,
  optionDescriptions,
  savedToast,
}: {
  title: string;
  optionLabels: Record<BridgeHomeChoice, string>;
  optionDescriptions: Record<BridgeHomeChoice, string>;
  savedToast: string;
}) {
  // The cookie is the truth; null on the server, read once on the client.
  const stored = useSyncExternalStore(
    noopSubscribe,
    () => readBridgeHomeChoiceFromCookie(document.cookie),
    () => null,
  );
  const [picked, setPicked] = useState<BridgeHomeChoice | null>(null);
  const value = picked ?? stored ?? "last";

  return (
    <div data-testid="profile-bridge-home-select" className="w-full min-w-0">
      <SegmentedControl
        className="captain-focus-cards w-full"
        aria-label={title}
        options={BRIDGE_HOME_CHOICES.map((id) => ({
          value: id,
          label: optionLabels[id],
          description: optionDescriptions[id],
          icon: ICONS[id],
        }))}
        value={value}
        onChange={(next) => {
          if (next === value) return;
          setPicked(next);
          writeBridgeHomeCookie(BRIDGE_HOME_PIN_COOKIE, next);
          toast.success(savedToast);
        }}
      />
    </div>
  );
}
