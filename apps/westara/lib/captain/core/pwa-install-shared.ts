/**
 * Pure PWA install eligibility — surfaces, dismiss/snooze, engagement gates.
 * Client storage helpers are SSR-safe no-ops when `window` is missing.
 */

import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const PWA_INSTALL_DISMISS_KEY = "captain:pwa:install-dismiss";
export const PWA_INSTALL_ENGAGEMENT_KEY = "captain:pwa:install-engagement";
export const PWA_INSTALL_SHOWN_SESSION_KEY =
  "captain:pwa:install-shown-session";

/** CustomEvent name — Profile / account menu / Search opens install. */
export const CAPTAIN_OPEN_PWA_INSTALL_EVENT = "captain:pwa:open-install";

/** Open the install card/coach (or native Chrome prompt when BIP is captured). */
export function openCaptainPwaInstall(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_PWA_INSTALL_EVENT));
}

/** Hide auto-prompt for this long after “Not now”. */
export const PWA_INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

/** After this many dismisses, only Profile recovery may open the prompt. */
export const PWA_INSTALL_MAX_DISMISSES = 3;

/** Wait after first shell paint before auto-showing. */
export const PWA_INSTALL_ENGAGEMENT_DELAY_MS = 20_000;

/** In-memory BIP availability — Profile CTA switches Install vs How to. */
export const PWA_BIP_AVAILABLE_CHANGE = "captain:pwa:bip-available";

/** Preferred path for first auto-show (calm Home). */
export const PWA_INSTALL_PREFERRED_PATH_PREFIX = "/bridge";

export type PwaInstallSurface =
  | "bip"
  | "ios-manual"
  | "android-manual"
  | "desktop-manual"
  | "hidden";

export type PwaInstallPlatform =
  | "standalone"
  | "ios"
  | "ios-chrome"
  | "mac-safari"
  | "chrome-desktop"
  | "chrome-android"
  | "edge-desktop"
  | "chromium"
  | "firefox"
  | "firefox-android"
  | "other";

export type PwaInstallDismissState = {
  dismissedAt: number | null;
  dismissCount: number;
};

export type PwaInstallEngagementState = {
  firstSeenAt: number;
  sessionDays: number;
  lastSessionDay: string;
  bridgeVisits: number;
};

export type PwaInstallHideReason =
  | "standalone"
  | "unsupported"
  | "cookie_pending"
  | "not_engaged"
  | "wrong_path"
  | "snoozed"
  | "max_dismissed"
  | "session_shown"
  | "ready";

export type PwaInstallDecision = {
  show: boolean;
  reason: PwaInstallHideReason;
  surface: PwaInstallSurface;
};

export type DetectPwaInstallPlatformInput = {
  userAgent: string;
  standalone: boolean;
  /** `navigator.platform` when available */
  platform?: string;
  maxTouchPoints?: number;
  /** `navigator.vendor` when available */
  vendor?: string;
};

export function isPwaInstallPreferredPath(pathname: string): boolean {
  if (!pathname) return false;
  // `usePathname()` has no query string — match Home and nested bridge routes.
  return (
    pathname === PWA_INSTALL_PREFERRED_PATH_PREFIX ||
    pathname.startsWith(`${PWA_INSTALL_PREFERRED_PATH_PREFIX}/`)
  );
}

