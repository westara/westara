"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

const APP_HEIGHT_VAR = "--captain-app-height";
const SHELL_ATTR = "data-captain-shell";
/** Installed / fullscreen display. The tab inset floor is CSS, not this flag. */
const STANDALONE_ATTR = "data-captain-standalone";
/**
 * iPhone webview where the home indicator overlays the layout (PWA, Simulator
 * hub, collapsed Safari). Flattens viewport-edge frost. The 42px tab spacer
 * is CSS on every iPhone portrait and does not wait for this flag.
 */
const IOS_HOME_OVERLAY_ATTR = "data-captain-ios-home-overlay";
const IOS_PHONE_UA_RE = /iPhone|iPod/;

/**
 * iPhone PWA / Simulator overlay is ~34–70pt short of `screen`. In-browser
 * Safari chrome is ~80–110pt (collapsed URL bar can land in 70–90). Marks
 * the overlay for frost flattening only — the tab spacer is not gated here.
 */
export const IOS_HOME_OVERLAY_MAX_GAP_PX = 70;
/** In-browser Safari toolbar band — never treat this as overlay. */
export const IOS_SAFARI_BOTTOM_CHROME_GAP_PX = 80;

/** True for iPhone / iPod including Simulator (UA still says iPhone with a Mac mouse). */
export function isCaptainIosPhoneUserAgent(
  userAgent: string | null | undefined,
): boolean {
  return IOS_PHONE_UA_RE.test(userAgent ?? "");
}

export function isCaptainIosPhone(): boolean {
  if (typeof navigator === "undefined") return false;
  return isCaptainIosPhoneUserAgent(navigator.userAgent);
}

/**
 * Max relative oversize of screen edge vs layout height for the iPhone lag
 * floor. Cold-start lag is typically ~8% (e.g. 780→844).
 */
export const STANDALONE_SCREEN_FLOOR_MAX_OVERSIZE_RATIO = 0.15;

/**
 * Absolute px cap on screen-edge lift. Blocks desktop window gaps that may
 * still look modest as a ratio on taller windows (e.g. 1000→1120).
 */
export const STANDALONE_SCREEN_FLOOR_MAX_DELTA_PX = 100;

/** Home-screen / installed PWA (not in-browser Safari tab). */
export function isCaptainStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
    if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
  } catch {
    // matchMedia can throw in odd test / embedded hosts
  }
  // Legacy iOS Safari “Add to Home Screen”
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

function subscribeCaptainStandaloneDisplay(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const mqls: MediaQueryList[] = [];
  try {
    for (const query of [
      "(display-mode: standalone)",
      "(display-mode: fullscreen)",
      "(display-mode: minimal-ui)",
    ]) {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      mqls.push(mql);
    }
  } catch {
    /* matchMedia can throw in odd hosts */
  }
  return () => {
    for (const mql of mqls) {
      mql.removeEventListener("change", onStoreChange);
    }
  };
}

function getCaptainStandaloneServerSnapshot(): boolean {
  return false;
}

/** Client hook — installed / fullscreen / minimal-ui (hide install CTAs). */
export function useCaptainStandaloneDisplay(): boolean {
  return useSyncExternalStore(
    subscribeCaptainStandaloneDisplay,
    isCaptainStandaloneDisplay,
    getCaptainStandaloneServerSnapshot,
  );
}

/**
 * Installed app only — used for logout / auth chrome routing.
 * F11 fullscreen and minimal-ui must not skip marketing cutover.
 */
export function isCaptainInstalledPwaDisplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
  } catch {
    // matchMedia can throw in odd test / embedded hosts
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

/**
 * Device screen edge length matching the current orientation.
 * Used only as a floor in standalone mode when layout metrics lag behind the
 * full-screen webview (iPhone PWA cold start).
 */
export function screenEdgeForOrientation(args: {
  screenWidth: number;
  screenHeight: number;
  isPortrait: boolean;
}): number {
  const w = args.screenWidth || 0;
  const h = args.screenHeight || 0;
  if (!(w > 0) || !(h > 0)) return 0;
  // screen.* is in device CSS pixels for the default orientation on most
  // browsers; take the edge that matches the current orientation.
  return args.isPortrait ? Math.max(w, h) : Math.min(w, h);
}

/**
 * Whether the home indicator is painting on the webview (backdrop flatten).
 * The 42px tab spacer is CSS on every iPhone portrait — this flag does not
 * gate it. In-browser Safari with a tall toolbar stays unmarked.
 */
export function shouldFloorIosTabHomeInset(args: {
  isIosPhone: boolean;
  standalone: boolean;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
  isPortrait: boolean;
}): boolean {
  if (!args.isIosPhone) return false;
  if (args.standalone) return true;
  const inner = args.innerHeight || 0;
  const screen = screenEdgeForOrientation({
    screenWidth: args.screenWidth,
    screenHeight: args.screenHeight,
    isPortrait: args.isPortrait,
  });
  if (!(inner > 0) || !(screen > 0)) return false;
  const gap = screen - inner;
  return gap < IOS_HOME_OVERLAY_MAX_GAP_PX;
}

/** Prefer explicit flag; else screen aspect; else assume portrait. */
export function resolveScreenPortrait(args: {
  isPortrait?: boolean;
  screenWidth?: number;
  screenHeight?: number;
}): boolean {
  if (typeof args.isPortrait === "boolean") return args.isPortrait;
  const w = args.screenWidth ?? 0;
  const h = args.screenHeight ?? 0;
  if (w > 0 && h > 0) return h >= w;
  return true;
}

/**
 * Layout must be this far short of the screen edge before we lift.
 * Within ~3% the viewport has settled — lifting further makes
 * `position:fixed; inset:0` ignore `bottom` and sinks the tab bar under
 * the home indicator (iPhone 14 slightly, iPhone 16 worse).
 */
export const STANDALONE_SCREEN_FLOOR_MIN_SHORTFALL_RATIO = 0.03;

/**
 * Whether standalone `screen` metrics should lift the shell min-height.
 *
 * - **Yes** — full-device webview lagging clearly behind the screen
 *   (iPhone PWA cold start: e.g. layout 780, screen 844).
 * - **No** — layout already near the screen edge (settled); lifting would
 *   oversize the shell and push the bottom nav under the home indicator.
 * - **No** — desktop / windowed PWA where the window is a subset of a much
 *   taller display (macOS installed app).
 */
export function shouldUseStandaloneScreenFloor(args: {
  layoutHeight: number;
  screenEdge: number;
  maxOversizeRatio?: number;
  maxDeltaPx?: number;
  minShortfallRatio?: number;
}): boolean {
  const layout = args.layoutHeight;
  const edge = args.screenEdge;
  if (!(layout > 0) || !(edge > 0)) return false;
  if (edge < layout) return false;

  const delta = edge - layout;
  const maxDelta = args.maxDeltaPx ?? STANDALONE_SCREEN_FLOOR_MAX_DELTA_PX;
  if (delta > maxDelta) return false;

  // Settled viewport: do not lift a few px to screen.* (sinks tab bar).
  const minShortfall =
    args.minShortfallRatio ?? STANDALONE_SCREEN_FLOOR_MIN_SHORTFALL_RATIO;
  if (layout >= edge * (1 - minShortfall)) return false;

  const maxRatio =
    args.maxOversizeRatio ?? STANDALONE_SCREEN_FLOOR_MAX_OVERSIZE_RATIO;
  return edge <= layout * (1 + maxRatio);
}

/**
 * Soft keyboard is open when the visual viewport has shifted down or shrunk
 * to about two-thirds of the layout height. A home-indicator gap (about
 * 34–68px) must not count — that would pin the shell short and float the tabs.
 */
export function isCaptainSoftKeyboardOpen(args: {
  innerHeight: number;
  visualViewport: { height: number; offsetTop: number } | null | undefined;
}): boolean {
  const vv = args.visualViewport;
  if (!vv || !(vv.height > 0)) return false;
  const inner = args.innerHeight || 0;
  return vv.offsetTop > 0 || (inner > 0 && vv.height < inner * 0.66);
}

/**
 * CSS value for `--captain-app-height`, or null to leave the variable unset.
 *
 * iPhone: unset unless the keyboard is open. A measured min-height taller
 * than the visible viewport makes `position:fixed; inset:0` ignore `bottom`
 * and slides the tab titles under the home indicator. While the keyboard is
 * open, pin to the measured visual height so chrome stays above it.
 * Other platforms keep the measured floor (desktop PWA must not grow to
 * `screen.height` — that gate lives in `measureCaptainAppHeight`).
 */
export function resolveCaptainShellHeightVar(args: {
  isIosPhone: boolean;
  innerHeight: number;
  visualViewport: { height: number; offsetTop: number } | null | undefined;
  measuredHeight: number;
}): string | null {
  if (!(args.measuredHeight > 0) || !Number.isFinite(args.measuredHeight)) {
    return null;
  }
  if (
    args.isIosPhone &&
    !isCaptainSoftKeyboardOpen({
      innerHeight: args.innerHeight,
      visualViewport: args.visualViewport,
    })
  ) {
    return null;
  }
  return formatCaptainAppHeightPx(args.measuredHeight);
}

/** Apply the gated screen-edge floor, or return layout height unchanged. */
export function applyStandaloneScreenFloor(args: {
  layoutHeight: number;
  screenWidth?: number;
  screenHeight?: number;
  isPortrait?: boolean;
}): number {
  const layout = args.layoutHeight;
  if (!(layout > 0)) return layout;

  const edge = screenEdgeForOrientation({
    screenWidth: args.screenWidth ?? 0,
    screenHeight: args.screenHeight ?? 0,
    isPortrait: resolveScreenPortrait(args),
  });

  if (
    !shouldUseStandaloneScreenFloor({
      layoutHeight: layout,
      screenEdge: edge,
    })
  ) {
    return layout;
  }

  return Math.max(layout, edge);
}

/**
 * Resolve shell min-height floor so the bottom nav never floats above a gap
 * on iPhone (browser or standalone PWA).
 *
 * Prefer the largest stable layout measure. `visualViewport.height` alone is
 * often shorter than the true screen (Safari chrome, PWA cold start), which
 * left empty space under chrome when it was used as a max-height.
 *
 * When the soft keyboard is open the visual viewport collapses — use that
 * smaller height so chrome stays above the keyboard.
 *
 * In standalone mode, lift to the screen edge only when it looks like modest
 * mobile lag — never for desktop PWAs where the window is far shorter than
 * the display (macOS).
 */
export function measureCaptainAppHeight(args: {
  innerHeight: number;
  clientHeight: number;
  visualViewport: { height: number; offsetTop: number } | null | undefined;
  standalone?: boolean;
  screenWidth?: number;
  screenHeight?: number;
  isPortrait?: boolean;
}): number {
  const inner = args.innerHeight || 0;
  const client = args.clientHeight || 0;
  const vv = args.visualViewport;
  const screenArgs = {
    screenWidth: args.screenWidth,
    screenHeight: args.screenHeight,
    isPortrait: args.isPortrait,
  };

  if (!vv || !(vv.height > 0)) {
    const base = Math.max(inner, client);
    if (!args.standalone) return base;
    return applyStandaloneScreenFloor({
      layoutHeight: base,
      ...screenArgs,
    });
  }

  const visualExtent = vv.height + vv.offsetTop;
  const keyboardOpen = isCaptainSoftKeyboardOpen({
    innerHeight: inner,
    visualViewport: vv,
  });

  if (keyboardOpen) {
    return Math.max(vv.height, visualExtent);
  }

  /**
   * iPhone 16 PWA: innerHeight can include the home-indicator overlay while
   * visualViewport is 34–70px shorter. Using the larger innerHeight as
   * min-height makes `position:fixed; inset:0` ignore `bottom` and clips
   * tab titles. Cold-start lag is both metrics short (inner ≈ visual).
   */
  const homeIndicatorOverlay =
    Boolean(args.standalone) &&
    inner > vv.height &&
    inner - vv.height >= 24 &&
    inner - vv.height <= 80 &&
    vv.height >= inner * 0.85;
  if (homeIndicatorOverlay) {
    return Math.max(vv.height, visualExtent);
  }

  // Prefer the largest stable layout measure (never undersize → gap under chrome).
  const height = Math.max(inner, client, vv.height, visualExtent);

  if (!args.standalone) return height;

  return applyStandaloneScreenFloor({
    layoutHeight: height,
    ...screenArgs,
  });
}

/**
 * Serialize shell min-height for CSS. Always floor — never round up.
 * Fractional viewports + Math.round were clipping the tab bar 1–4px on iPhone.
 */
export function formatCaptainAppHeightPx(height: number): string {
  if (!(height > 0) || !Number.isFinite(height)) return "0px";
  return `${Math.floor(height)}px`;
}

/**
 * Locks the document scroll root and syncs shell min-height floor.
 *
 * iPhone leaves `--captain-app-height` unset so `inset: 0` is the shell.
 * A measured min-height taller than the visible viewport sinks the tab titles
 * under the home indicator. The variable is set on iPhone only while the
 * keyboard is open. Desktop still gets the measured floor.
 *
 * macOS desktop PWAs report standalone too, but their window is smaller than
 * screen.* — the floor must not use screen metrics there or sidebar docks clip.
 */
export function useCaptainAppViewport(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute(SHELL_ATTR, "");

    const syncStandaloneAttr = () => {
      if (isCaptainStandaloneDisplay()) {
        root.setAttribute(STANDALONE_ATTR, "");
      } else {
        root.removeAttribute(STANDALONE_ATTR);
      }
    };

    const syncIosHomeOverlayAttr = () => {
      const overlay = shouldFloorIosTabHomeInset({
        isIosPhone: isCaptainIosPhone(),
        standalone: isCaptainStandaloneDisplay(),
        innerHeight: window.innerHeight,
        screenWidth: window.screen?.width ?? 0,
        screenHeight: window.screen?.height ?? 0,
        isPortrait: window.innerHeight >= window.innerWidth,
      });
      if (overlay) {
        root.setAttribute(IOS_HOME_OVERLAY_ATTR, "");
      } else {
        root.removeAttribute(IOS_HOME_OVERLAY_ATTR);
      }
    };

    const syncHeight = () => {
      syncStandaloneAttr();
      syncIosHomeOverlayAttr();
      const visualViewport = window.visualViewport
        ? {
            height: window.visualViewport.height,
            offsetTop: window.visualViewport.offsetTop,
          }
        : null;
      const height = measureCaptainAppHeight({
        innerHeight: window.innerHeight,
        clientHeight: root.clientHeight,
        visualViewport,
        standalone: isCaptainStandaloneDisplay(),
        screenWidth: window.screen?.width,
        screenHeight: window.screen?.height,
        isPortrait: window.innerHeight >= window.innerWidth,
      });
      const cssHeight = resolveCaptainShellHeightVar({
        isIosPhone: isCaptainIosPhone(),
        innerHeight: window.innerHeight,
        visualViewport,
        measuredHeight: height,
      });
      if (cssHeight) {
        root.style.setProperty(APP_HEIGHT_VAR, cssHeight);
      } else {
        root.style.removeProperty(APP_HEIGHT_VAR);
      }
    };

    syncHeight();

    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", syncHeight);
    viewport?.addEventListener("scroll", syncHeight);
    window.addEventListener("resize", syncHeight);
    window.addEventListener("orientationchange", syncHeight);
    // iOS bfcache / tab restore and late safe-area paint.
    window.addEventListener("pageshow", syncHeight);
    document.addEventListener("visibilitychange", syncHeight);

    let standaloneMql: MediaQueryList | null = null;
    try {
      standaloneMql = window.matchMedia("(display-mode: standalone)");
      standaloneMql.addEventListener("change", syncHeight);
    } catch {
      standaloneMql = null;
    }

    // iOS often settles insets one frame after launch / after home-indicator paint.
    const raf = window.requestAnimationFrame(syncHeight);
    const t0 = window.setTimeout(syncHeight, 50);
    const t1 = window.setTimeout(syncHeight, 300);
    const t2 = window.setTimeout(syncHeight, 1000);

    return () => {
      root.removeAttribute(SHELL_ATTR);
      root.removeAttribute(STANDALONE_ATTR);
      root.removeAttribute(IOS_HOME_OVERLAY_ATTR);
      root.style.removeProperty(APP_HEIGHT_VAR);
      viewport?.removeEventListener("resize", syncHeight);
      viewport?.removeEventListener("scroll", syncHeight);
      window.removeEventListener("resize", syncHeight);
      window.removeEventListener("orientationchange", syncHeight);
      window.removeEventListener("pageshow", syncHeight);
      document.removeEventListener("visibilitychange", syncHeight);
      standaloneMql?.removeEventListener("change", syncHeight);
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);
}
