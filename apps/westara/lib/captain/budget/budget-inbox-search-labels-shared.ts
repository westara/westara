/**
 * Category labels the Year-All server scan matches.
 * Same resolver as the inbox column. Not imported by the client bundle.
 */

import { resolveBudgetCategoryLabel } from "@/lib/captain/budget/budget-category-label-shared";
import {
  CAPTAIN_LOCALES,
  type CaptainLocale,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

type Catalog = {
  budget?: Record<string, unknown>;
  cash?: Record<string, unknown>;
};

function messageAt(root: unknown, key: string): string {
  const parts = key.split(".");
  let cur: unknown = root;
  for (const part of parts) {
    if (!cur || typeof cur !== "object" || !(part in cur)) return key;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" ? cur : key;
}

function labelForLocale(category: string, locale: CaptainLocale): string {
  const messages = productMessagesForLocale(locale) as Catalog;
  return resolveBudgetCategoryLabel(
    category,
    (key) => messageAt(messages.budget, key),
    (key) => messageAt(messages.cash, key),
  );
}

/**
 * One locale when the request has one (matches the captain's column).
 * Otherwise every product locale, so a caller without a locale still hits
 * "Lebensmittel" the same way the German inbox does.
 */
export function budgetInboxSearchCategoryLabel(
  category: string,
  locale?: string | null,
): string {
  const one = normalizeCaptainLocale(locale);
  const locales: readonly CaptainLocale[] = one ? [one] : CAPTAIN_LOCALES;
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const loc of locales) {
    const label = labelForLocale(category, loc).trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels.join("\n");
}