/** Calendar day key in local time (YYYY-MM-DD). */
export function localDayKey(nowMs: number): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function detectPwaInstallPlatform(
  input: DetectPwaInstallPlatformInput,
): PwaInstallPlatform {
  if (input.standalone) return "standalone";

  const ua = input.userAgent || "";
  const platform = input.platform || "";
  const maxTouch = input.maxTouchPoints ?? 0;

  // Chrome on iOS/iPadOS (`CriOS`) only exists on Apple mobile platforms, even
  // when requesting a desktop Macintosh UA without touch metadata.
  if (/CriOS/i.test(ua)) return "ios-chrome";

  // iPadOS 13+ can report as Macintosh with touch.
  const isIosUa = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOsDesktopUa =
    /Macintosh/i.test(ua) && maxTouch > 1 && !/Windows/i.test(platform);
  if (isIosUa || isIpadOsDesktopUa) return "ios";

  const isSafari =
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|SamsungBrowser|Android/i.test(
      ua,
    );
  const isMac = /Mac/i.test(platform) || /Macintosh/i.test(ua);
  if (isSafari && isMac) return "mac-safari";

  const isAndroid = /Android/i.test(ua);

  if (/Firefox|FxiOS/i.test(ua)) {
    return isAndroid ? "firefox-android" : "firefox";
  }

  // Chromium family (Chrome, Edge, Opera, Samsung Internet, Brave, etc.)
  if (/Chrome|Chromium|Edg|OPR|SamsungBrowser/i.test(ua)) {
    if (isAndroid) return "chrome-android";
    if (/Edg\//i.test(ua)) return "edge-desktop";
    if (/OPR\//i.test(ua)) return "chromium";
    return "chrome-desktop";
  }

  return "other";
}

/**
 * Resolve install UI surface from platform + whether BIP was captured.
 * Chromium without BIP falls back to browser-specific manual steps
 * (dev has no SW, and Chrome may withhold or rate-limit the event).
 */
export function resolvePwaInstallSurface(args: {
  platform: PwaInstallPlatform;
  hasBip: boolean;
}): PwaInstallSurface {
  if (args.platform === "standalone") return "hidden";
  if (args.hasBip) return "bip";
  if (args.platform === "ios" || args.platform === "ios-chrome") {
    return "ios-manual";
  }
  if (
    args.platform === "chrome-android" ||
    args.platform === "firefox-android"
  ) {
    return "android-manual";
  }
  return "desktop-manual";
}

/**
 * Chrome requires `preventDefault()` synchronously on `beforeinstallprompt`
 * to keep the event for a later `prompt()` call. Skip capture when we will
 * never show our UI so the browser can keep its native install control.
 */
export function shouldCaptureBeforeInstallPrompt(args: {
  standalone: boolean;
  dismiss: PwaInstallDismissState;
}): boolean {
  if (args.standalone) return false;
  if (isPwaInstallMaxDismissed(args.dismiss)) return false;
  return true;
}

export function isPwaInstallSnoozed(
  dismiss: PwaInstallDismissState,
  nowMs: number,
  snoozeMs: number = PWA_INSTALL_SNOOZE_MS,
): boolean {
  if (dismiss.dismissCount >= PWA_INSTALL_MAX_DISMISSES) return true;
  if (dismiss.dismissedAt == null) return false;
  return nowMs - dismiss.dismissedAt < snoozeMs;
}

export function isPwaInstallMaxDismissed(
  dismiss: PwaInstallDismissState,
): boolean {
  return dismiss.dismissCount >= PWA_INSTALL_MAX_DISMISSES;
}

export function isPwaInstallEngaged(args: {
  nowMs: number;
  firstSeenAt: number;
  onboardingComplete: boolean;
  sessionDays: number;
  bridgeVisits: number;
  delayMs?: number;
}): boolean {
  const delay = args.delayMs ?? PWA_INSTALL_ENGAGEMENT_DELAY_MS;
  const waited = args.nowMs - args.firstSeenAt >= delay;
  const hasSignal =
    args.onboardingComplete || args.sessionDays >= 2 || args.bridgeVisits >= 1;
  // Returning visitors (day 2+) can see sooner; first day needs the delay.
  if (args.sessionDays >= 2 && hasSignal) return true;
  return waited && hasSignal;
}

/**
 * ms until engagement delay elapses from firstSeenAt (0 if already elapsed).
 * Used for a one-shot timer instead of a perpetual interval.
 */
export function pwaInstallEngagementDelayRemainingMs(
  firstSeenAt: number,
  nowMs: number,
  delayMs: number = PWA_INSTALL_ENGAGEMENT_DELAY_MS,
): number {
  if (!(firstSeenAt > 0)) return delayMs;
  return Math.max(0, delayMs - (nowMs - firstSeenAt));
}

/**
 * Decide whether the auto install prompt may render.
 * `forceOpen` (Profile recovery) bypasses engagement, path, session, and snooze
 * but never shows in standalone. Hidden surface is standalone only.
 *
 * `sessionAlreadyShown` should be set only after a real interaction (Not now,
 * coach close, BIP accept/reject) — not when the card merely becomes eligible.
 */
export function decidePwaInstallPrompt(args: {
  nowMs: number;
  standalone: boolean;
  cookieConsentResolved: boolean;
  onboardingComplete: boolean;
  pathname: string;
  dismiss: PwaInstallDismissState;
  engagement: PwaInstallEngagementState;
  surface: PwaInstallSurface;
  sessionAlreadyShown: boolean;
  forceOpen: boolean;
  delayMs?: number;
  snoozeMs?: number;
}): PwaInstallDecision {
  const surface = args.surface;

  if (args.standalone) {
    return { show: false, reason: "standalone", surface: "hidden" };
  }

  if (surface === "hidden") {
    return { show: false, reason: "unsupported", surface: "hidden" };
  }

  if (args.forceOpen) {
    return { show: true, reason: "ready", surface };
  }

  if (!args.cookieConsentResolved) {
    return { show: false, reason: "cookie_pending", surface };
  }

  if (isPwaInstallMaxDismissed(args.dismiss)) {
    return { show: false, reason: "max_dismissed", surface };
  }

  if (isPwaInstallSnoozed(args.dismiss, args.nowMs, args.snoozeMs)) {
    return { show: false, reason: "snoozed", surface };
  }

  if (args.sessionAlreadyShown) {
    return { show: false, reason: "session_shown", surface };
  }

  if (
    !isPwaInstallEngaged({
      nowMs: args.nowMs,
      firstSeenAt: args.engagement.firstSeenAt,
      onboardingComplete: args.onboardingComplete,
      sessionDays: args.engagement.sessionDays,
      bridgeVisits: args.engagement.bridgeVisits,
      delayMs: args.delayMs,
    })
  ) {
    return { show: false, reason: "not_engaged", surface };
  }

  // First auto-show prefers Home so install never fights Import/Actuals mid-flow.
  if (!isPwaInstallPreferredPath(args.pathname)) {
    return { show: false, reason: "wrong_path", surface };
  }

  return { show: true, reason: "ready", surface };
}

export function nextDismissState(
  prev: PwaInstallDismissState,
  nowMs: number,
): PwaInstallDismissState {
  return {
    dismissedAt: nowMs,
    dismissCount: Math.min(
      PWA_INSTALL_MAX_DISMISSES,
      (prev.dismissCount || 0) + 1,
    ),
  };
}

export function touchEngagementState(
  prev: PwaInstallEngagementState | null,
  nowMs: number,
  options?: { bridgeVisit?: boolean },
): PwaInstallEngagementState {
  const day = localDayKey(nowMs);
  if (!prev) {
    return {
      firstSeenAt: nowMs,
      sessionDays: 1,
      lastSessionDay: day,
      bridgeVisits: options?.bridgeVisit ? 1 : 0,
    };
  }

  let sessionDays = prev.sessionDays;
  let lastSessionDay = prev.lastSessionDay;
  if (prev.lastSessionDay !== day) {
    sessionDays = prev.sessionDays + 1;
    lastSessionDay = day;
  }

  return {
    firstSeenAt: prev.firstSeenAt || nowMs,
    sessionDays,
    lastSessionDay,
    bridgeVisits: prev.bridgeVisits + (options?.bridgeVisit ? 1 : 0),
  };
}

/** Stable empty dismiss — safe as useSyncExternalStore getServerSnapshot. */
export const EMPTY_PWA_INSTALL_DISMISS: PwaInstallDismissState = {
  dismissedAt: null,
  dismissCount: 0,
};

function dismissSnapshotKey(state: PwaInstallDismissState): string {
  return `${state.dismissedAt ?? "null"}|${state.dismissCount}`;
}

function parseDismissState(raw: string | null): PwaInstallDismissState {
  if (!raw) return EMPTY_PWA_INSTALL_DISMISS;
  try {
    const parsed = JSON.parse(raw) as Partial<PwaInstallDismissState>;
    const dismissedAt =
      typeof parsed.dismissedAt === "number" ? parsed.dismissedAt : null;
    const dismissCount =
      typeof parsed.dismissCount === "number" && parsed.dismissCount >= 0
        ? parsed.dismissCount
        : 0;
    if (dismissedAt == null && dismissCount === 0) {
      return EMPTY_PWA_INSTALL_DISMISS;
    }
    return { dismissedAt, dismissCount };
  } catch {
    return EMPTY_PWA_INSTALL_DISMISS;
  }
}

const pwaInstallDismissSnapshotCache = createKeyedObjectSnapshotCache(
  () => readPwaInstallDismissState(),
  dismissSnapshotKey,
  EMPTY_PWA_INSTALL_DISMISS,
);

/**
 * Stable client snapshot for useSyncExternalStore — must not allocate when
 * localStorage content is unchanged (otherwise React infinite-loops).
 */
export function getPwaInstallDismissClientSnapshot(): PwaInstallDismissState {
  return pwaInstallDismissSnapshotCache.getClientSnapshot();
}

export function getPwaInstallDismissServerSnapshot(): PwaInstallDismissState {
  return pwaInstallDismissSnapshotCache.getServerSnapshot();
}

function parseEngagementState(
  raw: string | null,
): PwaInstallEngagementState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PwaInstallEngagementState>;
    if (typeof parsed.firstSeenAt !== "number") return null;
    return {
      firstSeenAt: parsed.firstSeenAt,
      sessionDays:
        typeof parsed.sessionDays === "number" && parsed.sessionDays >= 1
          ? parsed.sessionDays
          : 1,
      lastSessionDay:
        typeof parsed.lastSessionDay === "string"
          ? parsed.lastSessionDay
          : localDayKey(parsed.firstSeenAt),
      bridgeVisits:
        typeof parsed.bridgeVisits === "number" && parsed.bridgeVisits >= 0
          ? parsed.bridgeVisits
          : 0,
    };
  } catch {
    return null;
  }
}

