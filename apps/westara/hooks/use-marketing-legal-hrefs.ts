"use client";

import type { MarketingLegalHrefs } from "@captain/marketing-shared";
import { useLocale } from "next-intl";
import { useMemo } from "react";
import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { getClientLegalHrefsWithHandoff } from "@/lib/deployment/legal-hrefs-client";

/**
 * Absolute marketing legal URLs for the current UI language + theme preference.
 * Open in a new tab — proxy on www persists `?theme=` / `?locale=` to cookies.
 */
export function useMarketingLegalHrefs(): MarketingLegalHrefs {
  const locale = useLocale();
  const { preference } = useCaptainTheme();

  return useMemo(
    () =>
      getClientLegalHrefsWithHandoff({
        theme: preference,
        locale,
      }),
    [locale, preference],
  );
}
