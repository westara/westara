/** Shared 40px toolbar rhythm — search, filters, overflow, primary actions. */

export const CAPTAIN_TOOLBAR_CONTROL_CLASS = "h-10 min-h-10";

export const CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card/40 text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40";

export const CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS =
  "inline-flex h-10 min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card/40 px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40";

export const CAPTAIN_TOOLBAR_GHOST_BUTTON_CLASS =
  "inline-flex h-10 min-h-10 shrink-0 items-center px-3 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40";

/**
 * Quiet search field: no fill of its own, faint border, dim placeholder, so a
 * list's filter row never outweighs the list. The border firms on hover and
 * the gold focus ring from `.captain-input` still marks where you type.
 * `dark:bg-transparent` beats the Input component's own dark fill.
 */
export const CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS =
  "captain-input h-10 min-h-10 w-full border-border/45 bg-transparent pl-9 dark:bg-transparent shadow-none placeholder:text-muted-foreground/45 hover:border-border/75";

/** Disable mobile/browser autocorrect on filter and lookup fields. */
export const CAPTAIN_SEARCH_INPUT_PROPS = {
  autoComplete: "off" as const,
  spellCheck: false,
  autoCorrect: "off" as const,
  autoCapitalize: "off" as const,
};