export function readPwaInstallDismissState(): PwaInstallDismissState {
  if (typeof window === "undefined") {
    return EMPTY_PWA_INSTALL_DISMISS;
  }
  try {
    return parseDismissState(
      window.localStorage.getItem(PWA_INSTALL_DISMISS_KEY),
    );
  } catch {
    return EMPTY_PWA_INSTALL_DISMISS;
  }
}

export function writePwaInstallDismissState(
  state: PwaInstallDismissState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PWA_INSTALL_DISMISS_KEY, JSON.stringify(state));
    pwaInstallDismissSnapshotCache.remember(state);
  } catch {
    /* private mode */
  }
}

export function clearPwaInstallDismissState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PWA_INSTALL_DISMISS_KEY);
    pwaInstallDismissSnapshotCache.remember(EMPTY_PWA_INSTALL_DISMISS);
  } catch {
    /* ignore */
  }
}

export function readPwaInstallEngagementState(): PwaInstallEngagementState | null {
  if (typeof window === "undefined") return null;
  try {
    return parseEngagementState(
      window.localStorage.getItem(PWA_INSTALL_ENGAGEMENT_KEY),
    );
  } catch {
    return null;
  }
}

export function writePwaInstallEngagementState(
  state: PwaInstallEngagementState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PWA_INSTALL_ENGAGEMENT_KEY,
      JSON.stringify(state),
    );
  } catch {
    /* private mode */
  }
}

