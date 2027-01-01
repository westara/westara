"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";

import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  captainFetchErrorFromResult,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  type AppRequestLocale,
  isFullProductUiLocale,
  normalizeAppRequestLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  clearCaptainLocalePreference,
  persistCaptainLocalePreference,
} from "@/lib/i18n/locale-preference-client";

export function useCaptainLocale() {
  const localeRaw = useLocale();
  const appLocale: AppRequestLocale =
    normalizeAppRequestLocale(localeRaw) ?? "en";
  /** Product catalog — funnel-only cookies map to English product UI. */
  const locale: CaptainLocale = toCaptainUiLocale(appLocale);
  const router = useRouter();
  const { status } = useSession();
  const t = useTranslations("profile.language");
  const { toastCaptainError } = useCaptainErrorToast();
  const [pending, setPending] = useState(false);
  const inFlightRef = useRef(false);

  const selectLocale = useCallback(
    async (next: AppRequestLocale | CaptainLocale) => {
      if (next === appLocale || inFlightRef.current) return;

      inFlightRef.current = true;
      setPending(true);
      persistCaptainLocalePreference(next);

      try {
        // Marketing-only funnel locales: cookie is enough (no profile column).
        if (!isFullProductUiLocale(next)) {
          router.refresh();
          return;
        }

        // Signed out (login/sign-up): the cookie is enough, no PATCH to 401.
        if (status === "unauthenticated") {
          router.refresh();
          return;
        }

        const result = await captainFetchResult("/api/settings/locale", {
          method: "PATCH",
          body: JSON.stringify({ locale: next }),
        });
        // 401 = signed-out chrome (login/sign-up): cookie alone is enough.
        if (!result.ok && result.status === 401) {
          router.refresh();
          return;
        }
        if (!result.ok) {
          clearCaptainLocalePreference();
          persistCaptainLocalePreference(appLocale);
          toastCaptainError(
            t("saveFailed"),
            captainFetchErrorFromResult(result),
          );
          return;
        }
        router.refresh();
      } catch (err) {
        clearCaptainLocalePreference();
        persistCaptainLocalePreference(appLocale);
        toastCaptainError(t("saveFailed"), err);
      } finally {
        inFlightRef.current = false;
        setPending(false);
      }
    },
    [appLocale, router, status, t, toastCaptainError],
  );

  return { locale, appLocale, selectLocale, pending };
}
