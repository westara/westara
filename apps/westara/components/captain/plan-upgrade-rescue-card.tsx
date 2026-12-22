"use client";

/**
 * Calm inline upgrade rescue at quota/AI friction — benefit-first, dismissible.
 * Calm benefit-first upgrade friction card; no modals or urgency language.
 */

import { Check, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useCallback, useMemo, useState } from "react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useDeployment } from "@/hooks/use-deployment";
import { useGtmSurface } from "@/hooks/use-gtm-surface";
import { usePlanUpgradeRescueCopy } from "@/hooks/use-plan-upgrade-rescue-copy";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import {
  buildHouseholdUsageUpgradeHref,
  dismissPlanUpgradeRescue,
  type PlanUpgradeRescuePanel,
  planUpgradeClickShouldNavigate,
  shouldShowPlanUpgradeRescue,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import { cn } from "@/lib/utils";

type PlanUpgradeRescueCardProps = {
  panel: PlanUpgradeRescuePanel;
  className?: string;
  variant?: "default" | "compact";
  hideWhileOnboarding?: boolean;
  onDismiss?: () => void;
  /** Close a host sheet before navigating to billing. */
  onCtaClick?: () => void;
  /**
   * Feature-unavailable surfaces (e.g. AI chat on Free): always show the
   * rescue, ignore dismiss/snooze, hide dismiss controls.
   */
  persistent?: boolean;
};

function usagePercent(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export function PlanUpgradeRescueCard({
  panel,
  className,
  variant = "default",
  hideWhileOnboarding = false,
  onDismiss,
  onCtaClick,
  persistent = false,
}: PlanUpgradeRescueCardProps) {
  const copy = usePlanUpgradeRescueCopy();
  const router = useRouter();
  const { mode } = useDeployment();
  const prefersReducedMotion = usePrefersReducedMotion();
  const isSovereign = mode === "sovereign";
  const [hidden, setHidden] = useState(false);
  const [exiting, setExiting] = useState(false);
  const { data: gtm } = useGtmSurface(
    "plan_upgrade_rescue",
    undefined,
    !isSovereign,
  );
  const upgradeHref = useMemo(() => {
    if (!gtm?.offerSlug && !gtm?.utmCampaign && !gtm?.promoCode) {
      return panel.upgradeHref;
    }
    return buildHouseholdUsageUpgradeHref(panel.highlightPlan, panel.source, {
      offerSlug: gtm.offerSlug,
      utmCampaign: gtm.utmCampaign,
      promoCode: gtm.promoCode,
    });
  }, [gtm, panel.highlightPlan, panel.source, panel.upgradeHref]);

  const finishDismiss = useCallback(() => {
    dismissPlanUpgradeRescue(panel.kind);
    setHidden(true);
    onDismiss?.();
  }, [onDismiss, panel.kind]);

  const handleDismiss = useCallback(() => {
    if (prefersReducedMotion) {
      finishDismiss();
      return;
    }
    setExiting(true);
    window.setTimeout(finishDismiss, 200);
  }, [finishDismiss, prefersReducedMotion]);

  const handleCtaClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onCtaClick?.();
      if (!planUpgradeClickShouldNavigate(event)) return;
      event.preventDefault();
      router.push(upgradeHref);
    },
    [onCtaClick, router, upgradeHref],
  );

  if (isSovereign) {
    return null;
  }

  if (
    !persistent &&
    (hidden ||
      !shouldShowPlanUpgradeRescue(panel.kind, {
        hideWhileOnboarding,
        isSovereign,
      }))
  ) {
    return null;
  }

  const isCompact = variant === "compact";
  const used = panel.used;
  const limit = panel.limit;
  let usageLabel: string | null = null;
  let usagePct = 0;
  if (used != null && limit != null) {
    usageLabel = copy.usageLabel(panel.kind, used, limit);
    usagePct = usagePercent(used, limit);
  }
  const hasUsage = usageLabel != null;
  const benefits = copy.benefitLines(panel.kind);

  return (
    <Card
      data-testid="plan-upgrade-rescue-card"
      data-friction={panel.kind}
      className={cn(
        "border-[var(--captain-gold)]/18 bg-gradient-to-br from-[var(--captain-gold)]/[0.04] via-muted/10 to-card/40 shadow-sm",
        !prefersReducedMotion &&
          !exiting &&
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200",
        exiting &&
          !prefersReducedMotion &&
          "motion-safe:animate-out motion-safe:fade-out-0 motion-safe:slide-out-to-bottom-1 motion-safe:duration-200",
        isCompact && "border-border/70 bg-muted/10 shadow-none",
        className,
      )}
      role="region"
      aria-labelledby={`plan-upgrade-rescue-${panel.kind}`}
    >
      <CardHeader className={cn("pb-3", isCompact && "px-4 py-3 pb-2")}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle
              id={`plan-upgrade-rescue-${panel.kind}`}
              className={cn(
                "flex items-center gap-2 text-balance font-[family-name:var(--font-captain-display)] tracking-tight",
                isCompact ? "text-sm" : "text-base",
              )}
            >
              <Sparkles
                className="size-4 shrink-0 text-[var(--captain-gold)]"
                aria-hidden
              />
              {copy.title}
            </CardTitle>
            {usageLabel ? (
              <CardDescription className="font-medium text-foreground/90">
                {usageLabel}
              </CardDescription>
            ) : null}
          </div>
          {!persistent ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-focus-ring captain-touch size-9 shrink-0 p-0 text-muted-foreground"
              aria-label={copy.maybeLaterAria}
              onClick={handleDismiss}
            >
              <X className="size-4" aria-hidden />
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent
        className={cn("space-y-4", isCompact && "space-y-3 px-4 pb-4")}
      >
        {hasUsage ? (
          <CaptainProgress
            variant="quota"
            value={usagePct}
            indicatorClassName={
              usagePct >= 90 ? "bg-amber-500" : "bg-[var(--captain-gold)]"
            }
            aria-label={usageLabel ?? copy.title}
          />
        ) : null}
        <ul className={cn("space-y-2", !isCompact && "space-y-2.5")}>
          {benefits.map((line) => (
            <li
              key={line}
              className={cn(
                "flex gap-3 rounded-lg border border-border/50 bg-background/40",
                isCompact ? "px-2.5 py-2" : "px-3 py-2.5",
              )}
            >
              <Check
                className="mt-0.5 size-3.5 shrink-0 text-[var(--captain-gold)]"
                aria-hidden
              />
              <span className="text-sm leading-relaxed text-muted-foreground text-pretty">
                {line}
              </span>
            </li>
          ))}
        </ul>
        {/* No unconditional trial badge: the Solo trial is one per new
            household, so most Free households are not trial-eligible. */}
        <div
          className={cn(
            "flex flex-wrap items-center gap-3",
            isCompact && "gap-2",
          )}
        >
          <Button
            nativeButton={false}
            variant="outline"
            className={cn(
              "captain-focus-ring captain-touch min-h-11",
              isCompact ? "h-10 min-h-10 text-sm" : "h-11",
            )}
            render={<Link href={upgradeHref} onClick={handleCtaClick} />}
          >
            {copy.cta}
          </Button>
          {!isCompact && !persistent ? (
            <Button
              type="button"
              variant="ghost"
              className="captain-focus-ring captain-touch h-11 min-h-11 text-muted-foreground"
              onClick={handleDismiss}
            >
              {copy.maybeLater}
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
