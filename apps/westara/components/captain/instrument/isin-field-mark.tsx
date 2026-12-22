"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import {
  HOLDING_LOGO_BOX_PX,
  holdingLogoLetters,
  holdingLogoSrc,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import { cn } from "@/lib/utils";

const TILE =
  "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40";

type IsinFieldMarkProps = {
  isin: string;
  symbol?: string | null;
  name?: string | null;
  wkn?: string | null;
  pricingTicker?: string | null;
};

/**
 * Trailing confirmation for a published ISIN. The logo is the mark.
 * A miss keeps the letter tile and one muted check. A placeholder shows nothing.
 */
export function IsinFieldMark({
  isin,
  symbol,
  name,
  wkn,
  pricingTicker,
}: IsinFieldMarkProps) {
  const published = parsePublishedIsin(isin);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [shownSrc, setShownSrc] = useState<string | null>(null);
  if (!published) return null;

  const holding = {
    symbol: symbol?.trim() || published,
    name,
    isin: published,
    instrumentIsin: published,
    wkn,
    pricingTicker,
  };
  const mark = resolveHoldingLogo(holding);
  const src = holdingLogoSrc(mark);
  const showImage = src != null && failedSrc !== src;
  const letters = holdingLogoLetters(holding);

  return (
    <span className="relative inline-flex" aria-hidden>
      {showImage ? (
        <span className={cn(TILE, "bg-white")}>
          {/* biome-ignore lint/performance/noImgElement: same-origin logo bytes */}
          <img // eslint-disable-line @next/next/no-img-element -- same-origin /api/logos bytes
            src={src}
            alt=""
            width={HOLDING_LOGO_BOX_PX}
            height={HOLDING_LOGO_BOX_PX}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={cn(
              "size-8 object-contain transition-opacity duration-captain-whisper motion-reduce:transition-none",
              shownSrc === src ? "opacity-100" : "opacity-0",
            )}
            onLoad={() => setShownSrc(src)}
            onError={() => setFailedSrc(src)}
          />
        </span>
      ) : (
        <span
          className={cn(
            TILE,
            "bg-muted/50 text-[13px] font-medium tracking-tight text-muted-foreground",
          )}
        >
          {letters}
          <Check
            className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-background text-muted-foreground"
            strokeWidth={2.5}
          />
        </span>
      )}
    </span>
  );
}
