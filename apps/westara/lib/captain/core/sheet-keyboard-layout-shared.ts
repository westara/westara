/**
 * Content-sized bottom sheets (Buchung bearbeiten, plan cell, …).
 * Lift above the soft keyboard without forcing a fill-height panel.
 */

export const SHEET_KEYBOARD_OPEN_OVERLAP_PX = 24;
export const SHEET_KEYBOARD_OPEN_HEIGHT_RATIO = 0.66;

export type SheetKeyboardVisualViewport = {
  height: number;
  offsetTop: number;
};

export type MobileFormSheetKeyboardLayout = {
  /** Layout-viewport gap under the visual viewport (keyboard / URL bar). */
  bottomPx: number;
  /** Cap sheet height to the visual viewport while the keyboard is open. */
  maxHeightPx: number | null;
};

const CLOSED: MobileFormSheetKeyboardLayout = {
  bottomPx: 0,
  maxHeightPx: null,
};

export function isMobileSheetKeyboardOpen(args: {
  innerHeight: number;
  visualViewport: SheetKeyboardVisualViewport | null | undefined;
}): boolean {
  const inner = args.innerHeight > 0 ? args.innerHeight : 0;
  const vv = args.visualViewport;
  if (!vv || !(vv.height > 0) || !(inner > 0)) return false;
  const overlap = inner - vv.offsetTop - vv.height;
  if (overlap > SHEET_KEYBOARD_OPEN_OVERLAP_PX) return true;
  return vv.height < inner * SHEET_KEYBOARD_OPEN_HEIGHT_RATIO;
}

/**
 * When the keyboard is closed, CSS owns height (`max-content` / 92dvh).
 * When it is open, lift `bottom` by the overlap and cap `maxHeight` to the
 * visual viewport so sticky footer actions stay on screen.
 */
export function measureMobileFormSheetKeyboardLayout(args: {
  innerHeight: number;
  visualViewport: SheetKeyboardVisualViewport | null | undefined;
}): MobileFormSheetKeyboardLayout {
  const inner = args.innerHeight > 0 ? args.innerHeight : 0;
  const vv = args.visualViewport;
  if (!vv || !(vv.height > 0)) return CLOSED;
  if (!isMobileSheetKeyboardOpen({ innerHeight: inner, visualViewport: vv })) {
    return CLOSED;
  }

  const bottomPx = Math.max(0, Math.round(inner - vv.offsetTop - vv.height));
  return {
    bottomPx,
    maxHeightPx: Math.max(200, Math.round(vv.height)),
  };
}
