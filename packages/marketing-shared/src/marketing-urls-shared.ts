/**
 * Absolute (or relative) URLs for apps/marketing-web pages.
 * Product cutover and "back to site" links use these — never hard-code www paths.
 */

import { joinOriginPath } from "./origins-shared";
import { MARKETING_PATHS, type MarketingPageId } from "./paths-shared";
import {
  CAPTAIN_THEME_QUERY_PARAM,
  type CaptainThemePreference,
  parseThemePreference,
} from "./theme-shared";

export type MarketingUrlThemeOptions = {
  theme?: CaptainThemePreference | string | null;
};

function themeQuery(
  theme: CaptainThemePreference | string | null | undefined,
): string | undefined {
  return parseThemePreference(theme) ?? undefined;
}

export function marketingPageUrl(
  marketingOrigin: string,
  page: MarketingPageId,
  query?: Record<string, string | null | undefined>,
): string {
  return joinOriginPath(marketingOrigin, MARKETING_PATHS[page], query);
}

export function marketingHomeUrl(
  marketingOrigin: string,
  options?: MarketingUrlThemeOptions,
): string {
  return marketingPageUrl(marketingOrigin, "home", {
    [CAPTAIN_THEME_QUERY_PARAM]: themeQuery(options?.theme),
  });
}

export function marketingPlansUrl(
  marketingOrigin: string,
  options?: MarketingUrlThemeOptions,
): string {
  return marketingPageUrl(marketingOrigin, "plans", {
    [CAPTAIN_THEME_QUERY_PARAM]: themeQuery(options?.theme),
  });
}

export function marketingHelpUrl(
  marketingOrigin: string,
  options?: {
    q?: string | null;
    item?: string | null;
  } & MarketingUrlThemeOptions,
): string {
  return marketingPageUrl(marketingOrigin, "help", {
    q: options?.q ?? undefined,
    item: options?.item ?? undefined,
    [CAPTAIN_THEME_QUERY_PARAM]: themeQuery(options?.theme),
  });
}

/** Public press kit (`/press`). */
export function marketingPressKitUrl(
  marketingOrigin: string,
  options?: MarketingUrlThemeOptions,
): string {
  return marketingPageUrl(marketingOrigin, "press", {
    [CAPTAIN_THEME_QUERY_PARAM]: themeQuery(options?.theme),
  });
}

/** @deprecated Prefer `marketingPressKitUrl`. */
export function marketingBrandKitUrl(
  marketingOrigin: string,
  options?: MarketingUrlThemeOptions,
): string {
  return marketingPressKitUrl(marketingOrigin, options);
}
