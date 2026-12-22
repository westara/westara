import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SettingsContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { BillingSettings } from "@/components/captain/settings/billing-settings";
import { getSession } from "@/lib/auth/session";
import { isSovereign } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsBilling");
  return { title: t("title"), description: t("description") };
}

export default async function BillingSettingsPage() {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  if (isSovereign()) {
    redirect("/settings/support");
  }

  const [household, t] = await Promise.all([
    getPrimaryHouseholdForUser(userId),
    getTranslations("pages.settingsBilling"),
  ]);
  if (!household) redirect("/bridge");

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      compact
      showDescription
      className="profile-page-shell"
    >
      <Suspense fallback={<SettingsContentSkeleton variant="billing" />}>
        <BillingSettings />
      </Suspense>
    </CaptainPageShell>
  );
}