export function readPwaInstallSessionShown(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PWA_INSTALL_SHOWN_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function writePwaInstallSessionShown(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PWA_INSTALL_SHOWN_SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function clearPwaInstallSessionShown(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PWA_INSTALL_SHOWN_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** Page-lifetime BIP capture — not persisted. Primitive snapshots are stable. */
let pwaBipAvailable = false;

export function getPwaBipAvailable(): boolean {
  return pwaBipAvailable;
}

export function getPwaBipAvailableServerSnapshot(): boolean {
  return false;
}

export function setPwaBipAvailable(value: boolean): void {
  if (pwaBipAvailable === value) return;
  pwaBipAvailable = value;
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PWA_BIP_AVAILABLE_CHANGE));
}

export function subscribePwaBipAvailable(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PWA_BIP_AVAILABLE_CHANGE, onStoreChange);
  return () => {
    window.removeEventListener(PWA_BIP_AVAILABLE_CHANGE, onStoreChange);
  };
}

/** Window stash keys for the early `<head>` `beforeinstallprompt` capture. */
export const PWA_DEFERRED_BIP_WINDOW_KEY = "__westaraDeferredBip";
export const PWA_BIP_MANAGED_WINDOW_KEY = "__westaraBipManaged";
export const PWA_BIP_BOOTSTRAP_INSTALLED_WINDOW_KEY =
  "__westaraBipBootstrapInstalled";

