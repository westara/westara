/**
 * Generic German bank product titles stored as the account name
 * (finAPI `accountName`: Kontokorrent, Girokonto, Tagesgeld).
 * English UI shows the kind. German keeps the bank's word.
 * Only a whole ` · ` part is replaced — "Kontokorrent Beispiel" stays.
 */

const ENGLISH_GENERIC_BANK_PRODUCT: Record<string, string> = {
  kontokorrent: "Checking",
  girokonto: "Checking",
  tagesgeld: "Savings",
  sparkonto: "Savings",
  sparbuch: "Savings",
  kreditkartenkonto: "Card",
  kreditkarte: "Card",
  wertpapierdepot: "Depot",
};

export function localizedGenericBankProductName(
  name: string,
  locale: string | null | undefined,
): string {
  const lang = locale?.trim().toLowerCase().split("-")[0];
  if (lang !== "en") return name;
  const parts = name.split(/\s*·\s*/);
  let changed = false;
  const next = parts.map((part) => {
    const label = ENGLISH_GENERIC_BANK_PRODUCT[part.trim().toLowerCase()];
    if (!label) return part;
    changed = true;
    return label;
  });
  if (!changed) return name;
  return next.join(" · ");
}
