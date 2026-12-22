"use client";

import { useLocale } from "next-intl";
import { useMemo } from "react";
import {
  buildEtoroConnectCopy,
  type EtoroConnectCopy,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export function useEtoroConnectCopy(): EtoroConnectCopy {
  const locale = useLocale();
  return useMemo(() => {
    const resolved = normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
    return buildEtoroConnectCopy(resolved === "de" ? "de" : "en");
  }, [locale]);
}
