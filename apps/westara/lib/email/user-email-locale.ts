import "server-only";

import { getUserLocale } from "@/lib/captain/profile/user-settings";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

/**
 * Stored profile language (`user_settings.locale`) of a known user. Falls back when the lookup
 * fails so a locale read never blocks a send.
 */
export async function resolveUserEmailLocale(
  userId: string | null | undefined,
  fallback: AppRequestLocale = "en",
): Promise<AppRequestLocale> {
  if (!userId) return fallback;
  try {
    return await getUserLocale(userId);
  } catch {
    return fallback;
  }
}
