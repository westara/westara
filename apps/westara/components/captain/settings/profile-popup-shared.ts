/** Shared Profile popup language — trigger + portaled menu (language, currency). */

export const PROFILE_POPUP_TRIGGER_CLASS =
  "captain-select captain-touch captain-focus-ring inline-flex h-10 min-h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm data-open:bg-card data-popup-open:bg-card";

export const PROFILE_POPUP_CONTENT_CLASS =
  "min-w-[10.5rem] p-1 duration-[var(--duration-captain-whisper,180ms)] ease-[var(--ease-captain-calm,ease)] motion-reduce:animate-none motion-reduce:transition-none motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none";

export const PROFILE_POPUP_ITEM_CLASS =
  "min-h-11 gap-2 rounded-md sm:min-h-10 active:bg-muted/70 data-checked:font-medium [&_[data-slot=dropdown-menu-radio-item-indicator]_svg]:text-[var(--captain-gold-dim)]";
