"use client";

import { useLayoutEffect } from "react";

import { CaptainInlineScript } from "@/components/captain/inline-script";
import {
  AUTH_EARLY_INPUT_SCRIPT,
  releaseAuthEarlyInput,
} from "@/lib/auth/auth-early-input-shared";

/**
 * Keeps what a person types or sends before the page is ready. Render it above
 * the form, so the script runs before the first field exists.
 */
export function AuthEarlyInput() {
  useLayoutEffect(() => {
    // After React's own commit, and still before the browser paints.
    queueMicrotask(releaseAuthEarlyInput);
  }, []);
  return (
    <CaptainInlineScript id="auth-early-input" html={AUTH_EARLY_INPUT_SCRIPT} />
  );
}
