"use client";

import { CaptainAiInsightsIcon } from "@/components/captain/captain-ai-icons";
import { Button } from "@/components/ui/button";
import { useAiInsightScopeLabels } from "@/hooks/use-ai-insight-scope-labels";
import { useAiInsightsCopy } from "@/hooks/use-ai-insights-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";
import {
  type AiInsightScope,
  requestCaptainAiInsights,
} from "@/lib/captain/ai/ai-insights-shared";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

type AiInsightsTriggerProps = {
  scope: AiInsightScope;
  year?: number;
  month?: number;
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "sm" | "icon-sm";
  className?: string;
  /** Hide label on narrow viewports */
  compact?: boolean;
  /** Page-header chrome: icon only (label via aria-label / tooltip). */
  iconOnly?: boolean;
};

export function AiInsightsTrigger({
  scope,
  year,
  month,
  variant = "outline",
  size = "sm",
  className,
  compact = false,
  iconOnly = false,
}: AiInsightsTriggerProps) {
  const sovereign = useIsSovereignOptional();
  const copy = useFamilyWealthCopy();
  const insightsCopy = useAiInsightsCopy();
  const scopeLabels = useAiInsightScopeLabels();
  if (sovereign) return null;
  const label = scopeLabels[scope];

  return (
    <Button
      type="button"
      variant={variant}
      size={iconOnly ? "icon-sm" : size}
      className={cn(
        "captain-touch ai-insights-trigger",
        "border-[var(--captain-gold)]/25 text-[var(--captain-gold-dim)] hover:border-[var(--captain-gold)]/40 hover:bg-[var(--captain-gold)]/6 hover:text-[var(--captain-gold)]",
        iconOnly
          ? "size-11 shrink-0 p-0 sm:size-10"
          : cn(
              // Match CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS height + page-header chrome
              "gap-1.5 px-3 text-sm font-medium",
              CAPTAIN_TOOLBAR_CONTROL_CLASS,
            ),
        className,
      )}
      onClick={() => requestCaptainAiInsights({ scope, year, month })}
      aria-label={insightsCopy.triggerAria(label)}
      title={iconOnly ? copy.aiInsightsButtonLabel : undefined}
    >
      <CaptainAiInsightsIcon />
      {iconOnly ? null : compact ? (
        <>
          <span className="hidden sm:inline">{copy.aiInsightsButtonLabel}</span>
          <span className="sm:hidden">{copy.aiInsightsButtonCompact}</span>
        </>
      ) : (
        <span>{copy.aiInsightsButtonLabel}</span>
      )}
    </Button>
  );
}
