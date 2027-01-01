"use client";

import Link from "next/link";

import { CaptainMark } from "@/components/captain/captain-mark";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-standalone-display";
import { cn } from "@/lib/utils";

/** Product name — brand token, not locale copy (matches auth conversion chrome). */
const BRAND_NAME = "Westara";

/**
 * Brand lockup — mark + wordmark.
 * Trial parity with login and sign-up:
 * size 44 + `.auth-conversion-chrome-brand` / mark / name.
 * Same-tab home: `/bridge` in the installed PWA (never www), `/welcome` in a
 * browser tab. Feedback + sign-out stay in shell actions.
 */
export function OnboardingShellBrand() {
  const homeHref = useCaptainStandaloneDisplay() ? "/bridge" : "/welcome";
  return (
    <Link
      href={homeHref}
      className={cn(
        "auth-conversion-chrome-brand captain-focus-ring captain-touch",
        "transition-opacity hover:opacity-90",
      )}
      aria-label={`${BRAND_NAME} — home`}
    >
      <CaptainMark
        size={44}
        framed={false}
        className="auth-conversion-chrome-mark shrink-0"
        title={BRAND_NAME}
        priority
      />
      <span
        className="auth-conversion-chrome-name captain-wordmark"
        translate="no"
      >
        {BRAND_NAME}
      </span>
    </Link>
  );
}
