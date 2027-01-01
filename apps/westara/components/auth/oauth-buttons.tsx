"use client";

import { useState } from "react";

import { StageButton } from "@/components/auth/auth-stage-controls";
import { AppleMark, GoogleMark } from "@/components/auth/oauth-marks";
import {
  fetchReferralOauthTicket,
  signInWithOauth,
} from "@/lib/auth/auth-oauth-signin-client";
import type { SignupAttributionPayload } from "@/lib/captain/auth/signup-attribution-shared";

type OauthButtonsProps = {
  googleEnabled: boolean;
  appleEnabled?: boolean;
  callbackUrl: string;
  attribution?: SignupAttributionPayload | null;
  /** Invitation code. A failed ticket must not block sign-up. */
  referralCode?: string | null;
  labels: {
    continueGoogle: string;
    continueApple: string;
    divider: string;
  };
  onError?: (errorCode: string) => void;
};

/** One-tap sign-in buttons: outline, below the email form and its divider. */
export function OauthButtons({
  googleEnabled,
  appleEnabled = false,
  callbackUrl,
  attribution,
  referralCode,
  labels,
  onError,
}: OauthButtonsProps) {
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  if (!googleEnabled && !appleEnabled) return null;

  async function start(provider: "google" | "apple") {
    setBusy(provider);
    try {
      const referralTicket = referralCode
        ? await fetchReferralOauthTicket(referralCode)
        : null;
      const result = await signInWithOauth({
        provider,
        callbackUrl,
        attribution,
        referralTicket,
      });
      if (!result.ok) {
        onError?.(result.errorCode);
        setBusy(null);
      }
    } catch {
      onError?.("OAUTH_DISABLED");
      setBusy(null);
    }
  }

  /* Buttons only: the screen owns the divider and the group they sit in. */
  return (
    <>
      {googleEnabled ? (
        <StageButton
          tone="plain"
          busy={busy === "google"}
          disabled={busy !== null}
          data-short-label="Google"
          onClick={() => void start("google")}
        >
          {busy === "google" ? null : <GoogleMark />}
          <span className="auth-btn__label">{labels.continueGoogle}</span>
        </StageButton>
      ) : null}
      {appleEnabled ? (
        <StageButton
          tone="plain"
          busy={busy === "apple"}
          disabled={busy !== null}
          data-short-label="Apple"
          onClick={() => void start("apple")}
        >
          {busy === "apple" ? null : <AppleMark />}
          <span className="auth-btn__label">{labels.continueApple}</span>
        </StageButton>
      ) : null}
    </>
  );
}
