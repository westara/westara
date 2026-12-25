import { getRequestConfig } from "next-intl/server";

import { isFullProductUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { buildMarketingAuthChromeOverlay } from "@/lib/i18n/auth-funnel-from-marketing-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { deepMergeMessages } from "@/lib/i18n/deep-merge-messages-shared";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";

/** Per-locale dynamic import so cold serverless boots don't parse all 11 (~3.7 MB) catalogs. */
async function loadHelpContent(locale: CaptainLocale) {
  switch (locale) {
    case "de":
      return (await import("@captain/marketing-shared/content/help-de.json"))
        .default;
    case "es":
      return (await import("@captain/marketing-shared/content/help-es.json"))
        .default;
    case "fr":
      return (await import("@captain/marketing-shared/content/help-fr.json"))
        .default;
    case "it":
      return (await import("@captain/marketing-shared/content/help-it.json"))
        .default;
    case "pt":
      return (await import("@captain/marketing-shared/content/help-pt.json"))
        .default;
    case "nl":
      return (await import("@captain/marketing-shared/content/help-nl.json"))
        .default;
    case "da":
      return (await import("@captain/marketing-shared/content/help-da.json"))
        .default;
    case "pl":
      return (await import("@captain/marketing-shared/content/help-pl.json"))
        .default;
    case "ru":
      return (await import("@captain/marketing-shared/content/help-ru.json"))
        .default;
    case "el":
      return (await import("@captain/marketing-shared/content/help-el.json"))
        .default;
    default:
      return (await import("@captain/marketing-shared/content/help-en.json"))
        .default;
  }
}

export default getRequestConfig(async () => {
  const locale = await resolveRequestAppLocale();
  // Full product catalogs: all 11 marketing locales. Funnel overlays unused.
  const baseLocale: CaptainLocale = isFullProductUiLocale(locale)
    ? locale
    : "en";
  const helpContent = await loadHelpContent(baseLocale);

  let messages: Record<string, unknown> = {
    ...(productMessagesForLocale(baseLocale) as Record<string, unknown>),
    helpContent,
  };

  if (!isFullProductUiLocale(locale)) {
    // Chrome + previews from marketing SSOT.
    messages = deepMergeMessages(
      messages,
      buildMarketingAuthChromeOverlay(locale),
    );
  }

  return {
    locale,
    messages,
  };
});
