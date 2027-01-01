"use client";

import { useRouter } from "next/navigation";

import "./calm-onboarding.css";

import { CalmSampleOverview } from "@/components/onboarding/calm-sample-overview";
import type {
  ImportWizardMode,
  ImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";
import { sampleOverviewExitHref } from "@/lib/onboarding/sample-overview-shared";

/** The sample after onboarding: read-only, nothing is written. */
export function SampleOverviewPageView({
  fromOnboarding,
  mode = "portfolio",
  scope = "auto",
}: {
  fromOnboarding: boolean;
  mode?: ImportWizardMode;
  scope?: ImportWizardScope;
}) {
  const router = useRouter();
  return (
    <CalmSampleOverview
      embedded
      busy={false}
      error={null}
      onExit={() =>
        router.push(sampleOverviewExitHref(fromOnboarding, mode, scope))
      }
    />
  );
}
