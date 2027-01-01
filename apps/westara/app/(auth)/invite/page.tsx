import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { HouseholdInviteScreen } from "@/components/auth/household-invite-screen";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSovereign } from "@/lib/deployment/mode";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.invite");
  return { title: t("title"), description: t("description") };
}

export default async function InvitePage() {
  // Self-hosted: no invite links (they lead to a sign-up). The server admin
  // adds members with scripts/add-household-member.mjs.
  if (isSovereign()) {
    notFound();
  }
  const chrome = await getAuthChromeHrefs();
  // No Suspense around the screen: nothing in it waits, and React would send
  // the placeholder first, which is an empty page in the app's black.
  return (
    <HouseholdInviteScreen
      siteHomeHref={chrome.siteHomeHref}
      privacyHref={chrome.privacyHref}
    />
  );
}
