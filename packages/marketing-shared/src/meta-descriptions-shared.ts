/**
 * Per-page, per-locale marketing meta descriptions.
 * Values live in content/meta-descriptions.json .
 * After review, replace that one file with the reviewed pack.
 * This module does not invent copy: a missing locale uses the caller fallback
 * (the same source the page already used).
 */
import catalog from "../content/meta-descriptions.json";

import { splitMarketingLocalePath } from "./locale-path-shared";
import {
  DEFAULT_MARKETING_LOCALE,
  parseMarketingLocale,
} from "./locale-shared";

export type MarketingMetaDescriptionEntry = {
  url?: string;
  description?: string;
  chars?: number;
  current?: string;
  current_chars?: number;
  claims?: string;
  notes?: string;
};

export type MarketingMetaDescriptionCatalog = {
  meta?: {
    source?: string;
    status?: string;
    locales?: string[];
    length_rule?: string;
  };
  pages: Record<string, Partial<Record<string, MarketingMetaDescriptionEntry>>>;
};

export const MARKETING_META_DESCRIPTIONS =
  catalog as MarketingMetaDescriptionCatalog;

/** Bare marketing path (`/de/plans` → `/plans`). */
export function marketingMetaDescriptionBarePath(path: string): string {
  return splitMarketingLocalePath(path).path;
}

/**
 * Description for one page + locale.
 * Prefers `pages[path][locale].description` when non-empty, otherwise
 * `options.fallback` (existing page copy), otherwise the English JSON value.
 */
export function marketingMetaDescription(
  path: string,
  locale: string | null | undefined,
  options?: { fallback?: string },
): string {
  const bare = marketingMetaDescriptionBarePath(path);
  const parsed = parseMarketingLocale(locale) ?? DEFAULT_MARKETING_LOCALE;
  const page = MARKETING_META_DESCRIPTIONS.pages[bare];
  const fromFile = page?.[parsed]?.description?.trim() ?? "";
  if (fromFile) return fromFile;
  const fallback = options?.fallback?.trim() ?? "";
  if (fallback) return fallback;
  return page?.en?.description?.trim() ?? "";
}
