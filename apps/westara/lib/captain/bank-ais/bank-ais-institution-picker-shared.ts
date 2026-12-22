/**
 * Client-safe Open Banking institution picker.
 * No vendor, DB, or React.
 */

import type { BankAisInstitution } from "@/lib/captain/bank-ais/bank-ais-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import {
  bankHomeCountryFromUiLocale,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export const BANK_AIS_COUNTRY_CODES = [
  "DE",
  "AT",
  "NL",
  "FR",
  "GB",
  "GR",
] as const;

/** Typed search this long queries the catalog without a country filter. */
export const BANK_AIS_INSTITUTION_SEARCH_MIN = 2;

export const BANK_AIS_INSTITUTION_GROUP_PREFIX = "group:";

export function isBankAisInstitutionGroup(
  inst: Pick<BankAisInstitution, "id">,
): boolean {
  return inst.id.startsWith(BANK_AIS_INSTITUTION_GROUP_PREFIX);
}

export function bankAisInstitutionGroupId(
  inst: Pick<BankAisInstitution, "id" | "groupId">,
): string | null {
  if (inst.groupId?.trim()) return inst.groupId.trim();
  if (inst.id.startsWith(BANK_AIS_INSTITUTION_GROUP_PREFIX)) {
    return inst.id.slice(BANK_AIS_INSTITUTION_GROUP_PREFIX.length) || null;
  }
  return null;
}

/** Search box fill when a multi-branch group is opened. */
export function bankAisGroupSearchQuery(groupName: string): string {
  const stripped = groupName.replace(/\s*\([A-Z]{2}\)\s*$/i, "").trim();
  if (/volks/i.test(stripped) && /raiffeisen/i.test(stripped)) {
    return "Volksbank";
  }
  return stripped;
}

/** Trailing `(DE)` on finAPI group names. Missing / XX = international. */
export function bankAisCountryFromGroupName(
  name: string | null | undefined,
): string | null {
  const match = name?.trim().match(/\(([A-Za-z]{2})\)\s*$/);
  const code = match?.[1]?.toUpperCase() ?? "";
  if (!code || code === "XX") return null;
  return code;
}

export function bankAisInstitutionCountry(
  inst: Pick<BankAisInstitution, "name" | "countries">,
): string | null {
  const fromRow = inst.countries
    .map((value) => value.trim().toUpperCase())
    .find((value) => value && value !== "XX");
  return fromRow ?? bankAisCountryFromGroupName(inst.name);
}

export const BANK_AIS_VARIETY_CAP = 36;
export const BANK_AIS_VARIETY_HOME_SLOTS = 24;
export const BANK_AIS_VARIETY_INTL_SLOTS = 8;
export const BANK_AIS_VARIETY_SECONDARY_SLOTS = 4;
export const BANK_AIS_VARIETY_SECONDARY_COUNTRY = "DE";

export type BankAisVarietyBucket = "home" | "intl" | "secondary" | "other";

export function bankAisVarietyBucket(
  inst: Pick<BankAisInstitution, "name" | "countries">,
  homeCountry: string,
): BankAisVarietyBucket {
  const country = bankAisInstitutionCountry(inst);
  const home = homeCountry.trim().toUpperCase();
  if (!country) return "intl";
  if (country === home) return "home";
  if (country === BANK_AIS_VARIETY_SECONDARY_COUNTRY && home !== "DE") {
    return "secondary";
  }
  return "other";
}

function withBankAisGroupCountry(inst: BankAisInstitution): BankAisInstitution {
  const country = bankAisInstitutionCountry(inst);
  if (!country) return inst;
  if (inst.countries.some((value) => value.trim().toUpperCase() === country)) {
    return inst;
  }
  return { ...inst, countries: [country] };
}

/**
 * Empty picker mix: home country, then unlocated, then DE when home is not DE.
 * Drops other countries — typed search still finds them.
 */
