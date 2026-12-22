"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { useEffect, useState } from "react";

import {
  PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
  readProductCookieConsent,
} from "@/lib/captain/cookie-consent";

/** Optional analytics only after “Accept all” (TDDDG). */
export function ConsentAnalytics() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => setEnabled(readProductCookieConsent() === "all");
    sync();
    window.addEventListener(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, sync);
    return () =>
      window.removeEventListener(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, sync);
  }, []);

  if (!enabled) return null;

  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}
