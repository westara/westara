"use client";

import { useLocale } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { useDeployment } from "@/hooks/use-deployment";
import {
  buildHelpFaqSections,
  buildHelpResources,
  type HelpContentPayload,
  PRODUCT_HELP_SURFACE,
} from "@/lib/captain/core/help-faq-loader";
import { loadHelpContentForLocale } from "@/lib/i18n/help-content-client";

type UseHelpFaqOptions = {
  /** Load the locale catalog. Closed search stays off so Übersicht does not fetch it. */
  enabled: boolean;
};

/**
 * In-app Help & Learn library — full product surface for this deployment mode.
 * SaaS hides sovereign-only and lab (easter egg) guides.
 * All core depths (everyday + advanced) are shown — no UI depth filter.
 * The catalog is not on the root client message payload.
 */
export function useHelpFaq({ enabled }: UseHelpFaqOptions) {
  const locale = useLocale();
  const { mode, mcpConnectorEnabled } = useDeployment();
  const productMode = mode === "sovereign" ? "sovereign" : "saas";
  const hideMcpHelp =
    productMode === "sovereign" && mcpConnectorEnabled !== true;
  const [payload, setPayload] = useState<HelpContentPayload | null>(null);
  const [loadedLocale, setLoadedLocale] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void loadHelpContentForLocale(locale).then(
      (next) => {
        if (!cancelled) {
          setPayload(next);
          setLoadedLocale(locale);
        }
      },
      () => {
        if (!cancelled) {
          setPayload(null);
          setLoadedLocale(locale);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, locale]);

  const loading = enabled && loadedLocale !== locale;

  return useMemo(() => {
    if (!payload) {
      return { sections: [], resources: [], loading };
    }
    return {
      sections: buildHelpFaqSections(
        payload,
        PRODUCT_HELP_SURFACE,
        "all",
        productMode,
        false,
        hideMcpHelp,
      ),
      resources: buildHelpResources(
        payload,
        PRODUCT_HELP_SURFACE,
        "all",
        productMode,
        false,
      ),
      loading,
    };
  }, [loading, payload, productMode, hideMcpHelp]);
}
