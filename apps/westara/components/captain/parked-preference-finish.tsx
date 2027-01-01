"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { resolveDefaultCaptainTimezone } from "@/lib/captain/profile/timezone-shared";
import { notifyParkedPreferenceSettled } from "@/lib/onboarding/parked-preference-settled-client";
import {
  buildParkedPreferenceCompletion,
  isParkedOnboardingHandoff,
  PARKED_CAPTAIN_ENTRY,
  resolveParkedCaptainEntry,
  stripOnboardingFromQuery,
} from "@/lib/onboarding/preference-wizard-shared";

const inflight = new Set<string>();

type ParkedPreferenceFinishProps = {
  userId: string;
  displayName: string | null;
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
        // Release Day-0 setup UI from its settling skeleton even if persistence
        // failed, using the browser-detected currency so non-EUR never flashes EUR.
        notifyParkedPreferenceSettled(body.profile.baseCurrency);
        return;
      }
      notifyParkedPreferenceSettled(body.profile.baseCurrency);
      const landed = `${window.location.pathname}${window.location.search}`;
      if (isParkedOnboardingHandoff(landed)) {
        // Drop from=onboarding in place (keeping ?setup=1 and other params)
        // without navigating back through /bridge.
        const nextUrl = stripOnboardingFromQuery(
          window.location.pathname,
          window.location.search,
          window.location.hash,
        );
        window.history.replaceState(window.history.state, "", nextUrl);
      }
      router.refresh();
    });

    const here = `${window.location.pathname}${window.location.search}`;
    if (resolveParkedCaptainEntry(here)) {
      router.replace(PARKED_CAPTAIN_ENTRY);
    }
  }, [captainFocus, displayName, locale, router, userId]);

  return null;
}
