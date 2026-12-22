import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { ImportWizard } from "@/components/captain/import/import-wizard";
import { getSession } from "@/lib/auth/session";
import { getAccountsSettings } from "@/lib/captain/accounts";
import { redirectOnMissingProfile } from "@/lib/captain/bridge/bridge-page-guards";
import { getLatestCompletedImport } from "@/lib/captain/import/import-history";
import { toImportAccountOption } from "@/lib/captain/import/import-transaction-accounts-shared";

import {
  parseImportWizardMode,
  parseImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";
import { isOnboardingHandoffQuery } from "@/lib/onboarding/onboarding-handoff-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.import");
  return { title: t("title"), description: t("description") };
}

type ImportPageProps = {
  searchParams: Promise<{ scope?: string; mode?: string; from?: string }>;
};

export default async function ImportPage({ searchParams }: ImportPageProps) {
  const {
    scope: scopeParam,
    mode: modeParam,
    from: fromParam,
  } = await searchParams;
  const initialScope = parseImportWizardScope(scopeParam);
  const initialMode = parseImportWizardMode(modeParam);
  const fromOnboarding = isOnboardingHandoffQuery(fromParam);
  const session = await getSession();
  const userId = session?.user?.id;
  const [existingAccounts, seededLastImport, t] = await Promise.all([
    userId != null
      ? getAccountsSettings(userId)
          .then((rows) => rows.map((account) => toImportAccountOption(account)))
          .catch(redirectOnMissingProfile)
      : Promise.resolve([]),
    userId != null ? getLatestCompletedImport(userId) : Promise.resolve(null),
    getTranslations("pages.import"),
  ]);

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      compact
      showDescription
    >
      <ImportWizard
        existingAccounts={existingAccounts}
        initialScope={initialScope}
        initialMode={initialMode}
        fromOnboarding={fromOnboarding}
        initialLastImport={seededLastImport}
      />
    </CaptainPageShell>
  );
}
