"use client";

import { useLocale } from "next-intl";
import { useMemo } from "react";

import {
  type BtcWatchCopy,
  buildBtcWatchCopy,
} from "@/lib/captain/btc-watch/btc-watch-copy-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export function useBtcWatchCopy(): BtcWatchCopy {
  const locale = useLocale();
  return useMemo(() => {
    const resolved = normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
    return buildBtcWatchCopy(resolved === "de" ? "de" : "en");
  }, [locale]);
}