type PwaBipWindow = Window & {
  [PWA_DEFERRED_BIP_WINDOW_KEY]?: Event | null;
  [PWA_BIP_MANAGED_WINDOW_KEY]?: boolean;
};

/**
 * Inline `<head>` bootstrap so Chrome's `beforeinstallprompt` is captured even
 * when it fires before React hydrates `PwaProvider` behind async layouts.
 * Mirrors `shouldCaptureBeforeInstallPrompt` (standalone + max-dismiss guard).
 */
export const CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT = `(function(){try{var k=${JSON.stringify(PWA_DEFERRED_BIP_WINDOW_KEY)};var m=${JSON.stringify(PWA_BIP_MANAGED_WINDOW_KEY)};var g=${JSON.stringify(PWA_BIP_BOOTSTRAP_INSTALLED_WINDOW_KEY)};var dk=${JSON.stringify(PWA_INSTALL_DISMISS_KEY)};var maxD=${PWA_INSTALL_MAX_DISMISSES};if(window[g])return;window[g]=true;window.addEventListener("beforeinstallprompt",function(e){try{if(window[m])return;var standalone=false;try{standalone=window.matchMedia("(display-mode: standalone)").matches;}catch(_){}if(!standalone&&window.navigator&&window.navigator.standalone===true)standalone=true;if(standalone)return;var raw=null;try{raw=window.localStorage.getItem(dk);}catch(_){}if(raw){var parsed=JSON.parse(raw);if(parsed&&typeof parsed.dismissCount==="number"&&parsed.dismissCount>=maxD)return;}e.preventDefault();window[k]=e;}catch(_){}});window.addEventListener("appinstalled",function(){try{window[k]=null;}catch(_){}});}catch(_){}})();`;

export function consumeDeferredBeforeInstallPrompt<
  T extends Event,
>(): T | null {
  if (typeof window === "undefined") return null;
  const win = window as PwaBipWindow;
  const deferred = win[PWA_DEFERRED_BIP_WINDOW_KEY];
  if (!deferred) return null;
  win[PWA_DEFERRED_BIP_WINDOW_KEY] = null;
  return deferred as T;
}

export function clearDeferredBeforeInstallPrompt(): void {
  if (typeof window === "undefined") return;
  (window as PwaBipWindow)[PWA_DEFERRED_BIP_WINDOW_KEY] = null;
}

export function setPwaBipManagedByProvider(managed: boolean): void {
  if (typeof window === "undefined") return;
  (window as PwaBipWindow)[PWA_BIP_MANAGED_WINDOW_KEY] = managed;
}

/** Coach step variant for manual install UIs. */
export type PwaInstallCoachVariant =
  | "ios"
  | "ios-chrome"
  | "mac-safari"
  | "chrome-desktop"
  | "chrome-android"
  | "edge-desktop"
  | "firefox-desktop"
  | "desktop-generic";

export function coachVariantForPlatform(
  platform: PwaInstallPlatform,
): PwaInstallCoachVariant {
  if (platform === "ios") return "ios";
  if (platform === "ios-chrome") return "ios-chrome";
  if (platform === "mac-safari") return "mac-safari";
  if (platform === "chrome-desktop") return "chrome-desktop";
  if (platform === "chrome-android" || platform === "firefox-android") {
    return "chrome-android";
  }
  if (platform === "edge-desktop") return "edge-desktop";
  if (platform === "firefox") return "firefox-desktop";
  return "desktop-generic";
}
