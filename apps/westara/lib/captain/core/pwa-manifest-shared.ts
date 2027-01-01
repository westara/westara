/**
 * Install-surface contract for the web app manifest + iOS splash list.
 * Keep shortcut URLs on `?source=pwa` so signed-out PWA launches stay on-product.
 */

import { withCaptainPwaSourcePath } from "@/lib/captain/core/pwa-display-shared";
import { CAPTAIN_THEME_COLORS } from "@/lib/captain/theme/theme-color-shared";

/** Status bar / PWA chrome — matches dark app room (#10100e), not marketing navy or gold. */
export const CAPTAIN_PWA_CHROME_COLOR = CAPTAIN_THEME_COLORS.espresso.dark;

/** Same `?source=pwa` helper as signed-out PWA routing. */
export const withPwaSourcePath = withCaptainPwaSourcePath;

export type CaptainPwaShortcut = {
  name: string;
  short_name: string;
  url: string;
};

/**
 * Install-dialog copy. English — the OS install UI is not the in-app locale.
 * Chrome truncates after about 324 characters.
 */
export const CAPTAIN_PWA_DESCRIPTION =
  "Holdings, budget, and a private overview of household wealth.";

/** English catalog labels — install UI is OS-native, not the in-app locale. */
export const CAPTAIN_PWA_SHORTCUTS: readonly CaptainPwaShortcut[] = [
  {
    name: "Overview",
    short_name: "Overview",
    url: withPwaSourcePath("/bridge"),
  },
  {
    name: "Budget",
    short_name: "Budget",
    url: withPwaSourcePath("/budget"),
  },
  {
    name: "Income & expenses",
    short_name: "Income & expenses",
    url: withPwaSourcePath("/budget/spend"),
  },
  {
    name: "Holdings",
    short_name: "Holdings",
    url: withPwaSourcePath("/fleet"),
  },
];

/**
 * Richer install UI (Chrome): wide shots for desktop, narrow for Android.
 * Same aspect ratio within a form factor. Sides 320–3840, max/min ≤ 2.3.
 * Crops are the demo household only — never a production book.
 */
export const CAPTAIN_PWA_SCREENSHOTS = [
  {
    src: "/brand/pwa-screenshot-overview-wide.png",
    sizes: "1440x900",
    form_factor: "wide" as const,
    label: "Overview of household wealth",
  },
  {
    src: "/brand/pwa-screenshot-holdings-wide.png",
    sizes: "1440x900",
    form_factor: "wide" as const,
    label: "Holdings",
  },
  {
    src: "/brand/pwa-screenshot-budget-wide.png",
    sizes: "1440x900",
    form_factor: "wide" as const,
    label: "Budget",
  },
  {
    src: "/brand/pwa-screenshot-overview-narrow.png",
    sizes: "780x1688",
    form_factor: "narrow" as const,
    label: "Overview of household wealth",
  },
  {
    src: "/brand/pwa-screenshot-holdings-narrow.png",
    sizes: "780x1688",
    form_factor: "narrow" as const,
    label: "Holdings",
  },
  {
    src: "/brand/pwa-screenshot-budget-narrow.png",
    sizes: "780x1688",
    form_factor: "narrow" as const,
    label: "Budget",
  },
] as const;

/**
 * iOS Add-to-Home-Screen splash. Device media alone matches every scheme, so a
 * navy-only list shows the dark crane on a light phone. Pair each size.
 */
const CAPTAIN_PWA_STARTUP_DEVICES = [
  {
    size: "1179x2556",
    media:
      "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    size: "1170x2532",
    media:
      "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    size: "1290x2796",
    media:
      "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    size: "750x1334",
    media:
      "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
  },
] as const;

export const CAPTAIN_PWA_STARTUP_IMAGES = CAPTAIN_PWA_STARTUP_DEVICES.flatMap(
  (device) =>
    (["light", "dark"] as const).map((scheme) => ({
      url: `/brand/pwa-splash-${scheme}-${device.size}.png`,
      media: `(prefers-color-scheme: ${scheme}) and ${device.media}`,
    })),
);

export type PwaWaitingWorkerAction = "ignore" | "prompt";

/**
 * Never auto-`skipWaiting` from the page. Hidden / Playwright sessions stay
 * quiet; a visible captain gets the reload toast. First install is handled
 * inside `sw.js` (`!registration.active`).
 */
export function resolvePwaWaitingWorkerAction(input: {
  webdriver: boolean;
  visibilityState: "visible" | "hidden" | "prerender";
}): PwaWaitingWorkerAction {
  if (input.webdriver) return "ignore";
  if (input.visibilityState !== "visible") return "ignore";
  return "prompt";
}
