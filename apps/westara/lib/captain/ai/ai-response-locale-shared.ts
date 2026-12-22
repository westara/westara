/** Model prompt lines: reply in the captain's app UI language (all product locales). */

import {
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

const LOCALE_LANGUAGE_NAMES: Record<CaptainLocale, string> = {
  en: "English",
  de: "German",
  es: "Spanish",
  fr: "French",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  da: "Danish",
  pl: "Polish",
  el: "Greek",
  ru: "Russian",
};

export function captainLocaleForAi(
  locale: string | null | undefined,
): CaptainLocale {
  return normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
}

/** One system-prompt line: user-visible model text follows app locale. */
export function aiModelWriteInLanguageLine(locale: CaptainLocale): string {
  if (locale === "de") {
    return "Antworte auf Deutsch (App-Sprache des Captains), es sei denn der Mandant schreibt klar in einer anderen Sprache.";
  }
  const language = LOCALE_LANGUAGE_NAMES[locale];
  return `Write all user-visible text in ${language} (the captain's app language), unless the user clearly writes in another language.`;
}

/** Short user-message tail for insight generation requests. */
export function aiInsightsUserPromptTail(locale: CaptainLocale): string {
  if (locale === "de") {
    return "Ruhig, ermutigend, keine Floskeln. Alles auf Deutsch.";
  }
  const language = LOCALE_LANGUAGE_NAMES[locale];
  return `Calm, encouraging, no filler. Write in ${language} only.`;
}
