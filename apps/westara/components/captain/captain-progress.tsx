"use client";

import {
  type ComponentPropsWithoutRef,
  useEffect,
  useRef,
  useState,
} from "react";

import { Progress } from "@/components/ui/progress";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { applyGoalGradient } from "@/lib/captain/core/progress-shared";
import { cn } from "@/lib/utils";

export type CaptainProgressVariant = "track" | "hairline" | "quota";

export type CaptainProgressProps = {
  value?: number;
  /** Unknown progress — pulsing indicator, no goal gradient. */
  indeterminate?: boolean;
  /**
   * When true, applies {@link applyGoalGradient} so early progress never reads as 0%.
   * Use `headStart` on committed flows (onboarding) and `minFloor` on informational bars.
   */
  goalGradient?: boolean;
  /** Minimum visible percent when raw value is zero (default 8 via applyGoalGradient). */
  minFloor?: number;
  /** Starting percent for flows where the user already chose to begin (e.g. onboarding wizard). */
  headStart?: number;
  variant?: CaptainProgressVariant;
  caption?: string;
  showValue?: boolean;
  /**
   * When set, the shown value goes through Intl percent (de `73 %` with
   * U+00A0). Callers without a locale keep the legacy `73%`.
   */
  formatLocale?: string;
  /** Override indicator fill — quota bars may pass semantic warning colors. */
  indicatorClassName?: string;
  className?: string;
  "aria-label"?: string;
  "aria-valuetext"?: string;
};

const VARIANT_TRACK_CLASS: Record<CaptainProgressVariant, string> = {
  track: "h-2",
  hairline: "h-0.5",
  quota: "h-2",
};

export function CaptainProgress({
  value = 0,
  indeterminate = false,
  goalGradient = false,
  minFloor,
  headStart,
  variant = "track",
  caption,
  showValue = false,
  formatLocale,
  indicatorClassName,
  className,
  "aria-label": ariaLabel,
  "aria-valuetext": ariaValueText,
}: CaptainProgressProps) {
  const displayValue = indeterminate
    ? 0
    : goalGradient
      ? applyGoalGradient(value, { minFloor, headStart })
      : Math.min(100, Math.max(0, value));

  const prevValue = useRef(displayValue);
  const [animateGlow, setAnimateGlow] = useState(false);

  useEffect(() => {
    if (indeterminate || variant === "quota") return;
    if (displayValue > prevValue.current) {
      setAnimateGlow(true);
      const timer = window.setTimeout(() => setAnimateGlow(false), 600);
      prevValue.current = displayValue;
      return () => window.clearTimeout(timer);
    }
    prevValue.current = displayValue;
  }, [displayValue, indeterminate, variant]);

  const showCaptionRow = Boolean(caption || showValue);
  const valueLabel = formatLocale
    ? formatPercentPoints(Math.round(displayValue), formatLocale, 0)
    : `${Math.round(displayValue)}\u00a0%`;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {showCaptionRow ? (
        <div className="flex h-10 items-center justify-between gap-3">
          {caption ? (
            <p className="captain-type-meta text-muted-foreground">{caption}</p>
          ) : (
            <span className="sr-only">{valueLabel}</span>
          )}
          {showValue ? (
            <span className="captain-type-chrome font-mono tabular-nums text-[var(--captain-gold-dim)]">
              {valueLabel}
            </span>
          ) : null}
        </div>
      ) : null}
      <Progress
        value={displayValue}
        indeterminate={indeterminate}
        aria-label={ariaLabel ?? caption}
        aria-valuetext={
          ariaValueText !== undefined
            ? ariaValueText
            : indeterminate
              ? caption
              : showValue
                ? valueLabel
                : caption
        }
        className={cn(
          variant === "quota" ? "bg-muted/50" : "bg-muted/80",
          VARIANT_TRACK_CLASS[variant],
        )}
        indicatorClassName={cn(
          variant !== "quota" && "captain-progress-indicator",
          indicatorClassName,
        )}
        indicatorProps={
          animateGlow
            ? ({
                "data-animate-glow": "true",
              } as ComponentPropsWithoutRef<"div">)
            : undefined
        }
      />
    </div>
  );
}
