"use client";

import { signOut } from "next-auth/react";

import { isCaptainInstalledPwaDisplay } from "@/hooks/use-captain-app-viewport";
import { clearForgotPasswordBannerFlags } from "@/lib/auth/forgot-password-banner-shared";
import { clearAllAskPanelSessionStorage } from "@/lib/captain/ai/ai-ask-panel-session-shared";
import { resolveSignOutCallbackUrl } from "@/lib/captain/core/pwa-display-shared";
import { clearCaptainDisplayNameChrome } from "@/lib/captain/profile/display-name-chrome-shared";

const OUTBOX_CLEAR_TIMEOUT_MS = 2000;

async function clearBudgetOutboxBeforeSignOut(): Promise<void> {
  try {
    const { clearBudgetOutboxLocalState } = await import(
      "@/lib/captain/budget/budget-outbox-client"
    );
    await Promise.race([
      clearBudgetOutboxLocalState(),
      new Promise<void>((resolve) =>
        setTimeout(resolve, OUTBOX_CLEAR_TIMEOUT_MS),
      ),
    ]);
  } catch (error) {
    console.warn("[sign-out] budget outbox clear failed", { error });
  }
}

/**
 * Product sign-out — `/login` by default (PWA adds `?source=pwa`, never www).
 * Pass `callbackUrl` for invite switch-account (`/login?email=&callbackUrl=`).
 */
export async function signOutCaptain(options?: { callbackUrl?: string }) {
  clearForgotPasswordBannerFlags();
  clearCaptainDisplayNameChrome();
  clearAllAskPanelSessionStorage();
  await clearBudgetOutboxBeforeSignOut();
  return signOut({
    callbackUrl: resolveSignOutCallbackUrl(
      options?.callbackUrl,
      isCaptainInstalledPwaDisplay(),
    ),
  });
}
