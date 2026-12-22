/**
 * Cache policy for the public legal-operator identity (`/api/legal/operator`).
 *
 * The identity changes only when Ops saves it, so one hour is fresh enough for
 * Imprint/Privacy/Terms and lets Neon prod scale to zero between real traffic
 * (cost review 26.11.2026: a 15 s TTL + 60 s CDN cache caused a DB query about
 * once a minute, 24/7). A failed DB read is cached only briefly in app memory
 * (60 s) and is served as a non-cacheable 503 so a blip can't pin catalog
 * defaults for an hour.
 */
export const LEGAL_OPERATOR_CACHE_TTL_MS = 60 * 60 * 1000;
/** Marketing-web `fetch(..., { next: { revalidate } })` window, in seconds. */
export const LEGAL_OPERATOR_REVALIDATE_SECONDS = 3600;
export const LEGAL_OPERATOR_FALLBACK_TTL_MS = 60 * 1000;

/**
 * SWR is capped at 5 min: a long SWR chained with marketing's data cache let
 * an old Imprint survive ~a day on a quiet site.
 * Without the purge on save (LEGAL.md), worst case, all layers in a row: app memory ≤ 1 h →
 * CDN ≤ 1 h + 5 min → marketing data cache ≤ 1 h + one stale render, so
 * ≈ 3 h 05 min; usually ≤ 2 h.
 */
export const LEGAL_OPERATOR_SWR_SECONDS = 300;
export const LEGAL_OPERATOR_CACHE_CONTROL = `public, max-age=300, s-maxage=3600, stale-while-revalidate=${LEGAL_OPERATOR_SWR_SECONDS}`;
/** DB-failure fallback (served as 503): never cached by browser, CDN or Next. */
export const LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL = "no-store";

export function legalOperatorCacheControl(resolved: {
  fallback?: boolean;
}): string {
  return resolved.fallback
    ? LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL
    : LEGAL_OPERATOR_CACHE_CONTROL;
}

/**
 * Purge on save. One tag names the identity in every cache layer: the Next
 * data cache on marketing (`fetch` tag + `revalidateTag`) and the Vercel CDN
 * (`Vercel-Cache-Tag` on `/api/legal/operator`).
 */
export const LEGAL_OPERATOR_CACHE_TAG = "legal-operator";
/** Marketing-web hook the product app calls after an Ops save. */
export const LEGAL_OPERATOR_REVALIDATE_HOOK_PATH =
  "/api/revalidate/legal-operator";
