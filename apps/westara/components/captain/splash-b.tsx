"use client";

import { useEffect } from "react";

import { CaptainInlineScript } from "@/components/captain/inline-script";
import {
  SPLASH_CSS,
  SPLASH_DATA_MILESTONE_SCRIPT,
  SPLASH_MARKUP,
  SPLASH_SHELL_MILESTONE_SCRIPT,
  SPLASH_TIMELINE_SCRIPT,
} from "@/lib/captain/splash/splash-b-shared";

/**
 * Splash B overlay. Rendered as the FIRST child of <body> in the root layout,
 * so it is in the first streamed HTML chunk and paints before the captain
 * layout's auth/data awaits finish. Visible only when the <head> gate set
 * html[data-wst-splash="on"] (captain routes, every cold start). When the
 * timeline ends it sets data-wst-splash="done" and CSS hides the node; no
 * React state is involved, so hydration can't remove or re-add it.
 */
export function SplashB() {
  return (
    <>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static inline CSS */}
      <style dangerouslySetInnerHTML={{ __html: SPLASH_CSS }} />
      <div
        id="wst-splash"
        role="progressbar"
        aria-label="Westara"
        aria-valuemin={0}
        aria-valuemax={100}
        suppressHydrationWarning
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static brand markup
        dangerouslySetInnerHTML={{ __html: SPLASH_MARKUP }}
      />
      <CaptainInlineScript
        id="wst-splash-timeline"
        html={SPLASH_TIMELINE_SCRIPT}
      />
    </>
  );
}

/**
 * Captain layout milestones: inline `wst:shell` fires when the layout HTML
 * streams (session resolved); `wst:ready` fires once the layout hydrated.
 */
export function SplashShellMilestone() {
  useEffect(() => {
    window.dispatchEvent(new Event("wst:ready"));
  }, []);
  return (
    <CaptainInlineScript
      id="wst-splash-shell"
      html={SPLASH_SHELL_MILESTONE_SCRIPT}
    />
  );
}

/**
 * Data milestone: render inside the REAL Übersicht content (not loading.tsx),
 * so the splash only ends once the page HTML is in the DOM.
 */
export function SplashDataMilestone() {
  return (
    <CaptainInlineScript
      id="wst-splash-data"
      html={SPLASH_DATA_MILESTONE_SCRIPT}
    />
  );
}

/** Error boundaries: end the splash at once so the error UI is reachable. */
export function useSplashAbort() {
  useEffect(() => {
    window.dispatchEvent(new Event("wst:splash-abort"));
  }, []);
}

/** Render-able form of useSplashAbort for server components (not-found). */
export function SplashAbort() {
  useSplashAbort();
  return null;
}
