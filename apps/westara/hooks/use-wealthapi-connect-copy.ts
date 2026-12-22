"use client";

import { useLocale } from "next-intl";
import { useMemo } from "react";
import {
  buildWealthapiConnectCopy,
  type WealthapiConnectCopy,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-copy-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export function useWealthapiConnectCopy(): WealthapiConnectCopy {
  const locale = useLocale();
  return useMemo(() => {
    const resolved = normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
    return buildWealthapiConnectCopy(resolved === "de" ? "de" : "en");
  }, [locale]);
}
