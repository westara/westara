"use client";

import type { MarketingLegalHrefs } from "@captain/marketing-shared";
import { useLocale } from "next-intl";
import { useMemo } from "react";

import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { appLegalPageHrefs } from "@/lib/captain/legal/app-legal-hrefs";
import { getClientMarketingOrigin } from "@/lib/deployment/legal-hrefs-client";

/** Marketing legal URLs for the current UI language and theme. */
export function useAppLegalPageHrefs(): MarketingLegalHrefs {
  const locale = useLocale();
  const { preference } = useCaptainTheme();

  return useMemo(
    () => appLegalPageHrefs(locale, getClientMarketingOrigin(), preference),
    [locale, preference],
  );
}
