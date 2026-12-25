import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { HouseholdInviteScreen } from "@/components/auth/household-invite-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSovereign } from "@/lib/deployment/mode";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.invite");
  return { title: t("title"), description: t("description") };
}

function InviteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Skeleton className="h-[480px] w-full max-w-[420px] rounded-2xl" />
    </div>
  );
}

export default async function InvitePage() {
  // Self-hosted: no invite links (they lead to a sign-up). The server admin
  // adds members with scripts/add-household-member.mjs.
  if (isSovereign()) {
    notFound();
  }
  const chrome = await getAuthChromeHrefs();
  return (
    <Suspense fallback={<InviteFallback />}>
      <HouseholdInviteScreen
        siteHomeHref={chrome.siteHomeHref}
        privacyHref={chrome.privacyHref}
      />
    </Suspense>
  );
}
