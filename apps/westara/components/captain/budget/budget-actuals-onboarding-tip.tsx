"use client";

import { X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { CaptainAiInsightsIcon } from "@/components/captain/captain-ai-icons";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { Button } from "@/components/ui/button";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";
import { requestCaptainAiInsights } from "@/lib/captain/ai/ai-insights-shared";
import {
  dismissBudgetActualsOnboarding,
  isBudgetActualsOnboardingDismissed,
  shouldShowBudgetActualsOnboarding,
} from "@/lib/captain/budget/budget-actuals-onboarding-shared";
import { BUDGET_BANK_IMPORT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";

type BudgetActualsOnboardingTipProps = {
  year: number;
  month: number;
  /** Bookings in the viewed period. Hides the tip for an established page. */
  bookingCount: number;
};

const noSubscription = () => () => {};

export function BudgetActualsOnboardingTip({
  year,
  month,
  bookingCount,
}: BudgetActualsOnboardingTipProps) {
  const copy = useFamilyWealthCopy();
  const sovereign = useIsSovereignOptional();
  const budgetCopy = useBudgetCopy();
  const importCopy = useImportCopy();
  // Read after hydration: the server cannot know, and guessing "shown" there
  // made the page redraw itself for every newcomer.
  const stored = useSyncExternalStore(
    noSubscription,
    isBudgetActualsOnboardingDismissed,
    () => true,
  );
  const [closed, setClosed] = useState(false);
  const visible = !stored && !closed;

  if (
    !shouldShowBudgetActualsOnboarding({ dismissed: !visible, bookingCount })
  ) {
    return null;
  }

  function dismiss() {
    dismissBudgetActualsOnboarding();
    setClosed(true);
  }

  return (
    <div
      className="relative hidden items-start gap-3 border-b border-border/30 pb-3 pr-12 sm:flex sm:pr-11"
      role="note"
      aria-label={copy.actualsOnboardingTitle}
    >
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium text-foreground">
          {copy.actualsOnboardingTitle}
        </p>
        <p className="captain-type-meta leading-relaxed text-muted-foreground">
          {copy.actualsOnboarding}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {sovereign ? null : (
            <button
              type="button"
              className="captain-touch inline-flex items-center gap-1 captain-type-meta text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
              onClick={() =>
                requestCaptainAiInsights({ scope: "budget", year, month })
              }
            >
              <CaptainAiInsightsIcon className="size-3.5" />
              {copy.actualsOnboardingAskGrok}
            </button>
          )}
          <CaptainHelpTopicLink
            href={BUDGET_BANK_IMPORT_HELP_HREF}
            label={importCopy.quickImport.helpLink}
            ariaLabel={budgetCopy.spendPage.helpBankImportAria}
          />
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="captain-touch absolute top-0 right-0 size-11 text-muted-foreground hover:text-foreground"
        aria-label={copy.actualsOnboardingDismissAria}
        onClick={dismiss}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
