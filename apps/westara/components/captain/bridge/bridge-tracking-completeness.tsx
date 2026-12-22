"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { Button } from "@/components/ui/button";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { dismissBridgeTrackingCompleteness } from "@/lib/captain/bridge/bridge-tracking-completeness-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  buildTrackingCompleteness,
  resolveTrackingNextStep,
  shouldShowTrackingNextHint,
} from "@/lib/captain/core/progress-shared";
import {
  TRACKING_PILLAR_CTA_KEYS,
  TRACKING_PILLAR_HINT_KEYS,
  trackingAccountsCtaKey,
  trackingAccountsHintKey,
} from "@/lib/captain/core/tracking-pillar-copy-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type BridgeTrackingCompletenessProps = {
  snapshot: FamilyWealthOnboardingSnapshot;
  visible: boolean;
  className?: string;
};

export function BridgeTrackingCompleteness({
  snapshot,
  visible,
  className,
}: BridgeTrackingCompletenessProps) {
  const copy = useFamilyWealthCopy();
  const formatLocale = useFormatLocale();
  const { focus } = useCaptainFocus();

  const completeness = useMemo(
    () => buildTrackingCompleteness(snapshot, focus),
    [focus, snapshot],
  );

  const nextStep = useMemo(
    () => resolveTrackingNextStep(snapshot, focus),
    [focus, snapshot],
  );

  const showNextHint = shouldShowTrackingNextHint(
    completeness.completed,
    completeness.total,
  );

  if (!visible || completeness.percent >= 100) return null;

  const caption = formatFamilyWealthMessage(copy.trackingCompleteness, {
    completed: completeness.completed,
    total: completeness.total,
  });
  const progressAria = formatFamilyWealthMessage(
    copy.trackingCompletenessAria,
    {
      completed: completeness.completed,
      total: completeness.total,
      percent: Math.round(completeness.percent),
    },
  );

  const nextHint =
    showNextHint && nextStep
      ? {
          lead: copy.trackingNextStepLead,
          hint:
            nextStep.kind === "accounts"
              ? copy[trackingAccountsHintKey(nextStep.reason)]
              : copy[TRACKING_PILLAR_HINT_KEYS[nextStep.pillar]],
          cta:
            nextStep.kind === "accounts"
              ? copy[trackingAccountsCtaKey(nextStep.reason)]
              : copy[TRACKING_PILLAR_CTA_KEYS[nextStep.pillar]],
          href: nextStep.href,
        }
      : null;

  const sectionAria = nextHint
    ? `${progressAria}. ${nextHint.lead} ${nextHint.hint}`
    : progressAria;

  return (
    <section
      className={cn("bridge-signal-panel", className)}
      aria-label={sectionAria}
    >
      <CaptainProgress
        variant="hairline"
        value={completeness.percent}
        goalGradient
        minFloor={completeness.completed > 0 ? 12 : 8}
        caption={caption}
        showValue
        formatLocale={formatLocale}
        className="pr-8"
        aria-label={progressAria}
      />
      {nextHint ? (
        <p className="captain-type-meta mt-1 pr-8 leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground/85">
            {nextHint.lead}
          </span>{" "}
          {nextHint.hint}{" "}
          <Link
            href={nextHint.href}
            className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
          >
            {nextHint.cta}
          </Link>
        </p>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="captain-touch absolute right-1.5 top-1.5 size-11 text-muted-foreground"
        aria-label={copy.trackingCompletenessDismissAria}
        onClick={dismissBridgeTrackingCompleteness}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </section>
  );
}
