/**
 * Pure toast policy for Westara — durations, ids, and defaults.
 * Visual surface lives in globals.css + components/ui/sonner.tsx.
 *
 * Mobile must be readable and holdable: quiet kinds get a reading budget,
 * errors persist until dismissed, close + action targets follow the 44 px floor.
 */

/** Sonner skips auto-close when duration is Infinity. */
export const CAPTAIN_TOAST_PERSIST = Infinity;

export const CAPTAIN_TOAST_DURATION_MS = {
  /** Routine confirmations (save when no undo bar). */
  success: 5_000,
  /** Neutral acknowledgments (signal outcomes, soft status). */
  message: 6_500,
  info: 6_500,
  /** Partial refresh, non-fatal issues. Close + 10s; tap holds the timer. */
  warning: 10_000,
  /** Errors with optional action / support ref — persist until dismissed. */
  error: CAPTAIN_TOAST_PERSIST,
  /** Undo / redo strip (actionable). */
  undo: 12_000,
  /** Bridge signal / retention acks. */
  bridgeAck: 7_000,
  /** Sticky-ish alerts from cron. */
  alert: 12_000,
} as const;

export type CaptainToastDurationKind = keyof typeof CAPTAIN_TOAST_DURATION_MS;

/** Sonner list node — only in the DOM while a toast is showing. */
export const CAPTAIN_TOASTER_LIST_SELECTOR =
  "[data-sonner-toaster].captain-toaster";

/** Set while a coarse-pointer tap is holding the auto-close timer. */
export const CAPTAIN_TOAST_HELD_ATTR = "data-captain-toast-held";

type ClosestLike = {
  nodeType?: number;
  parentElement?: ClosestLike | null;
  closest?: (selector: string) => HTMLElement | null;
};

/** Sonner's own close button and the undo strip's buttons (Undo, Redo, close). */
export const CAPTAIN_TOAST_CONTROL_SELECTOR =
  "[data-close-button], .captain-undo-toast-btn";

/**
 * Sonner starts a swipe (pointer capture) on the toast `<li>` for any pointerdown
 * not on a `BUTTON` element — an icon inside a button counts. While a toast
 * slides in, that swallows the click. Stop the pointerdown for a control and
 * its icon so it never reaches the `<li>`; the rest of the toast still swipes.
 */
export function captainToastInstallControlGuard(doc: Document): () => void {
  const onPointerDown = (event: Event) => {
    const node = event.target as ClosestLike | null;
    if (node == null || typeof node.closest !== "function") return;
    if (node.closest(CAPTAIN_TOAST_CONTROL_SELECTOR)) event.stopPropagation();
  };
  doc.addEventListener("pointerdown", onPointerDown, true);
  return () => doc.removeEventListener("pointerdown", onPointerDown, true);
}

/** TEXT_NODE (3) has no `closest` — walk to the parent element. */
export function captainToastListFromEventTarget(
  target: EventTarget | null,
): HTMLElement | null {
  if (target == null || typeof target !== "object") return null;
  const node = target as ClosestLike;
  const host: ClosestLike | null | undefined =
    typeof node.closest === "function"
      ? node
      : node.nodeType === 3
        ? node.parentElement
        : null;
  if (!host || typeof host.closest !== "function") return null;
  return host.closest(CAPTAIN_TOASTER_LIST_SELECTOR);
}

/**
 * iOS fires a compatibility mouseleave/mouseout after pointerup. Swallow it
 * while we own the hold so Sonner does not unpause the timer.
 */
export function captainToastShouldSwallowLeave(args: {
  held: boolean;
  list: { contains: (node: Node) => boolean } | null;
  target: EventTarget | null;
}): boolean {
  if (!args.held || args.list == null || args.target == null) return false;
  if (typeof (args.target as Node).nodeType !== "number") return false;
  return args.list.contains(args.target as Node);
}

/** Stable Sonner ids so re-pushes replace instead of stacking. */
export const CAPTAIN_TOAST_ID = {
  undo: "captain-undo",
  /** „Noch nichts gespeichert“ over a bank file that waits for its save. */
  bankImportUnsaved: "captain-bank-import-unsaved",
} as const;

/** Max concurrent toasts in the viewport. */
export const CAPTAIN_TOAST_VISIBLE = 2;

/** Gap between stacked toasts (px). */
export const CAPTAIN_TOAST_GAP_PX = 10;

