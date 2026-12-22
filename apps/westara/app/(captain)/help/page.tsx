import { buildSearchSuffixFromParams } from "@captain/marketing-shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { HelpFaqSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { CaptainHelpView } from "@/components/captain/help/captain-help-view";
import { getSession } from "@/lib/auth/session";
import { sourceQueryFromSearchRecord } from "@/lib/captain/core/pwa-display-shared";
import {
  getMarketingCutoverRedirectUrl,
  redirectToMarketingSite,
} from "@/lib/deployment/marketing-site";
import { redirectStandalonePwaSignedOutToLogin } from "@/lib/deployment/pwa-standalone";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.help");
  return { title: t("title"), description: t("description") };
}

type HelpPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * In-app Help & Learn (Hilfe & Lernen) — captain shell only.
 * Signed-out browser: marketing cutover when armed, otherwise login with return URL.
 * Signed-out installed PWA: product login only (never www).
 * Public prospect FAQ lives on marketing-web (`www`), not here.
 */
export default async function CaptainHelpPage({ searchParams }: HelpPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;
  const params = (await searchParams) ?? {};
  const search = buildSearchSuffixFromParams(params);

  if (!userId) {
    const callback = search ? `/help${search}` : "/help";
    await redirectStandalonePwaSignedOutToLogin("/help", {
      callbackUrl: callback,
      sourceQuery: sourceQueryFromSearchRecord(params),
    });
    const cutover = await getMarketingCutoverRedirectUrl("/help", { search });
    if (cutover) {
      redirectToMarketingSite(cutover);
    }
    redirect(`/login?callbackUrl=${encodeURIComponent(callback)}`);
  }

  const [tPage, tHeader] = await Promise.all([
    getTranslations("pages.help"),
    getTranslations("help.ui.header"),
  ]);

  return (
    <CaptainPageShell
      eyebrow={tPage("eyebrow")}
      title={tHeader("title")}
      description={tPage("shellDescription")}
      compact
      showDescription
      className="profile-page-shell"
    >
      <Suspense fallback={<HelpFaqSkeleton />}>
        <CaptainHelpView />
      </Suspense>
    </CaptainPageShell>
  );
}
