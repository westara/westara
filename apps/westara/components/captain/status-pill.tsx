import {
  CAPTAIN_STATUS_DOT_BASE,
  CAPTAIN_STATUS_PILL_BASE,
  CAPTAIN_STATUS_PILL_COMPACT,
  type CaptainStatusTone,
  captainStatusDotClass,
  captainStatusPillToneClass,
} from "@/lib/captain/core/status-pill-shared";
import { cn } from "@/lib/utils";

export type { CaptainStatusTone };

type CaptainStatusDotProps = {
  tone: CaptainStatusTone;
  className?: string;
};

/**
 * Solid status indicator — default `size-1.5` emerald/amber/red/muted.
 * Use alone next to titles, or inside {@link CaptainStatusPill}.
 */
export function CaptainStatusDot({ tone, className }: CaptainStatusDotProps) {
  return (
    <span
      className={cn(
        CAPTAIN_STATUS_DOT_BASE,
        captainStatusDotClass(tone),
        className,
      )}
      aria-hidden
    />
  );
}

type CaptainStatusPillProps = {
  tone: CaptainStatusTone;
  label: string;
  className?: string;
  /** Tighter chip for table rows. */
  compact?: boolean;
  /** Optional accessible name when label is short (e.g. "OK"). */
  "aria-label"?: string;
  title?: string;
};

/**
 * Durable config/connection status: quiet pill + leading solid status dot.
 * Not for bar-refresh flash or live-market Radio badges.
 */
export function CaptainStatusPill({
  tone,
  label,
  className,
  compact = false,
  "aria-label": ariaLabel,
  title,
}: CaptainStatusPillProps) {
  return (
    <span
      role="status"
      className={cn(
        compact ? CAPTAIN_STATUS_PILL_COMPACT : CAPTAIN_STATUS_PILL_BASE,
        captainStatusPillToneClass(tone),
        className,
      )}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
    >
      <CaptainStatusDot tone={tone} />
      {label}
    </span>
  );
}
