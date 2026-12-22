"use client";

import { useLocale } from "next-intl";
import { useMemo } from "react";
import {
  buildIbkrConnectCopy,
  type IbkrConnectCopy,
} from "@/lib/captain/ibkr-connect/ibkr-connect-copy-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export function useIbkrConnectCopy(): IbkrConnectCopy {
  const locale = useLocale();
  return useMemo(() => {
    const resolved = normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
    return buildIbkrConnectCopy(resolved === "de" ? "de" : "en");
  }, [locale]);
}
