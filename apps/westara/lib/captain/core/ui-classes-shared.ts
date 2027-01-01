/** Shared Tailwind class strings — captain design system tokens. */

export const CAPTAIN_STATUS_POSITIVE =
  "captain-status-positive border-[var(--captain-positive-border)] bg-[var(--captain-positive-bg)] text-[var(--captain-positive)]";

export const CAPTAIN_STATUS_POSITIVE_TEXT = "captain-status-positive-text";

export const CAPTAIN_STATUS_NEGATIVE =
  "border-[var(--captain-crimson)]/50 bg-[var(--captain-crimson)]/10 text-[var(--captain-crimson)]";

export const CAPTAIN_STATUS_NEUTRAL =
  "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/10 text-[var(--captain-gold)]";

/** Shared empty card — Positionen / Verlauf / Berichte / Haushalt. */
export const CAPTAIN_EMPTY_PANEL_CLASS =
  "fleet-stagger rounded-xl border border-dashed border-[var(--captain-gold)]/25 bg-card/30 px-6 py-10 text-center";

/** Empty title — 16px phones / 14px sm+. Do not add `text-xs`. */
export const CAPTAIN_EMPTY_TITLE_CLASS =
  "text-base font-semibold tracking-tight text-foreground sm:text-sm sm:font-medium";

export const CAPTAIN_EMPTY_DESCRIPTION_CLASS =
  "mx-auto mt-1.5 max-w-md text-[0.9375rem] leading-relaxed text-muted-foreground sm:text-sm";

export const CAPTAIN_EMPTY_ACTIONS_CLASS =
  "mt-5 flex w-full flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap sm:items-center";

/** Empty-state primary CTA — gold Import (same as Positionen). */
export const CAPTAIN_EMPTY_BTN_GOLD =
  "captain-touch h-11 min-h-11 w-full gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:w-auto";

/** Empty-state secondary CTA — outline. */
export const CAPTAIN_EMPTY_BTN_OUTLINE =
  "captain-touch h-11 min-h-11 w-full gap-1.5 sm:w-auto";

/**
 * Product text action (Connect a different login, disclosure titles).
 * Gold-dim + medium weight — not muted info. Hover underline; focus ring.
 */
export const CAPTAIN_ACTION_LINK_CLASS =
  "captain-touch captain-focus-ring inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 transition-colors duration-captain-whisper ease-captain-calm hover:text-[var(--captain-gold)] hover:underline active:text-[var(--captain-gold)]";

/** Empty-state tertiary — quiet text, not a third button. */
export const CAPTAIN_EMPTY_LINK_CLASS =
  "captain-touch captain-focus-ring inline-flex min-h-11 items-center justify-center text-sm text-foreground/70 underline-offset-2 hover:text-foreground hover:underline";

/** Selected filter chip — gold wash, foreground type (readable on cream). */
export const CAPTAIN_FILTER_CHIP_ACTIVE_CLASS =
  "bg-[var(--captain-gold)]/20 text-foreground ring-1 ring-inset ring-[var(--captain-gold)]/45";

export const CAPTAIN_FILTER_CHIP_IDLE_CLASS =
  "text-foreground/70 hover:bg-muted/60 hover:text-foreground";

export const CAPTAIN_EMPTY_CALM_CLASS =
  "captain-empty-calm text-center text-sm text-muted-foreground";

export const CAPTAIN_EMPTY_ICON_CLASS =
  "mx-auto flex size-10 items-center justify-center rounded-lg border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/10";

/** Confirm / alert actions — 44 px on phones, 40 px desktop. */
export const CAPTAIN_DIALOG_ACTION_CLASS =
  "captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10 sm:w-auto";

/**
 * Connection-sheet identity. The close well is absolute (`top-3 right-3`,
 * 44px on a phone, 40px from `md`). This inset keeps the title and status
 * clear of it: 12px offset + control + 12px gap.
 */
export const CAPTAIN_CONNECTION_SHEET_HEADER =
  "shrink-0 gap-2 border-b border-border/30 px-5 pt-7 pb-4 pr-[4.75rem] text-left md:gap-1.5 md:px-6 md:py-5 md:pr-16";

/**
 * Page-header action: quiet outline "+ Label" pill, icon only on phones.
 * Spend, Rules, Activity, Contracts and Savings goals share it; ⋮ sits after.
 */
export const CAPTAIN_HEADER_ACTION_CLASS =
  "captain-quiet-outline captain-touch h-11 min-h-11 gap-1.5 px-3 sm:h-10 sm:min-h-10";

/** A choice that can wait: plain meta text with a full touch height. */
export const CAPTAIN_QUIET_LINK =
  "captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";
