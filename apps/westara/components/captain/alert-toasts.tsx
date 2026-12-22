"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { captainToast } from "@/lib/captain/toast/captain-toast";
import {
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_VISIBLE,
} from "@/lib/captain/toast/captain-toast-shared";

const STORAGE_KEY = "captain-dismissed-alert-triggers";

/**
 * Module-level gate survives React Strict Mode remounts (useRef would reset).
 * Prevents double fetch / double toasts in dev.
 */
let alertTriggersFetchStarted = false;

function readDismissed(): Set<string> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function writeDismissed(ids: Set<string>) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
}

type AlertTrigger = {
  id: string;
  triggerKey: string;
  symbol: string | null;
  alertLabel: string;
  threshold: number;
  triggeredAt: string | null;
};

/**
 * Surface recent cron-fired alerts as calm Sonner toasts.
 * Caps fan-out to the visible stack so unshown keys stay undismissed.
 */
export function AlertToasts() {
  const t = useTranslations("common.alerts");

  useEffect(() => {
    if (alertTriggersFetchStarted) return;
    alertTriggersFetchStarted = true;

    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetch("/api/alerts/triggers?hours=2", {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { triggers?: AlertTrigger[] };
        if (controller.signal.aborted) return;

        const dismissed = readDismissed();
        const fresh = (data.triggers ?? []).filter(
          (trigger) => !dismissed.has(trigger.triggerKey),
        );
        if (!fresh.length) return;

        const toShow = fresh.slice(0, CAPTAIN_TOAST_VISIBLE);
        for (const trigger of toShow) {
          if (controller.signal.aborted) return;
          const symbolPart = trigger.symbol ? `${trigger.symbol} · ` : "";
          captainToast.warning(t("triggeredTitle"), {
            description: t("triggeredDescription", {
              symbolPart,
              label: trigger.alertLabel,
              threshold: trigger.threshold,
            }),
            duration: CAPTAIN_TOAST_DURATION_MS.alert,
          });
          dismissed.add(trigger.triggerKey);
        }
        writeDismissed(dismissed);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        /* non-fatal */
      }
    })();

    return () => {
      controller.abort();
      // Keep alertTriggersFetchStarted true so Strict Mode remount does not
      // re-fire the request after an aborted first pass already started.
    };
  }, [t]);

  return null;
}
