"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { BRIDGE_SETUP_HREF } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { resolveDefaultCaptainTimezone } from "@/lib/captain/profile/timezone-shared";
import {
  buildParkedPreferenceCompletion,
  isParkedOnboardingHandoff,
  PARKED_CAPTAIN_ENTRY,
  resolveParkedCaptainEntry,
} from "@/lib/onboarding/preference-wizard-shared";

const inflight = new Set<string>();

type ParkedPreferenceFinishProps = {
  userId: string;
  displayName: string | null;
  email: string | null;
  captainFocus: string | null;
};

/**
 * Quiet first-run while the preference wizard is parked.
 * Stamps currency, browser timezone, household name, and completion.
 * Layout already sent the captain to Einrichten.
 */
export function ParkedPreferenceFinish({
  userId,
  displayName,
  email,
  captainFocus,
}: ParkedPreferenceFinishProps) {
  const router = useRouter();
  const locale = useLocale();
  const started = useRef(false);

  useEffect(() => {
    if (started.current || inflight.has(userId)) return;
    started.current = true;
    inflight.add(userId);

    const body = buildParkedPreferenceCompletion({
      displayName,
      email,
      locale,
      timezone: resolveDefaultCaptainTimezone(),
      captainFocus,
    });

    void captainFetchResult("/api/onboarding/complete", {
      method: "POST",
      body: JSON.stringify(body),
    }).then((result) => {
      if (!result.ok) {
        inflight.delete(userId);
        started.current = false;
        return;
      }
      const landed = `${window.location.pathname}${window.location.search}`;
      if (isParkedOnboardingHandoff(landed)) {
        // One navigation drops from=onboarding and reloads completion.
        // refresh() plus a second replace mounted Einrichten twice.
        router.replace(BRIDGE_SETUP_HREF, { scroll: false });
        return;
      }
      router.refresh();
    });

    const here = `${window.location.pathname}${window.location.search}`;
    if (resolveParkedCaptainEntry(here)) {
      router.replace(PARKED_CAPTAIN_ENTRY);
    }
  }, [captainFocus, displayName, email, locale, router, userId]);

  return null;
}
