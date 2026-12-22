"use client";

import { LogOut, MessageCircle } from "lucide-react";

import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { useOnboardingCopy } from "@/hooks/use-onboarding-copy";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { earlyAccessFeedbackHref } from "@/lib/captain/core/early-access-shared";
import { cn } from "@/lib/utils";

const ICON_BTN =
  "marketing-header-icon-btn captain-touch captain-focus-ring shrink-0";

type OnboardingShellActionsProps = {
  className?: string;
  /**
   * `all` — feedback + sign out (legacy cluster)
   * `feedbackOnly` / `signOutOnly` — split so logout can sit far right
   */
  variant?: "all" | "feedbackOnly" | "signOutOnly";
};

/**
 * Onboarding chrome actions — Feedback + Sign out as quiet icon buttons.
 * Help is not linked (captain /help gates incomplete captains).
 */
export function OnboardingShellActions({
  className,
  variant = "all",
}: OnboardingShellActionsProps) {
  const copy = useOnboardingCopy();
  const feedback = useOptionalFeedbackSheet();
  const showFeedback = variant === "all" || variant === "feedbackOnly";
  const showSignOut = variant === "all" || variant === "signOutOnly";

  return (
    <div
      className={cn("flex shrink-0 items-center gap-0.5", className)}
      data-testid={
        variant === "signOutOnly"
          ? "onboarding-shell-sign-out"
          : variant === "feedbackOnly"
            ? "onboarding-shell-feedback"
            : "onboarding-shell-actions"
      }
    >
      {showFeedback ? (
        <button
          type="button"
          className={ICON_BTN}
          aria-label={copy.shell.helpDeck}
          title={copy.shell.helpDeck}
          onClick={() => {
            if (feedback) {
              feedback.openFeedback();
              return;
            }
            window.location.href = earlyAccessFeedbackHref();
          }}
        >
          <MessageCircle className="size-4" aria-hidden strokeWidth={1.75} />
        </button>
      ) : null}
      {showSignOut ? (
        <button
          type="button"
          className={ICON_BTN}
          aria-label={copy.shell.signOut}
          title={copy.shell.signOut}
          onClick={() => {
            void signOutCaptain();
          }}
        >
          <LogOut className="size-4" aria-hidden strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}
