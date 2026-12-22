import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type CaptainPageChromeWhisperProps = {
  /** `div` when stacking more than one chrome line (e.g. Prices + Holen). */
  as?: "p" | "span" | "div";
  className?: string;
  children: ReactNode;
  role?: string;
  "aria-label"?: string;
  title?: string;
};

/**
 * H1 as-of / Holen line. Children should be `CaptainPageChromeWhisperSeg`
 * so mobile wrap happens at ` · `, not inside holder names.
 */
export function CaptainPageChromeWhisper({
  as: Tag = "p",
  className,
  children,
  ...rest
}: CaptainPageChromeWhisperProps) {
  return (
    <Tag
      className={cn(
        "captain-page-chrome-whisper captain-type-chrome m-0 min-w-0 max-w-full font-mono tracking-tight text-muted-foreground/65",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function CaptainPageChromeWhisperSeg({
  children,
  sepAfter = false,
  wrapInside = false,
}: {
  children: ReactNode;
  sepAfter?: boolean;
  /** Long bank legal names may wrap at spaces; holder names stay nowrap. */
  wrapInside?: boolean;
}) {
  return (
    <span
      className={cn(
        "captain-page-chrome-whisper__seg",
        wrapInside && "captain-page-chrome-whisper__seg--wrap",
      )}
    >
      {children}
      {sepAfter ? (
        <span className="captain-page-chrome-whisper__dot" aria-hidden="true">
          {" \u00b7 "}
        </span>
      ) : null}
    </span>
  );
}
