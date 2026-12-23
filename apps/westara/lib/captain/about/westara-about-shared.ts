/** Product name on the About card and the first line of the copy payload. */
export const WESTARA_SOFTWARE_NAME = "Westara Software";

/** Public open-source repository (AGPL-3.0-only). */
export const WESTARA_SOURCE_CODE_URL = "https://github.com/westara/westara";

/** Public issue tracker for self-hosted installs (replaces SaaS feedback DB). */
export const WESTARA_ISSUES_URL = "https://github.com/westara/westara/issues";

/** In-app Hilfe & Lernen. The account menu opens this, not the marketing site. */
export const WESTARA_HELP_LEARN_HREF = "/help";

/** Header release pill and any other chrome that should open Über Westara. */
export const CAPTAIN_OPEN_ABOUT_EVENT = "captain:open-about";

export function openCaptainAbout(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_ABOUT_EVENT));
}

/** About rows. Hrefs come from `appLegalPageHrefs` so the locale is not fixed. */
export const WESTARA_ABOUT_LEGAL_LINKS = [
  { id: "imprint" },
  { id: "privacy" },
  { id: "terms" },
] as const;

export type WestaraAboutLegalLinkId =
  (typeof WESTARA_ABOUT_LEGAL_LINKS)[number]["id"];

export const ACCOUNT_HELP_ITEM_IDS = [
  "whatsNew",
  "sendFeedback",
  "aboutWestara",
] as const;

/** Same in every locale. The year is the calendar year at render. */
export function formatWestaraCopyright(year: number): string {
  return `© ${year} Westara GbR`;
}

export type WestaraAboutDevice = "desktop" | "phone";

export type WestaraAboutCopyLabels = {
  browser: string;
  device: string;
  desktop: string;
  phone: string;
  language: string;
};

export function buildWestaraAboutCopyPayload(input: {
  productVersion: string;
  buildLine: string;
  userAgent: string;
  device: WestaraAboutDevice;
  locale: string;
  labels: WestaraAboutCopyLabels;
}): string {
  const deviceLabel =
    input.device === "phone" ? input.labels.phone : input.labels.desktop;
  return [
    WESTARA_SOFTWARE_NAME,
    input.productVersion,
    input.buildLine,
    `${input.labels.browser}: ${input.userAgent}`,
    `${input.labels.device}: ${deviceLabel}`,
    `${input.labels.language}: ${input.locale}`,
  ].join("\n");
}
