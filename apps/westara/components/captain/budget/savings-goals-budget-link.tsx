"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

/** Quiet jump from Budget to the savings-goal rings. */
export function SavingsGoalsBudgetLink() {
  const t = useTranslations("pages.savingsGoals");
  const search = useSearchParams();
  const person = search.get(HOUSEHOLD_PERSON_QUERY);
  const href = person
    ? `/budget/goals?person=${encodeURIComponent(person)}`
    : "/budget/goals";
  return (
    <Link
      href={href}
      data-testid="savings-goals-budget-link"
      aria-label={`${t("title")}. ${t("budgetLink")}`}
      className="explain-number-link captain-touch captain-focus-ring"
    >
      {t("title")}
    </Link>
  );
}
