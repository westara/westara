/**
 * Pure helper: after auth, map funnel-only locales onto the product UI catalog.
 */

import {
  type AppRequestLocale,
  isFullProductUiLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

/**
 * Returns the product locale to persist after sign-in, or null when no change
 * is needed (already a full product locale or missing).
 */
export function productLocaleAfterAuth(
  appLocale: AppRequestLocale | null | undefined,
): CaptainLocale | null {
  if (!appLocale) return null;
  if (isFullProductUiLocale(appLocale)) return null;
  return toCaptainUiLocale(appLocale);
}
