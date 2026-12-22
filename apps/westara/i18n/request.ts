import helpDa from "@captain/marketing-shared/content/help-da.json";
import helpDe from "@captain/marketing-shared/content/help-de.json";
import helpEl from "@captain/marketing-shared/content/help-el.json";
import helpEn from "@captain/marketing-shared/content/help-en.json";
import helpEs from "@captain/marketing-shared/content/help-es.json";
import helpFr from "@captain/marketing-shared/content/help-fr.json";
import helpIt from "@captain/marketing-shared/content/help-it.json";
import helpNl from "@captain/marketing-shared/content/help-nl.json";
import helpPl from "@captain/marketing-shared/content/help-pl.json";
import helpPt from "@captain/marketing-shared/content/help-pt.json";
import helpRu from "@captain/marketing-shared/content/help-ru.json";
import { getRequestConfig } from "next-intl/server";

import { isFullProductUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { buildMarketingAuthChromeOverlay } from "@/lib/i18n/auth-funnel-from-marketing-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { deepMergeMessages } from "@/lib/i18n/deep-merge-messages-shared";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";

/** Static imports so Help catalog invalidates when the JSON changes. */
function loadHelpContent(locale: CaptainLocale) {
  if (locale === "de") return helpDe;
  if (locale === "es") return helpEs;
  if (locale === "fr") return helpFr;
  if (locale === "it") return helpIt;
  if (locale === "pt") return helpPt;
  if (locale === "nl") return helpNl;
  if (locale === "da") return helpDa;
  if (locale === "pl") return helpPl;
  if (locale === "ru") return helpRu;
  if (locale === "el") return helpEl;
  return helpEn;
}

export default getRequestConfig(async () => {
  const locale = await resolveRequestAppLocale();
  // Full product catalogs: all 11 marketing locales. Funnel overlays unused.
  const baseLocale: CaptainLocale = isFullProductUiLocale(locale)
    ? locale
    : "en";
  // Static catalog (same as Help) so Turbopack invalidates when JSON changes.
  const helpContent = loadHelpContent(baseLocale);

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
