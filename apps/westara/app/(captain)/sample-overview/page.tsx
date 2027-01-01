import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { SampleOverviewPageView } from "@/components/onboarding/sample-overview-page-view";
import {
  parseImportWizardMode,
  parseImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";
import { isOnboardingHandoffQuery } from "@/lib/onboarding/onboarding-handoff-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calmOnboarding.sample");
  return { title: t("title") };
}

type SampleOverviewPageProps = {
  searchParams: Promise<{ from?: string; mode?: string; scope?: string }>;
};

/**
 * Read-only sample for captains who already finished onboarding. Writes
 * nothing; the layout still sends unfinished captains to /onboarding.
 */
export default async function SampleOverviewPage({
  searchParams,
}: SampleOverviewPageProps) {
  const { from, mode, scope } = await searchParams;
  const t = await getTranslations("calmOnboarding.sample");
  return (
    <CaptainPageShell
      title={t("title")}
      description={t("sub")}
      showDescription
      wide
    >
      <SampleOverviewPageView
        fromOnboarding={isOnboardingHandoffQuery(from)}
        mode={parseImportWizardMode(mode)}
        scope={parseImportWizardScope(scope)}
      />
    </CaptainPageShell>
  );
}
