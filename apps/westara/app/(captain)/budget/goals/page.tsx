import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { SavingsGoalsClient } from "@/components/captain/budget/savings-goals-client";
import { getSession } from "@/lib/auth/session";
import { getSavingsGoalsPage } from "@/lib/captain/budget/savings-goals";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.savingsGoals");
  return { title: t("title"), description: t("description") };
}

type PageProps = {
  searchParams: Promise<{ person?: string }>;
};

export default async function SavingsGoalsPage({ searchParams }: PageProps) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return null;

  const params = await searchParams;
  const personFilter = parseHouseholdPersonFilter(params.person);
  const data = await getSavingsGoalsPage(userId, personFilter);

  return (
    <SavingsGoalsClient
      goals={data.goals}
      pots={data.pots}
      currency={data.currency}
      canWrite={data.canWrite}
      limit={data.limit}
      count={data.count}
      limitReason={data.limitReason}
    />
  );
}
