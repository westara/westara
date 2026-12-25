import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { PlansScreen } from "@/components/auth/plans-screen";
import { getSession } from "@/lib/auth/session";
import { sourceQueryFromSearchRecord } from "@/lib/captain/core/pwa-display-shared";
import {
  getMarketingCutoverRedirectUrl,
  redirectToMarketingSite,
} from "@/lib/deployment/marketing-site";
import { isSaaS } from "@/lib/deployment/mode";
import { redirectStandalonePwaSignedOutToLogin } from "@/lib/deployment/pwa-standalone";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.plans");
  return { title: t("title"), description: t("description") };
}

type PlansPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PlansPage({ searchParams }: PlansPageProps) {
  const session = await getSession();
  if (session) {
    redirect("/bridge");
  }

  const params = (await searchParams) ?? {};
  const sourceQuery = sourceQueryFromSearchRecord(params);
  await redirectStandalonePwaSignedOutToLogin("/plans", { sourceQuery });

  // Public pricing story → marketing-web when cutover origin is configured.
  // Signed-in upgrade UI lives under /settings/billing — not this page.
  const cutover = await getMarketingCutoverRedirectUrl("/plans", {
    search: sourceQuery
      ? `?source=${encodeURIComponent(sourceQuery)}`
      : undefined,
  });
  if (cutover) {
    redirectToMarketingSite(cutover);
  }

  const [registrationEnabled, { operator: legalOperator }] = await Promise.all([
    isSaaS() ? resolveRegistrationEnabled() : Promise.resolve(false),
    getResolvedLegalOperator(),
  ]);
  const showSignUp = isSaaS() && registrationEnabled;

  return <PlansScreen showSignUp={showSignUp} legalOperator={legalOperator} />;
}
