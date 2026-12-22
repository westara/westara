/**
 * Category locks page copy. Ops is German or English.
 * The matcher stays in the brand catalog. This file is the screen.
 */

import type { LocalBrandMatch } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import {
  formatOpsEuNumber,
  type OpsStaffLocale,
} from "@/lib/ops/ops-staff-locale-shared";
import { opsTaxonomyUiLabel } from "@/lib/ops/ops-taxonomy-labels-shared";

export type OpsBrandLocksCopy = {
  headerDescription: string;
  readOnly: string;
  rule: string;
  tryTitle: string;
  tryDescription: string;
  slipLabel: string;
  category: string;
  mark: string;
  open: string;
  noMark: string;
  markUsed: string;
  noPin: string;
  pastePrompt: string;
  noLock: string;
  shopsTitle: string;
  filterLabel: string;
  filterPlaceholder: string;
  noShops: string;
  taxonomy: string;
  merchantMarks: string;
};

const EN: OpsBrandLocksCopy = {
  headerDescription:
    "Shop names that set a category before Grok. Nothing is stored.",
  readOnly: "Read-only",
  rule: "A whole shop name locks the category. A letter inside a longer word does not. The first import hit is final.",
  tryTitle: "Try a payee",
  tryDescription: "Paste a slip. Nothing is stored.",
  slipLabel: "Payee or slip",
  category: "Category",
  mark: "Mark",
  open: "Open",
  noMark: "No pinned mark",
  markUsed: "Bookings use this picture before asking Logo.dev.",
  noPin: "No pin for this name.",
  pastePrompt: "Paste a slip to see if a shop locks it.",
  noLock:
    "No shop lock. The line stays uncategorized. A budget rule can still set it.",
  shopsTitle: "Shops",
  filterLabel: "Filter",
  filterPlaceholder: "tegut, REWE, Transport",
  noShops: "No shop matches.",
  taxonomy: "Taxonomy",
  merchantMarks: "Merchant marks",
};

const DE: OpsBrandLocksCopy = {
  headerDescription:
    "Ladennamen, die eine Kategorie vor Grok setzen. Nichts wird gespeichert.",
  readOnly: "Nur lesen",
  rule: "Ein ganzer Ladenname setzt die Kategorie. Ein Buchstabe in einem längeren Wort nicht. Ein Treffer beim ersten Import ist endgültig.",
  tryTitle: "Beleg prüfen",
  tryDescription: "Beleg einfügen. Nichts wird gespeichert.",
  slipLabel: "Empfänger oder Beleg",
  category: "Kategorie",
  mark: "Marke",
  open: "Offen",
  noMark: "Keine gesetzte Marke",
  markUsed: "Buchungen nutzen dieses Bild, bevor Logo.dev gefragt wird.",
  noPin: "Kein Pin für diesen Namen.",
  pastePrompt: "Beleg einfügen, um zu sehen, ob ein Laden sperrt.",
  noLock:
    "Kein Treffer. Die Zeile bleibt ohne Kategorie. Eine Regel kann sie trotzdem setzen.",
  shopsTitle: "Läden",
  filterLabel: "Filter",
  filterPlaceholder: "tegut, REWE, Transport",
  noShops: "Kein Laden passt.",
  taxonomy: "Taxonomie",
  merchantMarks: "Händlermarken",
};

export function opsBrandLocksCopy(locale: OpsStaffLocale): OpsBrandLocksCopy {
  return locale === "de" ? DE : EN;
}

export function opsBrandLockCategoryTitle(
  match: LocalBrandMatch | null,
  locale: OpsStaffLocale,
): string {
  const copy = opsBrandLocksCopy(locale);
  if (!match) return copy.open;
  return opsTaxonomyUiLabel(match.category, locale);
}

export function opsBrandLockCategoryDetail(
  match: LocalBrandMatch | null,
  hasSample: boolean,
  locale: OpsStaffLocale,
): string {
  const copy = opsBrandLocksCopy(locale);
  if (match) {
    return locale === "de"
      ? `Gesperrt durch ${match.label}. Grok ändert das nicht.`
      : `Locked by ${match.label}. Grok does not change this.`;
  }
  return hasSample ? copy.noLock : copy.pastePrompt;
}

export function opsBrandShopsSummary(
  locale: OpsStaffLocale,
  visible: number,
  total: number,
  categories: number,
  filtering: boolean,
): string {
  const shown = formatOpsEuNumber(visible);
  const all = formatOpsEuNumber(total);
  const groups = formatOpsEuNumber(categories);
  if (filtering) {
    return locale === "de"
      ? `${shown} von ${all} Läden`
      : `${shown} of ${all} shops`;
  }
  return locale === "de"
    ? `${all} Läden in ${groups} Kategorien`
    : `${all} shops in ${groups} categories`;
}

export function opsBrandTryLabel(
  label: string,
  locale: OpsStaffLocale,
): string {
  return locale === "de" ? `${label} prüfen` : `Try ${label}`;
}
