import { Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

type CaptainAiIconProps = {
  className?: string;
};

/** One Grok mark — sparkles. Lightbulb stays inside the insights sheet only. */
export function CaptainGrokIcon({ className }: CaptainAiIconProps) {
  return <Sparkles className={cn("size-4 shrink-0", className)} aria-hidden />;
}

/** Budget AI hub destination (`/budget/intelligence`). */
export function CaptainBudgetAiIcon({ className }: CaptainAiIconProps) {
  return <CaptainGrokIcon className={className} />;
}

/** Insights sheet trigger (`requestCaptainAiInsights`). */
export function CaptainAiInsightsIcon({ className }: CaptainAiIconProps) {
  return <CaptainGrokIcon className={className} />;
}
