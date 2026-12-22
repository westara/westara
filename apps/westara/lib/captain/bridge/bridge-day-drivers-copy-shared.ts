/** Pure product-locale day-driver templates — HMR-safe fallbacks when next-intl catalog lags. */

import type { CaptainLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

export type BridgeDayDriversCopyTemplates = {
  dayDriversOne: string;
  dayDriversTwo: string;
  dayDriversAria: string;
  dayDriverOpenAria: string;
};

const TEMPLATES: Record<CaptainLocale, BridgeDayDriversCopyTemplates> = {
  en: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Holdings that drove today's change: {line}",
    dayDriverOpenAria: "Open {symbol} in Holdings",
  },
  de: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria:
      "Positionen mit dem größten Anteil am Tagesergebnis: {line}",
    dayDriverOpenAria: "{symbol} in Positionen öffnen",
  },
  es: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Posiciones que han marcado el cambio de hoy: {line}",
    dayDriverOpenAria: "Abrir {symbol} en Posiciones",
  },
  fr: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Positions qui ont marqué la variation du jour : {line}",
    dayDriverOpenAria: "Ouvrir {symbol} dans Positions",
  },
  it: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria:
      "Posizioni che hanno determinato la variazione odierna: {line}",
    dayDriverOpenAria: "Apri {symbol} in Posizioni",
  },
  pt: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Posições que determinaram a variação de hoje: {line}",
    dayDriverOpenAria: "Abrir {symbol} em Posições",
  },
  nl: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Posities die de verandering van vandaag bepaalden: {line}",
    dayDriverOpenAria: "{symbol} openen in Posities",
  },
  da: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Positioner der drev dagens ændring: {line}",
    dayDriverOpenAria: "Åbn {symbol} under Positioner",
  },
  pl: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Pozycje, które dały dzisiejszą zmianę: {line}",
    dayDriverOpenAria: "Otwórz {symbol} w Pozycjach",
  },
  el: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Θέσεις που οδήγησαν τη σημερινή μεταβολή: {line}",
    dayDriverOpenAria: "Άνοιγμα {symbol} στις Θέσεις",
  },
  ru: {
    dayDriversOne: "{symbol}",
    dayDriversTwo: "{a} · {b}",
    dayDriversAria: "Позиции, которые определили сегодняшнее изменение: {line}",
    dayDriverOpenAria: "Открыть {symbol} в Позициях",
  },
};

export function bridgeDayDriversCopyTemplates(
  locale: CaptainLocale,
): BridgeDayDriversCopyTemplates {
  return TEMPLATES[locale] ?? TEMPLATES.en;
}

export function formatBridgeDayDriversOne(
  locale: CaptainLocale,
  symbol: string,
): string {
  return formatMessage(bridgeDayDriversCopyTemplates(locale).dayDriversOne, {
    symbol,
  });
}

export function formatBridgeDayDriversTwo(
  locale: CaptainLocale,
  a: string,
  b: string,
): string {
  return formatMessage(bridgeDayDriversCopyTemplates(locale).dayDriversTwo, {
    a,
    b,
  });
}

export function formatBridgeDayDriversAria(
  locale: CaptainLocale,
  line: string,
): string {
  return formatMessage(bridgeDayDriversCopyTemplates(locale).dayDriversAria, {
    line,
  });
}

export function formatBridgeDayDriverOpenAria(
  locale: CaptainLocale,
  symbol: string,
): string {
  return formatMessage(
    bridgeDayDriversCopyTemplates(locale).dayDriverOpenAria,
    { symbol },
  );
}

export function joinBridgeDayDriverSymbols(symbols: readonly string[]): string {
  return symbols.filter((symbol) => symbol.trim().length > 0).join(" · ");
}
