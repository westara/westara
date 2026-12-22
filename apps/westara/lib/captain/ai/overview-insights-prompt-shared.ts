/**
 * Model payload + system prompt for Übersicht fact phrasing (P3 §6).
 * Pure so tests can prove what is (and is not) sent.
 *
 * Sent: fact id, kind, built-in category label in the user's language, month
 * name, the finished number string. Never: payees, contract or instrument
 * names, account or person names, custom category labels, IBANs, raw rows.
 */

import {
  formatOverviewFactNumber,
  formatOverviewMonth,
  normalizeOverviewNumberText,
} from "@/lib/captain/ai/overview-insights-copy-shared";
import type {
  OverviewFact,
  OverviewFactKind,
} from "@/lib/captain/ai/overview-insights-shared";

export type OverviewPhrasingLocale = "de" | "en";

export function isOverviewPhrasingLocale(
  locale: string,
): locale is OverviewPhrasingLocale {
  return locale === "de" || locale === "en";
}

export type OverviewPhrasingItem = {
  id: string;
  kind: OverviewFactKind;
  category?: string;
  month?: string;
  number: string;
};

/**
 * Facts with a custom category label stay template-only (free text could
 * contain names), so they are left out of the payload.
 */
export function buildOverviewPhrasingItems(
  facts: readonly OverviewFact[],
  options: {
    currency: string;
    formatLocale: string;
    builtInCategoryLabel: (categoryKey: string) => string | null;
  },
): OverviewPhrasingItem[] {
  const items: OverviewPhrasingItem[] = [];
  for (const fact of facts) {
    if (fact.labels.customCategory) continue;
    // The week line names category euro changes. A paraphrase drops them.
    if (fact.kind === "week_spend_composition") continue;
    // The price line names a security. That name stays in the template.
    if (fact.kind === "price_move_30d") continue;
    const item: OverviewPhrasingItem = {
      id: fact.id,
      kind: fact.kind,
      number: normalizeOverviewNumberText(
        formatOverviewFactNumber(fact, options),
      ),
    };
    if (
      fact.kind === "category_over_plan" ||
      fact.kind === "category_pace_soft_cap"
    ) {
      const key = fact.labels.categoryKey;
      const label = key ? options.builtInCategoryLabel(key) : null;
      if (!label) continue;
      item.category = label;
      if (fact.kind === "category_over_plan" && fact.period) {
        item.month = formatOverviewMonth(fact.period, options.formatLocale);
      }
    }
    items.push(item);
  }
  return items;
}

const SYSTEM_DE = [
  "Du formulierst kurze Hinweise für eine Finanzübersicht. Die Zahlen sind fertig berechnet.",
  "Regeln:",
  "- Genau ein Satz pro Hinweis, höchstens 120 Zeichen, Vergangenheit oder Gegenwart.",
  "- Neutral zur Ansicht: kein Possessivpronomen für die Daten (nicht dein, deine, deinem, deinen, deiner, deines), keine Personennamen. Schreibe „der Plan“, „Abos“, „die Anlagen“.",
  "- Übernimm jede gegebene Zahl exakt so, wie sie geliefert wird, und schreibe keine anderen Ziffern.",
  "- Beschreibe, rate nicht. Verboten: solltest, empfehlen, absetzbar, zu viel, kaufen, verkaufen.",
  "- Keine Produkt- oder Anbieternamen, keine Dringlichkeit, keine Wertung.",
  "- Nur reiner Text, kein Markdown. Antworte auf Deutsch.",
  "Gib für jede id genau ein Element { id, text } zurück.",
].join("\n");

const SYSTEM_EN = [
  "You phrase short notes for a finance overview. The numbers are already computed.",
  "Rules:",
  "- Exactly one sentence per note, at most 120 characters, past or present tense.",
  '- View-neutral: no possessive for the data (never "your"), no person names. Write "the plan", "subscriptions", "the investments".',
  "- Use every given number string exactly as given, and write no other digits.",
  "- Describe, don't prescribe. Forbidden: should, recommend, deductible, too much, buy, sell.",
  "- No product or provider names, no urgency, no judgement.",
  "- Plain text only, no markdown. Answer in English.",
  "Return exactly one item { id, text } per id.",
].join("\n");

export function overviewPhrasingSystemPrompt(
  locale: OverviewPhrasingLocale,
): string {
  return locale === "de" ? SYSTEM_DE : SYSTEM_EN;
}

const KIND_HINT: Record<OverviewFactKind, { de: string; en: string }> = {
  week_spend_composition: {
    de: "Betriebsausgaben der letzten sieben Tage gegenüber den sieben Tagen davor, in Prozent. Eine Kategorie nennt den Euro-Unterschied, keine Anzahl von Buchungen. Keine Händlernamen.",
    en: "Operating spend over the last seven days versus the seven days before, as a percent. A category names the euro change, not a count of bookings. No merchant names.",
  },
  category_pace_soft_cap: {
    de: "Ausgaben einer Kategorie liegen in den letzten sieben Tagen über dem anteiligen Plan. Nur der Betrag über dem Plan.",
    en: "Spending in a category is over the pro-rated plan for the last seven days, by the amount.",
  },
  category_over_plan: {
    de: "Ausgaben einer Kategorie lagen im Monat über dem Plan, um den Betrag.",
    en: "Spending in a category was over plan in the month, by the amount.",
  },
  contracts_due_cluster: {
    de: "Laufende Verträge in Euro pro Monat. Die Zahl ist die Monatssumme, keine Prüfung und kein Kündigen.",
    en: "Active contracts in money per month. The number is the monthly total, not a review and not a cancellation.",
  },
  subscriptions_yearly: {
    de: "Abos laufen weiter; Summe pro Jahr laut letzter Abbuchung.",
    en: "Subscriptions keep running; yearly total based on the last debit.",
  },
  price_move_30d: {
    de: "Die größte Kursbewegung einer Position in 30 Tagen, in Euro auf dem heutigen Bestand. Kein Wertpapiername.",
    en: "The largest 30-day price move of one holding, in money on today's position. No security name.",
  },
};

export function overviewPhrasingUserPrompt(
  items: readonly OverviewPhrasingItem[],
  locale: OverviewPhrasingLocale,
): string {
  const facts = items.map((item) => ({
    id: item.id,
    meaning: KIND_HINT[item.kind][locale],
    ...(item.category ? { category: item.category } : {}),
    ...(item.month ? { month: item.month } : {}),
    number: item.number,
  }));
  return JSON.stringify({ facts });
}
