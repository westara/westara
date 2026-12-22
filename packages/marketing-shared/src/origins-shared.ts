/**
 * Origin normalization — pure, no process.env.
 * Callers pass NEXT_PUBLIC_CAPTAIN_APP_URL / CAPTAIN_APP_URL from their runtime.
 */

import {
  DEFAULT_MARKETING_SITE_ORIGIN,
  DEFAULT_PRODUCT_APP_ORIGIN,
} from "./paths-shared";

/** Strip trailing slash; return empty string if invalid/blank. */
export function normalizeOrigin(raw: string | null | undefined): string {
  const value = raw?.trim();
  if (!value) return "";
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function resolveProductAppOrigin(
  envValue: string | null | undefined,
  fallback: string = DEFAULT_PRODUCT_APP_ORIGIN,
): string {
  return normalizeOrigin(envValue) || normalizeOrigin(fallback) || fallback;
}

export function resolveMarketingSiteOrigin(
  envValue: string | null | undefined,
  fallback: string = DEFAULT_MARKETING_SITE_ORIGIN,
): string {
  return normalizeOrigin(envValue) || normalizeOrigin(fallback) || fallback;
}

/**
 * Join origin + path (+ optional query). Path must start with `/`.
 * Relative mode: pass origin `""` to get same-origin relative URLs.
 */
export function joinOriginPath(
  origin: string,
  path: string,
  query?: Record<string, string | null | undefined>,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value == null || value === "") continue;
      params.set(key, value);
    }
  }
  const qs = params.toString();
  const pathWithQuery = qs ? `${normalizedPath}?${qs}` : normalizedPath;

  const base = normalizeOrigin(origin);
  if (!base) return pathWithQuery;
  return `${base}${pathWithQuery}`;
}
