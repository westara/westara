"use client";

import { Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { Button } from "@/components/ui/button";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { resolveBridgeChromeCopy } from "@/lib/captain/core/bridge-focus-copy-shared";
import {
  acknowledgeFamilyWealthLiveMoment,
  buildFamilyWealthLiveMomentHero,
  dispatchFamilyWealthOverviewPulse,
  FAMILY_WEALTH_LIVE_MOMENT_PULSE_MS,
  type FamilyWealthLiveMomentSnapshot,
  shouldShowFamilyWealthLiveMoment,
  subscribeFamilyWealthLiveMoment,
} from "@/lib/captain/core/family-wealth-live-moment-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type FamilyWealthLiveMomentProps = {
  snapshot: FamilyWealthLiveMomentSnapshot;
};

export function FamilyWealthLiveMoment({
  snapshot,
}: FamilyWealthLiveMomentProps) {
  const copy = useFamilyWealthCopy();
  const { formatLocale, currency } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const { focus } = useCaptainFocus();
  const chrome = useMemo(
    () => resolveBridgeChromeCopy(copy, focus),
    [copy, focus],
  );
  const visible = useSyncExternalStore(
    subscribeFamilyWealthLiveMoment,
    () => shouldShowFamilyWealthLiveMoment(snapshot, focus),
    () => false,
  );

  const hero = useMemo(
    () =>
      buildFamilyWealthLiveMomentHero(
        snapshot,
        copy,
        focus,
        formatLocale,
        currency,
      ),
    [copy, currency, focus, formatLocale, snapshot],
  );

  const dismiss = useCallback(() => {
    acknowledgeFamilyWealthLiveMoment();
  }, []);

  useEffect(() => {
    if (!visible) return;
    dispatchFamilyWealthOverviewPulse();
    const timer = window.setTimeout(
      () => acknowledgeFamilyWealthLiveMoment(),
      FAMILY_WEALTH_LIVE_MOMENT_PULSE_MS + 8000,
    );
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <section
      className="family-wealth-live-moment"
      role="status"
      aria-live="polite"
      aria-labelledby="family-wealth-live-moment-heading"
    >
      <div className="family-wealth-live-moment__glow" aria-hidden />
      <div className="family-wealth-live-moment__content">
        <span className="family-wealth-live-moment__icon" aria-hidden>
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <h2
            id="family-wealth-live-moment-heading"
            className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg"
          >
            {chrome.liveMomentTitle}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {chrome.liveMomentLead}
          </p>
          {hero ? (
            <div className="family-wealth-live-moment__hero">
              {hero.value !== hero.label ? (
                <p className="family-wealth-live-moment__hero-value">
                  {amountsHidden && /\d/.test(hero.value) ? (
                    <BridgePrivacyDots text={hero.value} dots="••••••" />
                  ) : (
                    hero.value
                  )}
                </p>
              ) : null}
              <p className="family-wealth-live-moment__hero-label">
                {hero.label}
              </p>
              {hero.subline ? (
                <p className="family-wealth-live-moment__metric">
                  {amountsHidden && /\d/.test(hero.subline) ? (
                    <BridgePrivacyDots text={hero.subline} />
                  ) : (
                    hero.subline
                  )}
                </p>
              ) : null}
            </div>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="captain-touch h-11 min-h-11 border-border/60 bg-background/40 dark:border-border/50 dark:bg-muted/20"
            onClick={dismiss}
          >
            {copy.liveMomentContinue}
          </Button>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="captain-touch absolute right-2 top-2 size-11 text-muted-foreground hover:text-foreground"
        aria-label={copy.liveMomentDismissAria}
        onClick={dismiss}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </section>
  );
}
