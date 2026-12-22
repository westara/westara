"use client";

import {
  type AuthConversionEventName,
  type AuthConversionEventProps,
  type AuthConversionSurface,
  authConversionSessionKey,
  buildAuthConversionTrackPayload,
} from "@/lib/analytics/auth-conversion-funnel-shared";
import { readProductCookieConsent } from "@/lib/captain/cookie-consent";

function markView(surface: AuthConversionSurface) {
  try {
    sessionStorage.setItem(
      authConversionSessionKey(surface),
      String(Date.now()),
    );
  } catch {
    /* private mode */
  }
}

function durationFromView(surface: AuthConversionSurface): number | undefined {
  try {
    const raw = sessionStorage.getItem(authConversionSessionKey(surface));
    if (!raw) return undefined;
    const t0 = Number(raw);
    if (!Number.isFinite(t0)) return undefined;
    return Math.max(0, Math.round(Date.now() - t0));
  } catch {
    return undefined;
  }
}

/**
 * Fire-and-forget conversion event.
 * - Vercel Analytics `track` only when cookie consent is "all"
 * - Dev console when `NODE_ENV === "development"`
 * Never throws; never blocks submit.
 * Payload is whitelisted (no free-form props / PII).
 */
export function trackAuthConversionEvent(
  event: AuthConversionEventName,
  props: AuthConversionEventProps = {},
): void {
  if (event.endsWith(".view") && props.surface) {
    markView(props.surface);
  }

  let measuredDuration: number | undefined;
  if (
    (event.endsWith(".submit_success") || event === "auth.verify.view") &&
    props.surface &&
    props.durationMs === undefined
  ) {
    const from: AuthConversionSurface =
      props.surface === "verify-email" ? "sign-up" : props.surface;
    measuredDuration = durationFromView(from);
  }

  const payload = buildAuthConversionTrackPayload(props, measuredDuration);

  if (process.env.NODE_ENV === "development") {
    console.info(`[auth-funnel] ${event}`, payload);
  }

  if (typeof window === "undefined") return;
  if (readProductCookieConsent() !== "all") return;

  void import("@vercel/analytics")
    .then((mod) => {
      const track = (
        mod as {
          track?: (name: string, data?: Record<string, unknown>) => void;
        }
      ).track;
      if (typeof track === "function") {
        track(event, payload);
      }
    })
    .catch(() => {
      /* analytics optional */
    });
}
