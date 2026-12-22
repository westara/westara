"use client";

import { PiggyBank, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  readBudgetSpendWelcomeDismissed,
  subscribeBudgetSpendWelcomeDismissed,
  writeBudgetSpendWelcomeDismissed,
} from "@/lib/captain/budget/budget-welcome-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-shared";
import { cn } from "@/lib/utils";

type BudgetWelcomeHeroProps = {
  monthLabel: string;
  className?: string;
};

export function BudgetWelcomeHero({
  monthLabel,
  className,
}: BudgetWelcomeHeroProps) {
  const copy = useFamilyWealthCopy();
  const budgetCopy = useBudgetCopy();
  const visible = useSyncExternalStore(
    subscribeBudgetSpendWelcomeDismissed,
    () => !readBudgetSpendWelcomeDismissed(),
    () => false,
  );

  function dismiss() {
    writeBudgetSpendWelcomeDismissed(true);
  }

  if (!visible) return null;

  return (
    <div
      className={cn(
        "relative hidden items-start gap-3 border-b border-border/30 pb-3 pr-12 sm:flex sm:pr-11",
        className,
      )}
      role="note"
      aria-label={budgetCopy.spendPage.welcomeAria}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="captain-touch absolute top-1.5 right-1.5 size-11 text-muted-foreground hover:text-foreground"
        aria-label={budgetCopy.spendPage.welcomeDismissAria}
        onClick={dismiss}
      >
        <X className="size-4" aria-hidden />
      </Button>
      <PiggyBank
        className="mt-0.5 hidden size-4 shrink-0 text-muted-foreground/70 sm:block"
        aria-hidden
      />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium text-foreground">
          {copy.budgetWelcomeTitle}
        </p>
        <p className="captain-type-meta leading-relaxed text-muted-foreground">
          {formatFamilyWealthMessage(copy.budgetWelcomeForMonth, {
            monthLabel,
          })}{" "}
          {copy.budgetWelcomeBody}
        </p>
      </div>
    </div>
  );
}
