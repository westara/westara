"use client";

import {
  UMAMI_COLLECT_HOST_URL,
  UMAMI_OPT_OUT_KEY,
  UMAMI_STATS_SCRIPT_URL,
} from "@captain/marketing-shared";
import Script from "next/script";
import { useSyncExternalStore } from "react";

import { umamiMeasurementAllowed } from "@/lib/captain/analytics/umami-measurement-shared";

type UmamiTrackerProps = {
  /** `NEXT_PUBLIC_UMAMI_WEBSITE_ID`. The go-live switch leaves this empty when off. */
  websiteId: string;
  dataDomains: string;
};

type PrivacyNavigator = Navigator & {
  globalPrivacyControl?: boolean;
  msDoNotTrack?: string | number | null;
};

function subscribeUmamiMeasurement(): () => void {
  return () => {};
}

function readOptOutMarker(): string | null {
  try {
    return localStorage.getItem(UMAMI_OPT_OUT_KEY);
  } catch {
    return null;
  }
}

function readUmamiMeasurementAllowed(): boolean {
  const nav = navigator as PrivacyNavigator;
  const legacyDoNotTrack = (window as Window & { doNotTrack?: string | null })
    .doNotTrack;
  return umamiMeasurementAllowed({
    globalPrivacyControl: nav.globalPrivacyControl === true,
    doNotTrack: legacyDoNotTrack || nav.doNotTrack || nav.msDoNotTrack,
    optOutMarker: readOptOutMarker(),
  });
}

/**
 * Official self-hosted tracker. `afterInteractive` injects it after hydration,
 * so the root layout stays a Server Component and first paint is not blocked.
 * Core Web Vitals ride on `data-performance`.
 */
export function UmamiTracker({ websiteId, dataDomains }: UmamiTrackerProps) {
  const allowed = useSyncExternalStore(
    subscribeUmamiMeasurement,
    readUmamiMeasurementAllowed,
    () => false,
  );
  if (!allowed || websiteId.trim() === "") return null;

  return (
    <Script
      id="westara-umami"
      src={UMAMI_STATS_SCRIPT_URL}
      strategy="afterInteractive"
      defer
      data-website-id={websiteId}
      data-host-url={UMAMI_COLLECT_HOST_URL}
      data-domains={dataDomains}
      data-exclude-search="true"
      data-exclude-hash="true"
      data-do-not-track="true"
      data-performance="true"
    />
  );
}
