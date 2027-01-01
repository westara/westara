"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { buttonVariants } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { ACTIVATION_FETCH_IMPORT_HREF } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  BUDGET_DRAFT_BASIS_MONTHS,
  type BudgetDraftBasis,
} from "@/lib/captain/budget/budget-draft-basis-shared";
import { cn } from "@/lib/utils";

/** "Based on 4 of 12 months", in the window, the menu and the empty table. */
export function useBudgetDraftBasisLabel() {
  const t = useTranslations("budget.draftFromActuals.basis");
  return (coveredCount: number) => {
    if (coveredCount >= BUDGET_DRAFT_BASIS_MONTHS) return t("full");
    return coveredCount === 0 ? t("none") : t("some", { count: coveredCount });
  };
}

/**
 * What the draft rests on, before any option. Never blocks: a short history
 * still makes a plan, it only misses what comes once a year.
 */
export function BudgetDraftBasisNote({ basis }: { basis: BudgetDraftBasis }) {
  const t = useTranslations("budget.draftFromActuals.basis");
  const label = useBudgetDraftBasisLabel();
  const locale = useFormatLocale();
  const initial = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" }),
    [locale],
  );
  const full = basis.coveredCount >= BUDGET_DRAFT_BASIS_MONTHS;

  return (
    <section
      className="rounded-xl border border-border/60 px-4 py-3.5"
      data-testid="budget-draft-basis"
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        {full ? (
          <Check
            className="size-4 shrink-0 text-[var(--captain-gold)]"
            strokeWidth={2.5}
            aria-hidden
          />
        ) : null}
        {label(basis.coveredCount)}
      </p>
      <div className="mt-2.5 grid grid-cols-12 gap-1" aria-hidden>
        {basis.months.map(({ year, month, covered }) => (
          <span
            key={`${year}-${month}`}
            className="captain-type-meta flex flex-col items-center gap-1 text-muted-foreground"
          >
            <span
              className={cn(
                "h-2 w-full rounded-full",
                covered
                  ? "bg-[var(--captain-gold)]"
                  : "border border-dashed border-muted-foreground/50",
              )}
            />
            {initial.format(new Date(Date.UTC(year, month - 1, 1)))}
          </span>
        ))}
      </div>
      {full ? null : (
        <>
          <p className="mt-2 text-sm text-foreground">{t("hint")}</p>
          <Link
            href={ACTIVATION_FETCH_IMPORT_HREF}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "captain-touch mt-3 h-10",
            )}
          >
            {t("importOlder")}
          </Link>
        </>
      )}
    </section>
  );
}