export function mixBankAisVariety(
  rows: readonly BankAisInstitution[],
  input: { homeCountry: string; cap?: number },
): BankAisInstitution[] {
  const cap = input.cap ?? BANK_AIS_VARIETY_CAP;
  const home: BankAisInstitution[] = [];
  const intl: BankAisInstitution[] = [];
  const secondary: BankAisInstitution[] = [];
  const seen = new Set<string>();
  for (const raw of rows) {
    if (seen.has(raw.id)) continue;
    seen.add(raw.id);
    const inst = withBankAisGroupCountry(raw);
    const bucket = bankAisVarietyBucket(inst, input.homeCountry);
    if (bucket === "home") home.push(inst);
    else if (bucket === "intl") intl.push(inst);
    else if (bucket === "secondary") secondary.push(inst);
  }
  const picked: BankAisInstitution[] = [];
  const pickedIds = new Set<string>();
  const take = (list: readonly BankAisInstitution[], slots: number) => {
    for (const inst of list) {
      if (picked.length >= cap || slots <= 0) return;
      if (pickedIds.has(inst.id)) continue;
      pickedIds.add(inst.id);
      picked.push(inst);
      slots -= 1;
    }
  };
  take(home, BANK_AIS_VARIETY_HOME_SLOTS);
  take(intl, BANK_AIS_VARIETY_INTL_SLOTS);
  take(secondary, BANK_AIS_VARIETY_SECONDARY_SLOTS);
  take(home, cap);
  take(intl, cap);
  take(secondary, cap);
  return picked;
}

/** Typed search keeps every catalog hit; home / unlocated / DE sort first. */
export function rankBankAisSearchResults(
  rows: readonly BankAisInstitution[],
  homeCountry: string,
): BankAisInstitution[] {
  const rank = (inst: BankAisInstitution): number => {
    const bucket = bankAisVarietyBucket(inst, homeCountry);
    if (bucket === "home") return 0;
    if (bucket === "intl") return 1;
    if (bucket === "secondary") return 2;
    return 3;
  };
  return [...rows].sort((a, b) => {
    const delta = rank(a) - rank(b);
    if (delta !== 0) return delta;
    return a.name.localeCompare(b.name);
  });
}

export function bankAisInstitutionSearchIsWide(
  query: string | null | undefined,
): boolean {
  return (query?.trim().length ?? 0) >= BANK_AIS_INSTITUTION_SEARCH_MIN;
}

