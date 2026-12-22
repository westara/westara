"use client";

import { useLocale } from "next-intl";

import {
  type AppRequestLocale,
  formatLocaleForAppRequestLocale,
  normalizeAppRequestLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

export function useFormatLocale(): string {
  const localeRaw = useLocale();
  const appLocale = normalizeAppRequestLocale(localeRaw);
  if (appLocale) {
    return formatLocaleForAppRequestLocale(appLocale as AppRequestLocale);
  }
  return formatLocaleForUiLocale(toCaptainUiLocale(localeRaw));
}
