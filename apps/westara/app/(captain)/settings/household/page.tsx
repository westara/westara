import { buildSettingsBillingHref } from "@captain/billing-shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdSettings } from "@/components/captain/household-settings";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsHousehold");
  return { title: t("title"), description: t("description") };
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Legacy usage tab → Tarif route, preserving plan/source/checkout params. */
function redirectLegacyUsageTab(
  searchParams: Record<string, string | string[] | undefined>,
): never | null {
  const tab = firstParam(searchParams.tab);
  if (tab !== "usage") return null;

  const query: Record<string, string | undefined> = {};
  for (const [key, raw] of Object.entries(searchParams)) {
    if (key === "tab") continue;
    const value = firstParam(raw);
    if (value) query[key] = value;
  }
  redirect(buildSettingsBillingHref(query));
}

export default async function HouseholdSettingsPage({
  searchParams,
}: PageProps) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const sp = await searchParams;
  redirectLegacyUsageTab(sp);

  const [household, t, planLabel] = await Promise.all([
    getHouseholdForDataScope(userId),
    getTranslations("pages.settingsHousehold"),
    getCaptainPlanEyebrowLabel(userId),
  ]);
  if (!household) redirect("/bridge");

  return (
    <CaptainPageShell
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      compact
      showDescription
      className="profile-page-shell household-page-shell"
    >
      {/* Client skeleton only — no useSearchParams / no suspend. */}
      <HouseholdSettings />
    </CaptainPageShell>
  );
}
