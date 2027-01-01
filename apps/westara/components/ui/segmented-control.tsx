"use client";

import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** Show only the icon. The label stays as tooltip and spoken name. */
  iconOnly?: boolean;
  disabled?: boolean;
  /** How many are behind this choice. A badge of its own, never label text. */
  count?: string | null;
  /** Gold badge: these still need the captain. */
  countNeedsWork?: boolean;
  /** Optional secondary line under the label (e.g. Profile app-focus cards). */
  description?: string;
  /** Extra `data-*` hooks. Keys are the suffix: `budget-period-year` → `data-budget-period-year`. */
  data?: Record<string, string>;
};

type SegmentedControlProps<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** `compact` sizes to its labels: card headers, charts, form rows. */
  size?: "default" | "compact";
  className?: string;
  "aria-label": string;
};

type ThumbRect = { x: number; y: number; w: number; h: number };

function sameThumb(a: ThumbRect | null, b: ThumbRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * Single-line segments slide one thumb (iOS / Linear). Described chips are
 * choice cards — no thumb, active fill stays on the item.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  size = "default",
  className,
  "aria-label": ariaLabel,
}: SegmentedControlProps<T>) {
  const hasDescriptions = options.some((option) =>
    Boolean(option.description?.trim()),
  );
  const slidingThumb = !hasDescriptions;
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [thumb, setThumb] = useState<ThumbRect | null>(null);

  useLayoutEffect(() => {
    if (!slidingThumb) return;
    const fieldset = rootRef.current;
    if (!(fieldset instanceof HTMLFieldSetElement)) return;

    function measure(node: HTMLFieldSetElement) {
      const active = node.querySelector<HTMLElement>(
        `[data-segment="${CSS.escape(String(value))}"]`,
      );
      let next: ThumbRect | null = null;
      if (active) {
        const rootRect = node.getBoundingClientRect();
        const itemRect = active.getBoundingClientRect();
        next = {
          x: itemRect.left - rootRect.left,
          y: itemRect.top - rootRect.top,
          w: itemRect.width,
          h: itemRect.height,
        };
      }
      setThumb((prev) => (sameThumb(prev, next) ? prev : next));
    }

    // rAF: first paint keeps item fill (`data-thumb-ready` off) — avoid
    // set-state-in-effect. ResizeObserver follows later size changes.
    const frame = requestAnimationFrame(() => measure(fieldset));
    const observer = new ResizeObserver(() => measure(fieldset));
    observer.observe(fieldset);
    // A count that appears or shrinks moves the segments, not the frame.
    for (const item of fieldset.querySelectorAll("[data-segment]")) {
      observer.observe(item);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [slidingThumb, value]);

  return (
    <fieldset
      ref={rootRef}
      className={cn(
        "captain-segmented w-full border-0 p-1",
        size === "compact" && "captain-segmented--compact w-auto",
        className,
      )}
      aria-label={ariaLabel}
      disabled={disabled}
      data-has-descriptions={hasDescriptions ? "true" : undefined}
      data-sliding-thumb={slidingThumb ? "true" : undefined}
      data-thumb-ready={thumb ? "true" : undefined}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      {slidingThumb && thumb ? (
        <span
          className="captain-segmented__thumb"
          aria-hidden
          style={{
            transform: `translate(${thumb.x}px, ${thumb.y}px)`,
            width: thumb.w,
            height: thumb.h,
          }}
        />
      ) : null}
      {options.map((option) => {
        const active = value === option.value;
        const Icon = option.icon;
        const description = option.description?.trim();
        /*
         * Described chips (Profile app focus): vertical choice-card stack —
         * icon → headline → subline (in flow, centered). Single-line segments
         * keep icon inline with the label.
         */
        const isDescribed = Boolean(description);
        const iconOnly = Boolean(Icon && option.iconOnly);

        return (
          <button
            key={option.value}
            type="button"
            data-segment={option.value}
            data-active={active}
            aria-pressed={active}
            {...(option.data
              ? Object.fromEntries(
                  Object.entries(option.data).map(([key, val]) => [
                    `data-${key}`,
                    val,
                  ]),
                )
              : null)}
            disabled={disabled || option.disabled}
            title={
              description
                ? `${option.label}. ${description}`
                : iconOnly
                  ? option.label
                  : undefined
            }
            className={cn(
              "captain-segmented-item captain-focus-ring",
              /* Unlocks height:auto — base .captain-segmented-item is fixed 2.5rem */
              isDescribed && "captain-segmented-item--described captain-touch",
            )}
            onClick={() => onChange(option.value)}
          >
            {isDescribed ? (
              <>
                {Icon ? (
                  <span className="captain-segmented-item__icon" aria-hidden>
                    <Icon
                      className="captain-segmented-item__icon-glyph"
                      strokeWidth={1.35}
                    />
                  </span>
                ) : null}
                <span className="captain-segmented-item__body">
                  {/*
                    Prefer overflow-visible on multi-line chips — truncate + tight
                    line-height clips descenders (g/y/p) by ~1px on titles like Budget.
                  */}
                  <span className="captain-segmented-item__label min-w-0 overflow-visible">
                    {option.label}
                  </span>
                  <span className="captain-segmented-item__desc">
                    {description}
                  </span>
                </span>
              </>
            ) : (
              <span className="captain-segmented-item__head">
                {Icon ? (
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                ) : null}
                {/*
                  No truncate: that utility beats the component-layer wrap
                  on full-width lenses. CSS ellipsizes .w-auto tracks.
                */}
                <span
                  className={
                    iconOnly
                      ? "sr-only"
                      : "captain-segmented-item__label min-w-0"
                  }
                >
                  {option.label}
                </span>
                {option.count == null ? null : (
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.6875rem] leading-none font-semibold tabular-nums",
                      option.countNeedsWork
                        ? "bg-[var(--captain-gold-cta)] text-[var(--captain-on-gold)]"
                        : "bg-[color-mix(in_srgb,var(--foreground)_12%,transparent)] text-foreground",
                    )}
                    data-segment-count
                  >
                    <span className="sr-only"> </span>
                    {option.count}
                  </span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}
