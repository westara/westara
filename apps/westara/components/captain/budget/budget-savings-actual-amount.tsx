"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Sparen Ist. The tip splits category savings and own-account savings. */
export function BudgetSavingsActualAmount({
  text,
  tip,
}: {
  text: string;
  tip: string | null;
}) {
  if (!tip) return <FormattedAmount text={text} />;
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        data-testid="savings-line-actual"
        title={tip}
        className="pointer-events-auto cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-4"
        onClick={(event) => event.stopPropagation()}
      >
        <FormattedAmount text={text} />
      </TooltipTrigger>
      <TooltipContent variant="panel" className="max-w-xs text-left">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}
