/**
 * Pick the product message catalog for a captain locale.
 * Funnel-only locales fall back to English via normalizeCaptainLocale.
 */
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";
import daMessages from "@/messages/da.json";
import deMessages from "@/messages/de.json";
import elMessages from "@/messages/el.json";
import enMessages from "@/messages/en.json";
import esMessages from "@/messages/es.json";
import frMessages from "@/messages/fr.json";
import itMessages from "@/messages/it.json";
import nlMessages from "@/messages/nl.json";
import plMessages from "@/messages/pl.json";
import ptMessages from "@/messages/pt.json";
import ruMessages from "@/messages/ru.json";

type ProductMessages = typeof enMessages;

const CATALOG: Record<CaptainLocale, ProductMessages> = {
  en: enMessages,
  de: deMessages,
  es: esMessages as unknown as ProductMessages,
  fr: frMessages as unknown as ProductMessages,
  it: itMessages as unknown as ProductMessages,
  pt: ptMessages as unknown as ProductMessages,
  nl: nlMessages as unknown as ProductMessages,
  da: daMessages as unknown as ProductMessages,
  pl: plMessages as unknown as ProductMessages,
  el: elMessages as unknown as ProductMessages,
  ru: ruMessages as unknown as ProductMessages,
};

export function productMessagesForLocale(
  locale: string | null | undefined,
): ProductMessages {
  const resolved = normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
  return CATALOG[resolved] ?? enMessages;
}
