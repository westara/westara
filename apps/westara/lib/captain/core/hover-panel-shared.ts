/**
 * Captain hover chrome — two jobs, not topic skins.
 * `label` = name a control (inverted chip). `panel` = explain a number/state
 * (elevated surface, stable in light + dark). Charts stay ChartTooltip.
 */

export const CAPTAIN_TOOLTIP_VARIANTS = ["label", "panel"] as const;
export type CaptainTooltipVariant = (typeof CAPTAIN_TOOLTIP_VARIANTS)[number];

/** Shared motion for both tooltip variants. */
export const CAPTAIN_TOOLTIP_MOTION_CLASS =
  "origin-(--transform-origin) data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95";

/** One-line inverted chrome — Search, Istwerte holen, Setup n/m. */
export const CAPTAIN_TOOLTIP_LABEL_CLASS =
  "z-50 inline-flex w-fit max-w-xs items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium leading-snug text-background has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm";

/**
 * Theme-stable stacked panel — FX, last price, definitions, multi-line help.
 * Prefer `TooltipContent variant="panel"` over passing this class by hand.
 */
export const CAPTAIN_HOVER_PANEL_CLASS =
  "z-50 flex w-max max-w-[16rem] flex-col items-stretch gap-1 rounded-md border border-border/60 bg-[var(--surface-elevated)] px-3 py-2 text-left text-xs leading-snug text-foreground shadow-md ring-1 ring-black/[0.04] dark:ring-white/[0.06]";
