import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { BudgetContractsClient } from "@/components/captain/contracts/budget-contracts-client";
import { getSession } from "@/lib/auth/session";
import { cfoPackReferenceAsOf } from "@/lib/captain/ai/cfo-pack-shared";
import { summarizeBudgetCompanionAudit } from "@/lib/captain/budget/budget-companion-nudges-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { budgetLookbackRange } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  getContractsEnabled,
  listHouseholdContracts,
  reconcileHouseholdContractEvidence,
} from "@/lib/captain/contracts/contracts";
import { noticeByReminders } from "@/lib/captain/contracts/contracts-notice-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.budgetContracts");
  return { title: t("title"), description: t("description") };
}

type PageProps = {
  searchParams: Promise<{ person?: string }>;
};

export default async function BudgetContractsPage({ searchParams }: PageProps) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return null;

  const enabled = await getContractsEnabled(userId);
  if (!enabled) redirect("/budget");

  const params = await searchParams;
  const personFilter = parseHouseholdPersonFilter(params.person);
  const today = new Date().toISOString().slice(0, 10);
  const asOf = cfoPackReferenceAsOf(
    Number(today.slice(0, 4)),
    Number(today.slice(5, 7)),
  );
  const lookback = budgetLookbackRange(asOf, 180);
  // The list waits for the evidence attach (it shows what the attach links);
  // everything else reads alongside it.
  const [rows, t, planLabel, auditRows] = await Promise.all([
    reconcileHouseholdContractEvidence(userId, personFilter)
      .catch(() => {
        // List still renders. The next visit retries the attach.
      })
      .then(() => listHouseholdContracts(userId, personFilter))
      .catch(() => null),
    getTranslations("pages.budgetContracts"),
    getCaptainPlanEyebrowLabel(userId),
    lookback
      ? getBudgetTransactions(
          userId,
          { from: lookback.from, toExclusive: lookback.toExclusive },
          personFilter,
        )
      : Promise.resolve([]),
  ]);
  if (!rows) redirect("/budget");
  const reminders = noticeByReminders(rows, today);
  const companionAudit =
    auditRows.length > 0
      ? summarizeBudgetCompanionAudit(
          auditRows.map((row) => ({
            id: row.id,
            date: row.date,
            payee: row.payee,
            flow: row.flow,
            amount: row.amount,
            category: row.category,
          })),
          today,
        )
      : null;

  return (
    <BudgetContractsClient
      key={params.person ?? "me"}
      shell={{
        eyebrow: applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel),
        title: t("title"),
        description: t("shellDescription"),
      }}
      initialRows={rows}
      reminderIds={reminders.map((row) => row.id)}
      today={today}
      companionAudit={companionAudit}
    />
  );
}