/** BLZ · city · country when the country is not the silent home list. */
export function bankAisInstitutionPickerMeta(
  inst: Pick<BankAisInstitution, "blz" | "city" | "countries">,
  options?: { alwaysShowCountry?: boolean; homeCountry?: string | null },
): string | null {
  const country =
    inst.countries
      .map((value) => value.trim().toUpperCase())
      .find((value) => value && value !== "XX") ?? null;
  const home = options?.homeCountry?.trim().toUpperCase() || null;
  const showCountry =
    Boolean(country) &&
    (options?.alwaysShowCountry === true || (home != null && country !== home));
  const parts = [inst.blz, inst.city, showCountry ? country : null].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type BankAisCountryCode = (typeof BANK_AIS_COUNTRY_CODES)[number];

export function foldBankAisSearch(value: string): string {
  return foldEuropeanLetters(value.trim());
}

/** Folded letters/digits only — "VR Bank" and "vr-bank" both become "vrbank". */
export function compactBankAisSearch(value: string): string {
  return foldBankAisSearch(value).replace(/[^a-z0-9]+/g, "");
}

export function bankAisSearchTokens(query: string): string[] {
  return foldBankAisSearch(query)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

/** Letters/digits as typed, NFC — keeps ä/ö/ü for the vendor catalog. */
export function bankAisRawSearchTokens(query: string): string[] {
  return query
    .trim()
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0);
}

/** finAPI matches the bank's printed name — send ü, not the ae/oe/ue fold. */
export function bankAisVendorSearchToken(token: string): string {
  const nfc = token.normalize("NFC").toLowerCase();
  if (/[äöüß]/.test(nfc)) return nfc;
  return nfc.replaceAll("ae", "ä").replaceAll("oe", "ö").replaceAll("ue", "ü");
}

const BANK_AIS_CATALOG_GENERIC_TOKENS = new Set([
  "ag",
  "and",
  "bank",
  "banken",
  "das",
  "der",
  "die",
  "eg",
  "plc",
  "sa",
  "se",
  "the",
  "und",
]);

/**
 * Single token for the vendor catalog. Multi-word queries stay client-filtered
 * so "vr mün" does not send a strict phrase the API will miss. Umlauts stay
 * as ä/ö/ü — finAPI will not find München from a folded "muen".
 */
export function bankAisCatalogSearchQuery(query: string): string {
  const rawTokens = bankAisRawSearchTokens(query);
  if (rawTokens.length === 0) return "";
  const distinctive = rawTokens.filter((token) => {
    const folded = foldBankAisSearch(token);
    return folded.length >= 2 && !BANK_AIS_CATALOG_GENERIC_TOKENS.has(folded);
  });
  const pool = distinctive.length > 0 ? distinctive : rawTokens;
  const picked = pool.reduce((best, token) =>
    foldBankAisSearch(token).length > foldBankAisSearch(best).length
      ? token
      : best,
  );
  return bankAisVendorSearchToken(picked);
}

function bankAisInstitutionSearchFields(
  inst: Pick<BankAisInstitution, "id" | "name" | "bic" | "blz" | "city">,
): { folded: string[]; compact: string } {
  const folded = [
    inst.name,
    inst.bic ?? "",
    inst.blz ?? "",
    inst.city ?? "",
    inst.id,
  ].map(foldBankAisSearch);
  return {
    folded,
    compact: folded.map(compactBankAisSearch).join(""),
  };
}

function bankAisTokenMatchesInstitution(
  token: string,
  fields: { folded: string[]; compact: string },
): boolean {
  if (fields.folded.some((field) => field.includes(token))) return true;
  const compactToken = compactBankAisSearch(token);
  return compactToken.length > 0 && fields.compact.includes(compactToken);
}

function bankAisSearchMatchScore(
  inst: Pick<BankAisInstitution, "name">,
  tokens: readonly string[],
): number {
  const name = foldBankAisSearch(inst.name);
  const words = bankAisSearchTokens(inst.name);
  const first = tokens[0] ?? "";
  if (first && name.startsWith(first)) return 0;
  if (first && words.some((word) => word.startsWith(first))) return 1;
  if (first && name.includes(first)) return 2;
  return 3;
}

export function filterBankAisInstitutions(
  institutions: readonly BankAisInstitution[],
  query: string,
): BankAisInstitution[] {
  const tokens = bankAisSearchTokens(query);
  if (tokens.length === 0) return [...institutions];
  const compactQuery = compactBankAisSearch(query);
  const matched: BankAisInstitution[] = [];
  const order = new Map<string, number>();
  institutions.forEach((inst, index) => {
    const fields = bankAisInstitutionSearchFields(inst);
    const tokenHit = tokens.every((token) =>
      bankAisTokenMatchesInstitution(token, fields),
    );
    const compactHit =
      !tokenHit &&
      compactQuery.length >= 2 &&
      fields.compact.includes(compactQuery);
    if (!tokenHit && !compactHit) return;
    order.set(inst.id, index);
    matched.push(inst);
  });
  return matched.sort((a, b) => {
    const delta =
      bankAisSearchMatchScore(a, tokens) - bankAisSearchMatchScore(b, tokens);
    if (delta !== 0) return delta;
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
}

/** Empty picker home country. Product locales follow `formatLocaleForUiLocale`. Funnel leftovers stay DE. */
export function defaultBankAisCountryFromLocale(
  locale: string | null | undefined,
): string {
  const base = locale?.trim().toLowerCase().split("-")[0];
  const product = normalizeCaptainLocale(base);
  if (product) return bankHomeCountryFromUiLocale(product);
  return "DE";
}
