"use client";

import type { ComponentProps } from "react";
import { FeedbackSheet as CloudFeedbackSheet } from "@/components/captain/feedback/feedback-sheet";
import { SelfHostFeedbackSheet } from "@/components/captain/feedback/self-host-feedback-sheet";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

/**
 * Self-hosted installs send feedback through the user's own mail app: no
 * endpoint, no network call. The hosted app keeps the form in
 * `feedback-sheet.tsx`. An unknown deployment (unit tests without a provider)
 * keeps the hosted sheet.
 */
export function FeedbackSheet(
  props: ComponentProps<typeof CloudFeedbackSheet>,
) {
  const runtime = useOptionalDeploymentRuntime();
  if (runtime?.mode === "sovereign") {
    return <SelfHostFeedbackSheet {...props} />;
  }
  return <CloudFeedbackSheet {...props} />;
}
