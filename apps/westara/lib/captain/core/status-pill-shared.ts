/**
 * Captain status tone tokens — solid dots + quiet pills for durable state
 * (connected, set, OK). Not for ephemeral chrome (bar refresh flash).
 */

export type CaptainStatusTone = "ok" | "warn" | "error" | "idle" | "muted";

/** Solid status-dot fill (pair with CAPTAIN_STATUS_DOT_BASE). */
export function captainStatusDotClass(tone: CaptainStatusTone): string {
  switch (tone) {
    case "ok":
      return "bg-emerald-500";
    case "warn":
      return "bg-amber-500";
    case "error":
      return "bg-red-500";
    case "idle":
      return "bg-muted-foreground/40";
    case "muted":
      return "bg-muted-foreground/25";
  }
}

/** Glyph fill when the status mark is an icon (no extra status dot). */
export function captainStatusIconClass(tone: CaptainStatusTone): string {
  switch (tone) {
    case "ok":
      return "text-emerald-600 dark:text-emerald-400";
    case "warn":
      return "text-amber-600 dark:text-amber-400";
    case "error":
      return "text-red-600 dark:text-red-400";
    case "idle":
      return "text-muted-foreground/70";
    case "muted":
      return "text-muted-foreground/50";
  }
}

/** Pill shell colors (border / wash / text). */
export function captainStatusPillToneClass(tone: CaptainStatusTone): string {
  switch (tone) {
    case "ok":
      return "border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300";
    case "warn":
      return "border-amber-500/30 bg-amber-500/[0.07] text-amber-800 dark:text-amber-200";
    case "error":
      return "border-red-500/30 bg-red-500/[0.07] text-red-700 dark:text-red-300";
    case "idle":
      return "border-border/60 bg-muted/20 text-muted-foreground";
    case "muted":
      return "border-border/50 bg-muted/15 text-muted-foreground";
  }
}

/** Default pill chrome — use with captainStatusPillToneClass. */
export const CAPTAIN_STATUS_PILL_BASE =
  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium";

/** Compact table/chip density. */
export const CAPTAIN_STATUS_PILL_COMPACT =
  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[10px] font-medium leading-4";

/**
 * Sheet identity status. Own row under the title, phone meta floor (13px).
 * Never the compact chip, and never in the title row beside the close well.
 */
export const CAPTAIN_STATUS_PILL_SHEET =
  "w-fit max-w-full shrink-0 whitespace-nowrap px-2.5 py-1 text-[0.8125rem] font-medium leading-5";

/** Default status-dot size (product + ops). Override via className only when needed. */
export const CAPTAIN_STATUS_DOT_BASE = "size-1.5 shrink-0 rounded-full";
