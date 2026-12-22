import { cn } from "@/lib/utils";

/**
 * Calm account filter chips — mirrors Fleet toolbar + captain-account-card--light.
 * Inactive chips recede; active chips get a hairline gold edge (not a glow).
 */
export function accountFilterChipClass(active: boolean, extra?: string) {
  return cn(
    "captain-premium-chip captain-filter-chip fleet-account-chip captain-focus-ring shrink-0 rounded-full border font-medium transition-[background-color,border-color,color,opacity] duration-150",
    !active && [
      "!border-transparent",
      "!bg-transparent",
      "text-foreground/70",
      "hover:text-foreground",
      "hover:!border-[color-mix(in_srgb,var(--border)_35%,transparent)]",
      "hover:!bg-[color-mix(in_srgb,var(--foreground)_1.5%,var(--background))]",
    ],
    active && [
      "!border-[color-mix(in_srgb,var(--captain-gold)_28%,var(--border))]",
      "!bg-[color-mix(in_srgb,var(--captain-gold)_5%,var(--background))]",
      "shadow-[0_0_0_1px_color-mix(in_srgb,var(--captain-gold)_12%,transparent)]",
      "text-foreground",
    ],
    extra,
  );
}

export function accountFilterChipCountClass(active: boolean) {
  return cn(
    "font-mono tabular-nums",
    active ? "text-muted-foreground" : "text-muted-foreground/70",
  );
}

export const ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS =
  "captain-scroll-hint -mx-1 flex min-w-0 gap-1.5 overflow-x-auto border-0 p-0 px-1 pb-0.5 md:flex-wrap md:overflow-visible";
