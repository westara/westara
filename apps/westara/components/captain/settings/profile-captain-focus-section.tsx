"use client";

import { CandlestickChart, HandCoins, LayoutDashboard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  CAPTAIN_FOCUS_VALUES,
  type CaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type ProfileCaptainFocusSelectProps = {
  initialFocus: CaptainFocus;
  optionLabels: Record<CaptainFocus, string>;
  /** Secondary line under each chip title (choice-card density). */
  optionDescriptions: Record<CaptainFocus, string>;
  savedToast: string;
  errorToast: string;
  ariaLabel: string;
  onSaved?: (focus: CaptainFocus) => void;
  className?: string;
};

/**
 * Profile App focus — described choice cards (icon + title + subline).
 * Same card language as former Einrichten strip; auto-saves on change.
 */
export function ProfileCaptainFocusSelect({
  initialFocus,
  optionLabels,
  optionDescriptions,
  savedToast,
  errorToast,
  ariaLabel,
  onSaved,
  className,
}: ProfileCaptainFocusSelectProps) {
  const router = useRouter();
  const { setFocus } = useCaptainFocus();
  const { toastCaptainError } = useCaptainErrorToast();
  // Optimistic local value; re-sync when server prop changes (render-time adjust).
  const [value, setValue] = useState<CaptainFocus>(initialFocus);
  const [prevInitialFocus, setPrevInitialFocus] = useState(initialFocus);
  if (initialFocus !== prevInitialFocus) {
    setPrevInitialFocus(initialFocus);
    setValue(initialFocus);
  }
  const [saving, setSaving] = useState(false);

  const options = useMemo(
    () =>
      CAPTAIN_FOCUS_VALUES.map((id) => ({
        value: id,
        label: optionLabels[id],
        description: optionDescriptions[id],
        /*
         * Match primary habit mascots:
         * All → Overview LayoutDashboard; Wealth → Holdings candlesticks;
         * Household → Actuals HandCoins (spending-centric day-one path).
         */
        icon:
          id === "unified"
            ? LayoutDashboard
            : id === "portfolio"
              ? CandlestickChart
              : HandCoins,
      })),
    [optionDescriptions, optionLabels],
  );

  async function onChange(next: CaptainFocus) {
    if (next === value || saving) return;
    const previous = value;
    setValue(next);
    setFocus(next);

    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson("/api/settings/profile", {
          method: "PATCH",
          body: JSON.stringify({ captainFocus: next }),
        });
        onSaved?.(next);
        toast.success(savedToast);
        // Übersicht reads focus on the server. Without this, a saved
        // choice updates the menu and leaves the open wealth page stale.
        router.refresh();
      } catch (err) {
        setValue(previous);
        setFocus(previous);
        toastCaptainError(errorToast, err);
      }
    });
  }

  return (
    <div data-testid="profile-app-focus-select" className="w-full min-w-0">
      <SegmentedControl
        className={cn("captain-focus-cards w-full", className)}
        aria-label={ariaLabel}
        options={options}
        value={value}
        onChange={(next) => void onChange(next)}
        disabled={saving}
      />
    </div>
  );
}

/** @deprecated Use ProfileCaptainFocusSelect — kept for any residual imports. */
export const ProfileCaptainFocusSection = ProfileCaptainFocusSelect;