/** Desktop/mobile edge inset (px) for side offsets. */
export const CAPTAIN_TOAST_OFFSET_PX = 16;

export const CAPTAIN_TOAST_BANNER_HEIGHT_VAR = "--captain-toast-banner-height";
export const CAPTAIN_TOAST_SHEET_TOP_VAR = "--captain-toast-sheet-top";

/** Top offset clearing banners above the app header, the header and its safe area. */
export const CAPTAIN_TOAST_TOP_OFFSET =
  "calc(var(--captain-shell-header-height, 4rem) + var(--captain-toast-banner-height, 0px) + env(safe-area-inset-top, 0px) + var(--captain-ios-header-feather, 0px) + 0.75rem)";

/** Phone: also clear the grab handle of an open sheet when the toast meets it. */
export const CAPTAIN_TOAST_MOBILE_TOP_OFFSET = `max(${CAPTAIN_TOAST_TOP_OFFSET}, var(--captain-toast-sheet-top, 0px))`;

/** Combined height of the banners rendered above the app header. */
export function captainToastBannerHeight(root: ParentNode): number {
  let height = 0;
  for (const banner of root.querySelectorAll<HTMLElement>(
    "[data-captain-toast-banner]",
  )) {
    height += banner.getBoundingClientRect().height;
  }
  return Math.ceil(height);
}

/**
 * Position just below an open phone sheet's grab handle, or 0 when the default
 * top position already clears every handle. Uses layout sizes so a sheet that
 * is still sliding in does not move the toast down with it.
 */
export function captainToastSheetTop(
  root: ParentNode,
  bannerHeight: number,
): number {
  const header = root.querySelector<HTMLElement>("header.captain-bar");
  let defaultTop: number;
  if (header) {
    const rect = header.getBoundingClientRect();
    defaultTop = Math.max(rect.bottom, bannerHeight + rect.height) + 12;
  } else {
    defaultTop = bannerHeight + 64 + 12;
  }
  let stackHeight = 0;
  for (const toast of root.querySelectorAll<HTMLElement>(
    "[data-sonner-toaster].captain-toaster [data-sonner-toast]:not([data-removed='true'])",
  )) {
    stackHeight += toast.getBoundingClientRect().height + 10;
  }
  const defaultBottom = defaultTop + (stackHeight > 0 ? stackHeight - 10 : 80);

  let result = 0;
  for (const sheet of root.querySelectorAll<HTMLElement>(
    "[data-slot='sheet-content']:not([data-ending-style])",
  )) {
    const handle = sheet.querySelector<HTMLElement>(
      ":scope > .captain-sheet-grabber",
    );
    if (!handle) continue;
    const handleRect = handle.getBoundingClientRect();
    if (handleRect.height === 0) continue;
    const rect = sheet.getBoundingClientRect();
    const style = window.getComputedStyle(sheet);
    let top = rect.top;
    if (style.position === "fixed") {
      if (sheet.dataset.side === "bottom" && style.bottom !== "auto") {
        const bottom = Number.parseFloat(style.bottom);
        if (Number.isFinite(bottom)) {
          top =
            document.documentElement.clientHeight - bottom - sheet.offsetHeight;
        }
      } else if (style.top !== "auto") {
        const fixedTop = Number.parseFloat(style.top);
        if (Number.isFinite(fixedTop)) top = fixedTop;
      }
    }
    const handleBottom = top + (handleRect.bottom - rect.top);
    if (handleBottom > defaultTop && top < defaultBottom) {
      result = Math.max(result, Math.ceil(handleBottom + 8));
    }
  }
  return result;
}

export type CaptainToastCloseKind =
  | "success"
  | "message"
  | "info"
  | "warning"
  | "error"
  | "loading"
  | "undo";

/**
 * Whether the close (X) control should show for a toast type.
 * Quiet success auto-dismisses; anything the user must read or tap is dismissible.
 */
export function captainToastCloseButtonForType(
  type: CaptainToastCloseKind,
): boolean {
  return (
    type === "error" ||
    type === "warning" ||
    type === "undo" ||
    type === "message" ||
    type === "info"
  );
}

/** Close whenever the toast has an action, even on quiet success. */
export function captainToastCloseButton(options: {
  type: CaptainToastCloseKind;
  hasAction?: boolean;
}): boolean {
  return (
    Boolean(options.hasAction) || captainToastCloseButtonForType(options.type)
  );
}
