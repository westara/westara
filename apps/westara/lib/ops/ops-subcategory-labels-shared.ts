/**
 * Subcategory labels for the Ops preview, in every captain locale.
 * Snippets are the source. Captains do not read these yet.
 */

import { currentBudgetSubcategoryKey } from "@/lib/captain/budget/budget-subcategories-shared";
import { CAPTAIN_LOCALES, type CaptainLocale } from "@/lib/i18n/config";
import da from "@/lib/i18n/namespace-snippets/budget-subcategories-da.json";
import de from "@/lib/i18n/namespace-snippets/budget-subcategories-de.json";
import el from "@/lib/i18n/namespace-snippets/budget-subcategories-el.json";
import en from "@/lib/i18n/namespace-snippets/budget-subcategories-en.json";
import es from "@/lib/i18n/namespace-snippets/budget-subcategories-es.json";
import fr from "@/lib/i18n/namespace-snippets/budget-subcategories-fr.json";
import it from "@/lib/i18n/namespace-snippets/budget-subcategories-it.json";
import nl from "@/lib/i18n/namespace-snippets/budget-subcategories-nl.json";
import pl from "@/lib/i18n/namespace-snippets/budget-subcategories-pl.json";
import pt from "@/lib/i18n/namespace-snippets/budget-subcategories-pt.json";
import ru from "@/lib/i18n/namespace-snippets/budget-subcategories-ru.json";

type LabelBag = Record<string, string>;

function bag(file: { budget: { subcategories: LabelBag } }): LabelBag {
  return file.budget.subcategories;
}

const BAGS: Record<CaptainLocale, LabelBag> = {
  en: bag(en),
  de: bag(de),
  es: bag(es),
  fr: bag(fr),
  it: bag(it),
  pt: bag(pt),
  nl: bag(nl),
  da: bag(da),
  pl: bag(pl),
  el: bag(el),
  ru: bag(ru),
};

export function opsSubcategoryLabel(
  key: string,
  locale: CaptainLocale,
): string {
  const current = currentBudgetSubcategoryKey(key);
  return BAGS[locale][current] ?? BAGS.en[current] ?? key;
}

export function opsSubcategoryLabelRows(
  key: string,
): { locale: CaptainLocale; label: string }[] {
  return CAPTAIN_LOCALES.map((locale) => ({
    locale,
    label: opsSubcategoryLabel(key, locale),
  }));
}
