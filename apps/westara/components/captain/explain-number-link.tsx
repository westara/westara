"use client";

import { Sparkles } from "lucide-react";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";
import { useOpenExplainKpiAsk } from "@/hooks/use-open-explain-kpi-ask";
import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import { cn } from "@/lib/utils";

type ExplainNumberLinkProps = {
  context: ExplainMyNumbersContext;
  className?: string;
  /** Text link (default) or compact sparkles icon for KPI card headers. */
  variant?: "text" | "icon";
  /** Show sparkles icon on sm+ screens (text variant only). */
  showIcon?: boolean;
};

/** Subtle one-tap explain — opens Ask with the metric question (user-initiated). */
export function ExplainNumberLink({
  context,
  className,
  variant = "text",
  showIcon = false,
}: ExplainNumberLinkProps) {
  const sovereign = useIsSovereignOptional();
  const copy = useFamilyWealthCopy();
  const openExplainAsk = useOpenExplainKpiAsk();
  if (sovereign) return null;
  const topicLabel = context.topic.replace(/-/g, " ");

  return (
    <button
      type="button"
      className={cn(
        "explain-number-link",
        /* Icon already paints a 44px well (compact + ::after on phones). */
        variant === "icon" ? "explain-number-link--icon" : "captain-touch",
        className,
      )}
      onClick={() => openExplainAsk(context)}
      aria-label={`${copy.explainMyNumbersLabel} ${topicLabel}`}
      title={variant === "icon" ? copy.explainMyNumbersLabel : undefined}
    >
      {variant === "icon" || showIcon ? (
        <Sparkles
          className={cn(
            "explain-number-link__icon",
            variant === "icon" ? "size-3.5" : "size-3",
          )}
          aria-hidden
        />
      ) : null}
      {variant === "text" ? copy.explainMyNumbersLabel : null}
    </button>
  );
}
