"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BitcoinChainMark } from "@/components/captain/holdings/bitcoin-chain-mark";
import {
  HOLDING_LOGO_BOX_PX,
  type HoldingLogoInput,
  holdingLogoLetters,
  holdingLogoSrc,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import { cn } from "@/lib/utils";

const BOX =
  "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40";

type HoldingLogoProps = {
  holding: HoldingLogoInput;
  className?: string;
};

/**
 * One position mark. An ISIN or a non-Bitcoin coin loads from /api/logos.
 * Bitcoin and XBT* use the same rounded tile; the disc is scaled so the
 * orange fills it. The box stays 32px so a miss does not shift the row.
 */
export function HoldingLogo({ holding, className }: HoldingLogoProps) {
  const mark = resolveHoldingLogo(holding);
  const letters = holdingLogoLetters(holding);
  const src = holdingLogoSrc(mark);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src != null && failedSrc !== src;
  const label = holding.name?.trim() || holding.symbol;

  if (mark.kind === "none") return null;

  if (mark.kind === "bitcoin") {
    return (
      <span
        className={cn(BOX, "bg-[var(--captain-btc)]", className)}
        title={label}
        aria-hidden
      >
        <BitcoinChainMark
          lines={mark.lines}
          label={label}
          className="scale-[1.3]"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        BOX,
        showImage
          ? "bg-white"
          : "bg-muted/50 text-[13px] font-medium tracking-tight text-muted-foreground",
        className,
      )}
      title={label}
      aria-hidden
    >
      {showImage ? (
        // biome-ignore lint/performance/noImgElement: same-origin logo bytes, not the image optimizer
        <img // eslint-disable-line @next/next/no-img-element -- same-origin /api/logos bytes, not the optimizer
          src={src}
          alt=""
          width={HOLDING_LOGO_BOX_PX}
          height={HOLDING_LOGO_BOX_PX}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-8 object-contain"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        letters
      )}
    </span>
  );
}

/** Quiet credit. Shown when a row can load a Logo.dev mark. */
export function HoldingLogoCredit({ show }: { show: boolean }) {
  const t = useTranslations("fleet");
  const tNewTab = useTranslations("auth.site");
  if (!show) return null;
  return (
    <p className="captain-type-chrome">
      <a
        href="https://logo.dev"
        rel="noopener noreferrer"
        target="_blank"
        className="captain-focus-ring rounded-sm underline-offset-2 hover:underline"
      >
        {t("logoCredit")}
        <span className="sr-only"> ({tNewTab("legalLinksNewTabHint")})</span>
      </a>
    </p>
  );
}
