"use client";

import { HelpFaqPanel } from "@/components/captain/help-faq-panel";

/**
 * In-app Help & Learn body — collections, guides, and short explainers.
 * No marketing chrome, conversion CTAs, or top banners.
 * Parent page owns Suspense for useSearchParams hydration.
 */
export function CaptainHelpView() {
  // Full width of CaptainPageShell (captain-page-constrained) — do not nest
  // max-w-5xl + mx-auto or the left topic rail drifts inward of the H1.
  return (
    <div className="w-full min-w-0 max-w-full">
      <HelpFaqPanel />
    </div>
  );
}
