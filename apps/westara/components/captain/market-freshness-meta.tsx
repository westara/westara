"use client";

import type { ReactNode } from "react";

import {
  CaptainPageChromeWhisper,
  CaptainPageChromeWhisperSeg,
} from "@/components/captain/captain-page-chrome-whisper";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { MarketFreshnessSummary } from "@/lib/captain/pricing/market-freshness-shared";
import { cn } from "@/lib/utils";

type MarketFreshnessMetaProps = {
  summary: MarketFreshnessSummary;
  className?: string;
  /** Pair list for the FX chrome segment (Holdings). Bridge omits this. */
  fxTooltip?: ReactNode;
  fxAria?: string | null;
  /** Page H1: clock + FX token; timestamps live in the tooltip. */
  density?: "default" | "chrome";
  /** Sit on a shared chrome line (no extra paragraph). */
  inline?: boolean;
  /** Trailing ` · ` so a bank Holen segment can follow on the same line. */
  trailingSep?: boolean;
  /**
   * This line already sits inside a tooltip or popover.
   * A second tip cannot open from there, and a native `title` would stack on it.
   */
  embedded?: boolean;
};

type FreshnessSegmentListProps = {
  segments: string[];
  needsFeedIndex: number | null;
  fxIndex: number | null;
  fxAria?: string | null;
  fxTooltip?: ReactNode;
  fxStale?: boolean;
  trailingSep?: boolean;
  /** Skip the FX tip when this line is already inside one. */
  embedFx?: boolean;
};

function FreshnessSegmentList({
  segments,
  needsFeedIndex,
  fxIndex,
  fxAria,
  fxTooltip,
  fxStale = false,
  trailingSep = false,
  embedFx = false,
}: FreshnessSegmentListProps) {
  const last = segments.length - 1;
  const fxTip = embedFx ? null : fxTooltip;
  return (
    <>
      {segments.map((segment, index) => {
        const isNeedsFeed = index === needsFeedIndex;
        const isFx = index === fxIndex;

        return (
          <CaptainPageChromeWhisperSeg
            key={segment}
            sepAfter={index < last || trailingSep}
          >
            {isFx && fxTip ? (
              <Tooltip>
                <TooltipTrigger
                  render={<span />}
                  className={cn(
                    "cursor-help rounded-sm underline decoration-dotted underline-offset-2 transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                    fxStale
                      ? "decoration-amber-600/55 hover:decoration-amber-600/80 dark:decoration-amber-400/50"
                      : "decoration-muted-foreground/45 hover:decoration-foreground/50",
                    fxStale && "text-amber-700/90 dark:text-amber-400/90",
                  )}
                  aria-label={fxAria ?? segment}
                >
                  {segment}
                </TooltipTrigger>
                <TooltipContent variant="panel" side="bottom" align="start">
                  {fxTip}
                </TooltipContent>
              </Tooltip>
            ) : (
              <span
                className={cn(
                  isNeedsFeed && "text-amber-700/90 dark:text-amber-400/90",
                  isFx && fxStale && "text-amber-700/90 dark:text-amber-400/90",
                )}
              >
                {segment}
              </span>
            )}
          </CaptainPageChromeWhisperSeg>
        );
      })}
    </>
  );
}

export function MarketFreshnessMeta({
  summary,
  className,
  fxTooltip,
  fxAria,
  density = "default",
  inline = false,
  trailingSep = false,
  embedded = false,
}: MarketFreshnessMetaProps) {
  if (summary.metaSegments.length === 0) return null;

  const chrome = density === "chrome";
  const list = chrome ? (
    <FreshnessSegmentList
      segments={summary.metaChromeSegments}
      needsFeedIndex={summary.needsFeedChromeIndex}
      fxIndex={summary.fxChromeIndex}
      fxAria={fxAria}
      fxTooltip={fxTooltip}
      fxStale={summary.fxStale}
      trailingSep={trailingSep}
      embedFx={embedded}
    />
  ) : (
    <>
      <span className="sm:hidden">
        <FreshnessSegmentList
          segments={summary.metaCompactSegments}
          needsFeedIndex={summary.needsFeedCompactIndex}
          fxIndex={summary.fxCompactIndex}
          fxAria={fxAria}
          fxTooltip={fxTooltip}
          fxStale={summary.fxStale}
          trailingSep={trailingSep}
          embedFx={embedded}
        />
      </span>
      <span className="hidden sm:inline">
        <FreshnessSegmentList
          segments={summary.metaSegments}
          needsFeedIndex={summary.needsFeedMetaIndex}
          fxIndex={summary.fxMetaIndex}
          fxAria={fxAria}
          fxTooltip={fxTooltip}
          fxStale={summary.fxStale}
          trailingSep={trailingSep}
          embedFx={embedded}
        />
      </span>
    </>
  );

  if (inline) {
    return (
      <span
        className={cn("min-w-0 max-w-full", className)}
        role="note"
        aria-label={summary.detailTitle}
        title={fxTooltip || embedded ? undefined : summary.detailTitle}
      >
        {list}
      </span>
    );
  }

  return (
    <CaptainPageChromeWhisper
      className={className}
      role="note"
      aria-label={summary.detailTitle}
      title={fxTooltip || embedded ? undefined : summary.detailTitle}
    >
      {list}
    </CaptainPageChromeWhisper>
  );
}
