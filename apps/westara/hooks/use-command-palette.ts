"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { scanFleetMomentum } from "@/lib/captain/fleet/fleet-actions";
import { useFleetRefresh } from "@/lib/captain/fleet/use-fleet-refresh";
import { toast } from "@/lib/captain/toast/captain-toast";
import { useRadarPreviewAccess } from "@/providers/captain-radar-access";

/** Window event — open global search from any chrome surface. */
export const CAPTAIN_OPEN_SEARCH_EVENT = "captain:open-search";

/** Open the global Search palette (top bar, sidebar, mobile drawer). */
export function requestCaptainSearch(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_SEARCH_EVENT));
}

/** Global ⌘K / Ctrl+K and G+* navigation shortcuts. */
export function useCommandPalette(options?: {
  onOpenAi?: () => void;
  hasFleetData?: boolean;
}) {
  const router = useRouter();
  const fleetCopy = useFleetCopy();
  const tPalette = useTranslations("commandPalette");
  const showRadar = useRadarPreviewAccess();
  const [open, setOpen] = useState(false);
  const onOpenAi = options?.onOpenAi;
  const hasFleetData = options?.hasFleetData ?? true;
  const { refreshFleet } = useFleetRefresh({ hasFleetData });

  useEffect(() => {
    const onOpenSearch = () => setOpen(true);
    window.addEventListener(CAPTAIN_OPEN_SEARCH_EVENT, onOpenSearch);
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_SEARCH_EVENT, onOpenSearch);
    };
  }, []);

  useEffect(() => {
    let gChord = false;
    let gTimer: ReturnType<typeof setTimeout> | null = null;

    function clearGTimer() {
      if (gTimer != null) {
        clearTimeout(gTimer);
        gTimer = null;
      }
    }

    function isTypingTarget(target: EventTarget | null) {
      return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      );
    }

    async function runShortcutAction(action: () => Promise<string>) {
      try {
        const message = await action();
        toast.success(message);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : tPalette("actionFailed"),
        );
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }

      if (isTypingTarget(e.target)) return;

      if (e.key.toLowerCase() === "g" && !gChord) {
        gChord = true;
        clearGTimer();
        gTimer = setTimeout(() => {
          gChord = false;
          gTimer = null;
        }, 800);
        return;
      }

      if (gChord) {
        gChord = false;
        clearGTimer();
        const key = e.key.toLowerCase();
        if (key === "b") router.push("/bridge");
        else if (key === "f") router.push("/fleet");
        else if (key === "r" && showRadar) router.push("/radar");
        else if (key === "l") router.push("/log");
        else if (key === "a") onOpenAi?.();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "r") {
        e.preventDefault();
        void refreshFleet();
      } else if (key === "s") {
        // Radar scan shortcut — ops staff only (same as sidebar).
        if (!showRadar) return;
        e.preventDefault();
        if (!hasFleetData) {
          toast.error(fleetCopy.scanNoFleetTitle, {
            description: fleetCopy.scanNoFleetDescription,
          });
          return;
        }
        void runShortcutAction(() => scanFleetMomentum(router));
      } else if (key === "?") {
        e.preventDefault();
        router.push("/help");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearGTimer();
    };
  }, [
    fleetCopy,
    hasFleetData,
    refreshFleet,
    router,
    onOpenAi,
    showRadar,
    tPalette,
  ]);

  return { open, setOpen };
}
