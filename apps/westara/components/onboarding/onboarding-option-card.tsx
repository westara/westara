"use client";

import { Check, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type OnboardingOptionCardProps = {
  active: boolean;
  /** Lucide fallback. Ziele prefers {@link mark}. */
  icon?: LucideIcon;
  /** Illustrated mark — sits in the leading well, never on its own row. */
  mark?: ReactNode;
  title: string;
  description: string;
  recommended?: boolean;
  recommendedLabel?: string;
  /** Muted caution chip (e.g. “Not recommended”) when option is selectable but deprioritized. */
  notRecommendedLabel?: string;
  /** Roadmap teaser — not selectable; shows a muted badge instead of recommended. */
  comingSoon?: boolean;
  comingSoonLabel?: string;
  caution?: boolean;
  /** When true, card is not selectable (coming soon / unavailable). */
  disabled?: boolean;
  /**
   * Phone is always a horizontal iOS row (icon + title; description full width
   * under; check only when selected). `stacked` is the xl 3-up illustration
   * tile — never applied below 1280 px.
   */
  layout?: "horizontal" | "stacked";
  onSelect: () => void;
};

export function OnboardingOptionCard({
  active,
  icon: Icon,
  mark,
  title,
  description,
  recommended,
  recommendedLabel,
  notRecommendedLabel,
  comingSoon,
  comingSoonLabel,
  caution,
  disabled = false,
  layout = "horizontal",
  onSelect,
}: OnboardingOptionCardProps) {
  const isActive = active && !disabled;
  /** Caution selection uses amber language — not gold “recommended” chrome. */
  const isCautionActive = isActive && Boolean(caution);

  const checkmark = isActive ? (
    <span
      className={cn(
        "onboarding-option-card__check flex size-6 shrink-0 items-center justify-center rounded-full border",
        isCautionActive
          ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-200"
          : "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
      )}
      aria-hidden
    >
      <Check className="size-3.5" strokeWidth={2.75} />
    </span>
  ) : null;

  const badge =
    comingSoon && comingSoonLabel ? (
      <span className="captain-type-label inline-flex max-w-full rounded-full border border-border/60 bg-muted/40 px-2.5 py-0.5 text-muted-foreground">
        {comingSoonLabel}
      </span>
    ) : recommended && recommendedLabel && !disabled ? (
      <span className="captain-type-label inline-flex max-w-full rounded-full border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8 px-2.5 py-0.5 text-[var(--captain-gold-dim)]">
        {recommendedLabel}
      </span>
    ) : caution && notRecommendedLabel && !disabled ? (
      <span
        className={cn(
          "captain-type-label inline-flex max-w-full rounded-full border px-2.5 py-0.5 transition-colors duration-captain-whisper ease-captain-calm",
          isCautionActive
            ? "border-amber-500/45 bg-amber-500/18 text-amber-900 dark:text-amber-100"
            : "border-amber-500/25 bg-amber-500/8 text-amber-800/80 dark:text-amber-200/85",
        )}
      >
        {notRecommendedLabel}
      </span>
    ) : null;

  const markNode =
    mark ??
    (Icon ? (
      <span
        className={cn(
          "onboarding-option-card__glyph",
          disabled && "is-disabled",
          isCautionActive && "is-caution",
          isActive && !caution && "is-active",
        )}
        aria-hidden
      >
        <Icon className="size-5" strokeWidth={1.5} />
      </span>
    ) : null);

  return (
    <button
      type="button"
      onClick={() => {
        if (!disabled) onSelect();
      }}
      disabled={disabled}
      aria-pressed={disabled ? undefined : isActive}
      aria-disabled={disabled || undefined}
      data-caution={caution && !disabled ? "true" : undefined}
      data-layout={layout}
      className={cn(
        /* onboarding-option-card: iOS row on phone; stacked illustration from xl */
        "onboarding-option-card captain-focus-ring captain-touch group relative min-w-0 overflow-hidden rounded-2xl border text-left",
        caution && !disabled && "onboarding-option-card--caution",
        disabled &&
          "cursor-not-allowed border-border/40 bg-muted/10 opacity-90 shadow-none hover:border-border/40 hover:bg-muted/10",
        !disabled &&
          isCautionActive &&
          "border-amber-500/45 bg-amber-500/[0.07]",
        !disabled &&
          isActive &&
          !caution &&
          "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/6",
        !disabled &&
          !isActive &&
          "border-border/55 bg-[color-mix(in_srgb,var(--card)_70%,transparent)] hover:border-border/80 hover:bg-[color-mix(in_srgb,var(--card)_90%,transparent)]",
        !disabled && caution && !isActive && "border-amber-500/25",
      )}
    >
      {isCautionActive ? (
        <span
          className="pointer-events-none absolute inset-0 onboarding-option-caution-glow"
          aria-hidden
        />
      ) : null}
      <span
        className={cn(
          "onboarding-option-card__mark",
          disabled && "is-disabled",
          isCautionActive && "is-caution",
          isActive && !caution && "is-active",
        )}
      >
        {markNode}
      </span>
      <span className="onboarding-option-card__headline">
        {badge ? (
          <span className="onboarding-option-card__kicker">{badge}</span>
        ) : null}
        <span
          className={cn(
            "onboarding-option-card__title",
            disabled ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {title}
        </span>
      </span>
      <span
        className={cn(
          "onboarding-option-card__body",
          disabled ? "text-muted-foreground/80" : "text-muted-foreground",
        )}
      >
        {description}
      </span>
      {checkmark}
    </button>
  );
}
