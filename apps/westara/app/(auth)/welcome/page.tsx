import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { sourceQueryFromSearchRecord } from "@/lib/captain/core/pwa-display-shared";
import {
  getMarketingCutoverRedirectUrl,
  redirectToMarketingSite,
} from "@/lib/deployment/marketing-site";
import { redirectStandalonePwaSignedOutToLogin } from "@/lib/deployment/pwa-standalone";

export const metadata: Metadata = {
  title: "Westara",
  robots: { index: false, follow: false },
};

type WelcomePageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Legacy product landing path. Marketing home (`/`) owns the story.
 * Cutover → www `/`; installed PWA / no-cutover → login; signed-in → Bridge.
 */
export default async function WelcomePage({ searchParams }: WelcomePageProps) {
  const session = await getSession();
  if (session) {
    redirect("/bridge");
  }

  const params = (await searchParams) ?? {};
  const sourceQuery = sourceQueryFromSearchRecord(params);
  await redirectStandalonePwaSignedOutToLogin("/welcome", { sourceQuery });

  const cutover = await getMarketingCutoverRedirectUrl("/welcome", {
    search: sourceQuery
      ? `?source=${encodeURIComponent(sourceQuery)}`
      : undefined,
  });
  if (cutover) {
    redirectToMarketingSite(cutover);
  }

  redirect("/login");
}
