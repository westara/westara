"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * Worldwide Bitcoin mark (orange disc, white B). Chain bars sit on the disc
 * in the same white: one bar is SHA-256, two separated bars are Blake2b.
 * The B itself stays unmarked. Drawn at 32px so the bars can be counted.
 */
const BITCOIN_MARK =
  "M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.53-2.12-1.32-.33-.54 2.153c-.285-.065-.565-.13-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-.735 2.94c.048.012.108.03.175.057l-.183-.045-1.03 4.116c-.078.193-.275.482-.72.373.016.023-.96-.24-.96-.24l-.66 1.51 1.71.426c.318.08.63.16.936.235l-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.14 1.32.33.54-2.19c2.24.427 3.93.254 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zM14.5 16.1c-.404 1.64-3.157.754-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.15c-.37 1.49-2.66.73-3.405.55l.654-2.64c.744.186 3.137.53 2.75 2.084v.006z";

/** Same length. The pair is split by a gap equal to the bar. */
const CHAIN_BAR = { x: 16.9, width: 3.1, height: 1.2, rx: 0.6 } as const;
const CHAIN_PAIR_TOP = 16.85;
const CHAIN_PAIR_GAP = 1.2;

export function BitcoinChainMark({
  lines,
  label,
  className,
}: {
  lines: 1 | 2;
  /** Accessible name. The row title usually already names the coin. */
  label?: string;
  className?: string;
}) {
  const name = label ?? (lines === 1 ? "Bitcoin, SHA-256" : "Bitcoin, Blake2b");
  const clipId = `btc-chain-${useId().replaceAll(":", "")}`;
  const singleY = CHAIN_PAIR_TOP + (CHAIN_BAR.height + CHAIN_PAIR_GAP) / 2;
  const secondY = CHAIN_PAIR_TOP + CHAIN_BAR.height + CHAIN_PAIR_GAP;
  return (
    <span className={cn("inline-flex size-8 shrink-0", className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-8" role="img" aria-label={name}>
        <title>{name}</title>
        <defs>
          <clipPath id={clipId}>
            <circle cx="12" cy="12" r="11.35" />
          </clipPath>
        </defs>
        <circle cx="12" cy="12" r="12" fill="#fff" />
        <path fill="var(--captain-btc)" fillRule="evenodd" d={BITCOIN_MARK} />
        <g clipPath={`url(#${clipId})`} fill="#fff">
          <rect
            x={CHAIN_BAR.x}
            y={lines === 2 ? CHAIN_PAIR_TOP : singleY}
            width={CHAIN_BAR.width}
            height={CHAIN_BAR.height}
            rx={CHAIN_BAR.rx}
          />
          {lines === 2 ? (
            <rect
              x={CHAIN_BAR.x}
              y={secondY}
              width={CHAIN_BAR.width}
              height={CHAIN_BAR.height}
              rx={CHAIN_BAR.rx}
            />
          ) : null}
        </g>
      </svg>
    </span>
  );
}
