"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import type {
  ImportWizardMode,
  ImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";
import { sampleOverviewHref } from "@/lib/onboarding/sample-overview-shared";
import { cn } from "@/lib/utils";

/** Quiet text link to the read-only sample overview (not a second primary). */
export function SampleOverviewLink({
  fromOnboarding = false,
  mode = "portfolio",
  scope = "auto",
  className,
}: {
  fromOnboarding?: boolean;
  mode?: ImportWizardMode;
  scope?: ImportWizardScope;
  className?: string;
}) {
  const t = useTranslations("calmOnboarding.data");
  return (
    <Link
      href={sampleOverviewHref(fromOnboarding, mode, scope)}
      className={cn(CAPTAIN_QUIET_LINK, "max-w-full", className)}
      data-testid="sample-overview-link"
    >
      {t("sample")}
    </Link>
  );
}
