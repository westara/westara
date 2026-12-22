"use client";

import { CaptainMark } from "@/components/captain/captain-mark";
import { IntroScene } from "@/components/captain/intro-scene/intro-scene";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { activationStepsRemainingForFreshFocus } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";

/**
 * Finish-step preview of Übersicht. The step count is the same source as
 * the Einrichten goal line, for a captain who has not started.
 * Short screens fall back to the crane so the finish CTA stays above the fold.
 */
export function OnboardingCompleteHero({ focus }: { focus: CaptainFocus }) {
  const copy = useFamilyWealthCopy();
  const remaining = activationStepsRemainingForFreshFocus(focus);
  const goal =
    remaining === 1
      ? copy.activationGoalOne
      : formatFamilyWealthMessage(copy.activationGoal, { k: remaining });

  return (
    <div className="onboarding-complete-hero-enter">
      <IntroScene id="s6" focus={focus} shortScreenHidden />
      <p className="captain-type-meta mx-auto mt-2 max-w-md text-pretty text-muted-foreground">
        {goal}
      </p>
      <div
        className="mx-auto hidden size-16 items-center justify-center rounded-full border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/6 shadow-[0_0_16px_var(--captain-gold-glow)] [@media(max-height:760px)]:flex"
        aria-hidden
      >
        <CaptainMark size={32} framed={false} className="rounded-lg" />
      </div>
    </div>
  );
}
