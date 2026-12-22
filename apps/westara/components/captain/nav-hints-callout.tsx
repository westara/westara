"use client";

import { Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { dismissNavHints } from "@/lib/captain/nav/nav-hints-shared";
import { cn } from "@/lib/utils";

type NavHintsCalloutProps = {
  eligible: boolean;
  className?: string;
  /** Smaller typography — mobile more sheet. */
  compact?: boolean;
  /** Icon chip + tooltip — collapsed sidebar. */
  collapsed?: boolean;
};

export function NavHintsCallout({
  eligible,
  className,
  compact = false,
  collapsed = false,
}: NavHintsCalloutProps) {
  const t = useTranslations("nav.hintsCallout");

  if (!eligible) return null;

  if (collapsed) {
    const tooltipBody = (
      <p className="max-w-[14rem] text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">{t("title")}</span>
        {t("leadCompact")}
      </p>
    );

    return (
      <div
        className={cn("relative mx-auto w-fit", className)}
        data-testid="nav-hints-callout-collapsed"
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className={cn(
                  "captain-touch flex size-10 items-center justify-center rounded-lg",
                  "border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8",
                  "text-[var(--captain-gold)] transition-colors",
                  "hover:border-[var(--captain-gold)]/40 hover:bg-[var(--captain-gold)]/12",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                )}
                aria-label={`${t("title")}${t("leadCompact")}`}
              >
                <Sparkles className="size-4" aria-hidden />
              </button>
            }
          />
          <TooltipContent variant="panel" side="right" sideOffset={10}>
            {tooltipBody}
          </TooltipContent>
        </Tooltip>
        <button
          type="button"
          onClick={dismissNavHints}
          className={cn(
            "captain-touch absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full",
            "border border-border/60 bg-[var(--surface-elevated)] text-muted-foreground shadow-sm",
            "hover:bg-muted/60 hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
          )}
          aria-label={t("dismissAria")}
        >
          <X className="size-2.5" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--captain-gold)]/20 bg-[var(--captain-gold)]/6",
        compact ? "px-2 py-2" : "px-3 py-2.5",
        className,
      )}
      data-testid="nav-hints-callout"
    >
      <div className="flex items-start justify-between gap-2">
        <p
          className={cn(
            "leading-relaxed text-muted-foreground",
            compact ? "captain-type-meta" : "text-xs",
          )}
        >
          <span className="font-medium text-foreground">{t("title")}</span>
          {compact ? t("leadCompact") : t("lead")}
        </p>
        <button
          type="button"
          onClick={dismissNavHints}
          className={cn(
            "captain-touch flex shrink-0 items-center justify-center rounded-md text-muted-foreground",
            "hover:bg-muted/40 hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
            compact ? "size-6" : "size-7",
          )}
          aria-label={t("dismissAria")}
        >
          <X className={compact ? "size-3" : "size-3.5"} aria-hidden />
        </button>
      </div>
    </div>
  );
}
