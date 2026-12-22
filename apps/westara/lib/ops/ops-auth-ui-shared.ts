/**
 * Presentation tokens for Captain Ops auth gates (`/ops/login`, `/ops/mfa`).
 * Ops palette + conversion hierarchy: one brass primary, quiet secondaries.
 */

import { cn } from "@/lib/utils";

/** Auth card shell on ops palette (overrides default Card ring). */
export const OPS_AUTH_CARD_CLASS =
  "captain-whisper-enter w-full max-w-md border border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-[var(--shadow-soft)] ring-1 ring-[var(--ops-border)]";

/** Card header — slightly more air than default Card. */
export const OPS_AUTH_CARD_HEADER_CLASS = "gap-1.5 px-5 pt-1 sm:px-6";

/** Card body padding aligned with header. */
export const OPS_AUTH_CARD_CONTENT_CLASS = "space-y-5 px-5 pb-1 sm:px-6";

/** Title on ops auth cards. */
export const OPS_AUTH_TITLE_CLASS = "text-lg text-[var(--ops-fg)]";

/** Description / subtitle. */
export const OPS_AUTH_DESCRIPTION_CLASS = "text-pretty text-[var(--ops-muted)]";

/** Collapsed advanced MFA actions (regenerate / disable). */
export const OPS_AUTH_DETAILS_CLASS =
  "ops-auth-details group border-t border-[var(--ops-border)] pt-3";

export const OPS_AUTH_SUMMARY_CLASS =
  "captain-touch cursor-pointer list-none text-sm text-[var(--ops-muted)] transition-colors duration-captain-whisper ease-captain-calm marker:content-none hover:text-[var(--ops-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ops-accent)]/40 [&::-webkit-details-marker]:hidden";

/**
 * Full-width control height: 44 px mobile / 40 px desktop
 * (auth gate floor — same rhythm as product conversion forms).
 */
export const OPS_AUTH_CONTROL_HEIGHT_CLASS =
  "h-11 min-h-11 captain-touch sm:h-10 sm:min-h-10";

/** Brass primary CTA on `.ops-surface`. */
export const OPS_AUTH_PRIMARY_CLASS = cn(
  "ops-primary-action w-full justify-center text-sm font-medium",
  OPS_AUTH_CONTROL_HEIGHT_CLASS,
);

/** Quiet outline secondary (rare account actions). */
export const OPS_AUTH_OUTLINE_CLASS = cn(
  "w-full justify-center border-[var(--ops-border)] bg-transparent text-[var(--ops-fg)]",
  "hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]",
  OPS_AUTH_CONTROL_HEIGHT_CLASS,
);

/** Destructive-leaning outline (Disable MFA). */
export const OPS_AUTH_DESTRUCTIVE_OUTLINE_CLASS = cn(
  "w-full justify-center border-[var(--ops-border)] bg-transparent",
  "text-[var(--ops-muted)] hover:border-[var(--ops-destructive)]/40",
  "hover:bg-[var(--ops-hover)] hover:text-[var(--ops-destructive)]",
  OPS_AUTH_CONTROL_HEIGHT_CLASS,
);

/**
 * Field labels — meta floor on phones.
 * `block` + tight leading so space under the label is only the field stack gap
 * (not extra inline line-box air).
 */
export const OPS_AUTH_LABEL_CLASS =
  "block captain-type-meta leading-none text-[var(--ops-muted)]";

/**
 * Label → control stack.
 * 6 px (`gap-1.5`) — tighter than form section gaps so the OTP field reads as one unit.
 */
export const OPS_AUTH_FIELD_CLASS = "flex flex-col gap-1.5";

/** OTP / recovery inputs. */
export const OPS_AUTH_INPUT_CLASS = cn(
  "captain-focus-ring border-[var(--ops-border)] bg-[var(--ops-bg)] text-[var(--ops-fg)]",
  "placeholder:text-[var(--ops-muted)]",
  OPS_AUTH_CONTROL_HEIGHT_CLASS,
  "px-3 text-base sm:text-sm",
);

/** Mono OTP code field. */
export const OPS_AUTH_OTP_INPUT_CLASS = cn(
  OPS_AUTH_INPUT_CLASS,
  "font-mono text-center text-lg tracking-[0.35em] tabular-nums sm:text-base",
);

/** Centered secondary text action under primary. */
export const OPS_AUTH_TEXT_LINK_CLASS = cn(
  "captain-touch inline-flex items-center justify-center rounded-md px-1 py-1",
  "text-sm text-[var(--ops-muted)] underline-offset-2",
  "transition-colors duration-captain-whisper ease-captain-calm",
  "hover:text-[var(--ops-fg)] hover:underline",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ops-accent)]/40",
);

/** Footer exit / back link. */
export const OPS_AUTH_EXIT_LINK_CLASS = cn(
  "captain-touch text-sm text-[var(--ops-muted)] underline-offset-2",
  "transition-colors duration-captain-whisper ease-captain-calm",
  "hover:text-[var(--ops-fg)] hover:underline",
);

/** Inset mono block for recovery codes. */
export const OPS_AUTH_CODE_LIST_CLASS =
  "grid grid-cols-1 gap-1.5 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)] p-3 font-mono text-sm tabular-nums sm:grid-cols-2 sm:gap-x-4";
