import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { CashPageClient } from "@/components/captain/cash/cash-page-client";
import { CashLegacyCopy } from "@/components/captain/cash/legacy/cash-legacy-copy";
import { CashPageClient as CashPageLegacyClient } from "@/components/captain/cash/legacy/cash-page-client";
import { getSession } from "@/lib/auth/session";
import { loadCashPageData } from "@/lib/captain/budget/budget-cash-page";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  if (await isPortemonnaieEnabledForUser((await getSession())?.user?.id)) {
    const t = await getTranslations("cash");
    return { title: t("page.title") };
  }
  const t = await getTranslations("cashLegacy");
  return { title: t("card.title") };
}

type CashPageProps = {
  searchParams: Promise<{ person?: string; from?: string }>;
};

/** Bargeld: opened by tapping the Übersicht cash card. */
export default async function CashPage({ searchParams }: CashPageProps) {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login?callbackUrl=%2Fcash");
  const { person, from } = await searchParams;
  const filter = parseHouseholdPersonFilter(person);
  const memberUserId = filter.kind === "person" ? filter.userId : null;
  const comingEnabled = await isPortemonnaieEnabledForUser(session.user.id);
  const [t, initialData] = await Promise.all([
    getTranslations(comingEnabled ? "cash" : "cashLegacy"),
    comingEnabled
      ? loadCashPageData({
          actorUserId: session.user.id,
          person: person ?? null,
          memberUserId,
        })
      : null,
  ]);
  return (
    <CaptainPageShell title={comingEnabled ? t("page.title") : t("card.title")}>
      <Suspense fallback={null}>
        {comingEnabled ? (
          <CashPageClient
            // A new person is a new first screen: remount on the server's data.
            key={person ?? ""}
            person={person ?? null}
            memberUserId={memberUserId}
            actorUserId={session.user.id}
            comingEnabled
            from={from ?? null}
            initialData={initialData}
          />
        ) : (
          <CashLegacyCopy>
            <CashPageLegacyClient
              person={person ?? null}
              memberUserId={memberUserId}
              actorUserId={session.user.id}
            />
          </CashLegacyCopy>
        )}
      </Suspense>
    </CaptainPageShell>
  );
}
