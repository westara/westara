"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CaptainBudgetAiIcon } from "@/components/captain/captain-ai-icons";
import { Button } from "@/components/ui/button";
import { useAiSharedCopy } from "@/hooks/use-ai-shared-copy";

type HouseholdBudgetAiLinkProps = {
  year: number;
  month?: number;
  compact?: boolean;
};

export function HouseholdBudgetAiLink({
  year,
  month,
  compact = false,
}: HouseholdBudgetAiLinkProps) {
  const tNav = useTranslations("nav.items");
  const aiShared = useAiSharedCopy();
  const href =
    month != null
      ? `/budget/intelligence?year=${year}&month=${month}`
      : `/budget/intelligence?year=${year}`;

  return (
    <Button
      variant="outline"
      size="sm"
      className="captain-touch h-10 gap-1.5 border-[var(--captain-gold)]/25 hover:border-[var(--captain-gold)]/45"
      render={<Link href={href} />}
      aria-label={aiShared.openBudgetAiAria}
    >
      <CaptainBudgetAiIcon className="text-[var(--captain-gold-dim)]" />
      {compact ? (
        <span className="hidden sm:inline">{tNav("budgetAi")}</span>
      ) : (
        <span>{tNav("budgetAi")}</span>
      )}
      {compact ? (
        <span className="sm:hidden">{aiShared.budgetAiCompact}</span>
      ) : null}
    </Button>
  );
}
