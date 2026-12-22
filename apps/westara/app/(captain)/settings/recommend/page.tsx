import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import {
  RecommendPanel,
  RecommendPanelSkeleton,
} from "@/components/captain/referral/recommend-panel";
import { getSession } from "@/lib/auth/session";
import { isReferralRewardsEnabled } from "@/lib/captain/referral/referral-rewards-flag";
import { isSaaS } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.recommend");
  return { title: t("title"), description: t("description") };
}

export default async function RecommendSettingsPage() {
  if (!isSaaS()) redirect("/settings/profile");

  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const [household, t, rewardsEnabled] = await Promise.all([
    getPrimaryHouseholdForUser(userId),
    getTranslations("pages.recommend"),
    isReferralRewardsEnabled(),
  ]);
  if (!household) redirect("/bridge");

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={rewardsEnabled ? t("dealLine") : t("whyBody")}
      compact
      showDescription
      descriptionClassName="text-pretty text-sm leading-relaxed md:text-sm md:leading-relaxed"
      className="profile-page-shell recommend-page"
    >
      <Suspense fallback={<RecommendPanelSkeleton />}>
        <RecommendPanel rewardsEnabled={rewardsEnabled} />
      </Suspense>
    </CaptainPageShell>
  );
}
