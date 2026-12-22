"use client";

import { AlertTriangle, ExternalLink, Info, Sparkles } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useGrokErrorsCopy } from "@/hooks/use-grok-errors-copy";
import {
  isAiMonthlyLimitKind,
  type XaiErrorContext,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import { cn } from "@/lib/utils";

type GrokErrorCardProps = {
  kind: XaiErrorKind;
  captainName?: string;
  className?: string;
  compact?: boolean;
  errorContext?: XaiErrorContext;
  /**
   * `calm`: the Ask panel's quiet tile (no amber, no gold CTA). Same
   * classification, guidance and links as the default card.
   */
  tone?: "default" | "calm";
};

export function GrokErrorCard({
  kind,
  captainName = "You",
  className,
  compact = false,
  errorContext,
  tone = "default",
}: GrokErrorCardProps) {
  const calm = tone === "calm";
  const { getGrokErrorGuidance } = useGrokErrorsCopy();
  const guidance = getGrokErrorGuidance(kind, captainName, errorContext);

  // Monthly KI credits used up: calm info note — no warning tone, no CTA.
  if (isAiMonthlyLimitKind(kind)) {
    return (
      <div
        role="status"
        data-testid="grok-monthly-limit-note"
        className={cn(
          calm
            ? "ask-tile ask-err text-sm"
            : "animate-in fade-in-0 rounded-xl border border-border/60 bg-muted/30 px-4 py-3 text-sm duration-300",
          className,
        )}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Info className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">{guidance.title}</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              {guidance.message}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        calm
          ? "ask-tile ask-err"
          : "animate-in fade-in-0 slide-in-from-bottom-2 rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-card/80 to-card/40 px-4 py-3 duration-300",
        compact && "text-sm",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex shrink-0 items-center justify-center rounded-full",
            calm
              ? "size-5 text-muted-foreground"
              : "size-8 bg-amber-500/15 text-amber-400",
          )}
        >
          {calm ? (
            <Info className="size-[1.15rem]" aria-hidden />
          ) : kind === "no_credits" ||
            kind === "plan_locked" ||
            kind === "household_required" ? (
            <Sparkles className="size-4" aria-hidden />
          ) : (
            <AlertTriangle className="size-4" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p
              className={cn(
                "text-foreground",
                calm ? "ask-err__title" : "font-medium",
              )}
            >
              {guidance.title}
            </p>
            <p
              className={cn(
                "mt-1 text-sm leading-relaxed text-muted-foreground",
                calm && "ask-err__body",
              )}
            >
              {guidance.message}
            </p>
          </div>
          {!compact && guidance.steps.length > 0 ? (
            <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
              {guidance.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-0.5">
            {guidance.primaryHref.startsWith("http") ? (
              <Button
                variant={calm ? "outline" : "gold"}
                size="sm"
                className={
                  calm
                    ? "ask-pill-btn gap-1.5"
                    : "gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
                }
                render={
                  <a
                    href={guidance.primaryHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {guidance.primaryLabel}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                }
              />
            ) : (
              <Button
                variant={calm ? "outline" : "gold"}
                size="sm"
                className={
                  calm
                    ? "ask-pill-btn gap-1.5"
                    : "gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
                }
                render={<Link href={guidance.primaryHref} />}
              >
                {guidance.primaryLabel}
              </Button>
            )}
            {guidance.secondaryHref && guidance.secondaryLabel ? (
              guidance.secondaryHref.startsWith("http") ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(
                    "gap-1.5 border-border/70",
                    calm && "ask-pill-btn",
                  )}
                  render={
                    <a
                      href={guidance.secondaryHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {guidance.secondaryLabel}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  }
                />
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(
                    "gap-1.5 border-border/70",
                    calm && "ask-pill-btn",
                  )}
                  render={<Link href={guidance.secondaryHref} />}
                >
                  {guidance.secondaryLabel}
                </Button>
              )
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
