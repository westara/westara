/** Client-safe household name defaults (signup / Einrichten). */

import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import {
  CAPTAIN_LOCALES,
  type CaptainLocale,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

/**
 * Locale label written when a new household has no name the captain typed.
 * `{name}` is the display name. Snippets `familyWealth.activationHouseholdNameDefault`
 * must match (see household-name-shared.test.ts).
 */
export const HOUSEHOLD_NAME_DEFAULT_TEMPLATES: Record<CaptainLocale, string> = {
  de: "Haushalt von {name}",
  en: "Household of {name}",
  es: "Hogar de {name}",
  fr: "Foyer de {name}",
  it: "Nucleo di {name}",
  pt: "Agregado de {name}",
  nl: "Huishouden van {name}",
  da: "Husstand for {name}",
  pl: "Gospodarstwo domowe {name}",
  el: "Νοικοκυριό {name}",
  ru: "Домохозяйство {name}",
};

/**
 * Nameless fallback. Snippets `familyWealth.activationHouseholdNameUnnamed`.
 */
export const HOUSEHOLD_NAME_UNNAMED: Record<CaptainLocale, string> = {
  de: "Haushalt",
  en: "Household",
  es: "Hogar",
  fr: "Foyer",
  it: "Nucleo",
  pt: "Agregado",
  nl: "Huishouden",
  da: "Husstand",
  pl: "Gospodarstwo",
  el: "Νοικοκυριό",
  ru: "Домохозяйство",
};

/**
 * Onboarding field prefill (`onboarding.defaults.householdName`) in each locale.
 * Leaving that prefill unchanged is not "Haushaltsname festlegen".
 */
export const ONBOARDING_HOUSEHOLD_NAME_DEFAULTS: readonly string[] = [
  "Personal Household",
  "Persönlicher Haushalt",
  "Hogar personal",
  "Foyer personnel",
  "Nucleo personale",
  "Agregado pessoal",
  "Persoonlijk huishouden",
  "Personlig husstand",
  "Gospodarstwo osobiste",
  "Προσωπικό νοικοκυριό",
  "Мой дом",
];

/** Legacy server write: `${displayName}'s Household`. */
const LEGACY_POSSESSIVE_HOUSEHOLD = /^.+['’]s Household$/;

const AUTO_EXACT_NAMES = new Set<string>([
  ...Object.values(HOUSEHOLD_NAME_UNNAMED),
  ...ONBOARDING_HOUSEHOLD_NAME_DEFAULTS,
]);

/**
 * Friendly household name from the email local-part (before @).
 * `mario.rossi@…` → `Mario Rossi`; empty → `Household`.
 */
export function defaultHouseholdNameFromEmail(
  email: string | null | undefined,
): string {
  const local = email?.split("@")[0]?.trim() ?? "";
  if (!local) return HOUSEHOLD_NAME_UNNAMED.en;
  const words = local
    .replace(/[._-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.join(" ") || HOUSEHOLD_NAME_UNNAMED.en;
}

/**
 * Prefill for the onboarding household step.
 * Prefer the owned household already created at day-0 / register, else the
 * product default label (i18n “Personal Household” / locale equivalent).
 */
export function resolveOnboardingHouseholdNamePrefill(input: {
  existingOwnedName?: string | null;
  defaultHouseholdName: string;
}): string {
  const existing = input.existingOwnedName?.trim();
  if (existing) return existing;
  const fallback = input.defaultHouseholdName.trim();
  return fallback || HOUSEHOLD_NAME_UNNAMED.en;
}

export function formatHouseholdNameDefault(
  locale: CaptainLocale,
  name: string,
): string {
  return formatMessage(HOUSEHOLD_NAME_DEFAULT_TEMPLATES[locale], {
    name: name.trim(),
  });
}

/**
 * Name to persist when the captain left the household field empty.
 * Typed text is stored as-is. Empty uses the locale label, not English
 * `${display}'s Household`. Does not rewrite a name already stored.
 */
export function resolveOnboardingHouseholdNameToApply(input: {
  householdName?: string | null;
  displayName: string;
  locale?: CaptainLocale | string | null;
}): string {
  const typed = input.householdName?.trim();
  if (typed) return typed;
  const locale = normalizeCaptainLocale(input.locale) ?? "en";
  const display = givenDisplayName(input.displayName);
  if (display) return formatHouseholdNameDefault(locale, display);
  return HOUSEHOLD_NAME_UNNAMED[locale];
}

/**
 * Name to write when onboarding finishes.
 * An explicit client name always applies. An omitted name (the wizard no
 * longer asks) keeps a captain-chosen household name and otherwise uses the
 * locale default, which replaces day-0 email labels.
 */
export function resolveHouseholdNameOnComplete(input: {
  householdName?: string | null;
  existingName?: string | null;
  /** False when the captain does not own the existing household. */
  ownsExisting: boolean;
  displayName: string;
  locale?: CaptainLocale | string | null;
  email?: string | null;
}): { applyName: string | null } {
  const typed = input.householdName?.trim();
  if (typed) return { applyName: typed };

  const existing = input.existingName?.trim() ?? "";
  if (existing && !input.ownsExisting) return { applyName: null };
  if (
    input.ownsExisting &&
    existing &&
    isUserSetHouseholdName({
      householdName: existing,
      suggestedHouseholdName: defaultHouseholdNameFromEmail(input.email),
    })
  ) {
    return { applyName: null };
  }

  return {
    applyName: resolveOnboardingHouseholdNameToApply({
      householdName: null,
      displayName: input.displayName,
      locale: input.locale,
    }),
  };
}

function matchesLocaleHouseholdTemplate(name: string): boolean {
  for (const locale of CAPTAIN_LOCALES) {
    const template = HOUSEHOLD_NAME_DEFAULT_TEMPLATES[locale];
    const token = "{name}";
    const tokenAt = template.indexOf(token);
    if (tokenAt < 0) continue;
    const prefix = template.slice(0, tokenAt);
    const suffix = template.slice(tokenAt + token.length);
    if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue;
    const inner = name.slice(prefix.length, name.length - suffix.length).trim();
    if (inner.length > 0) return true;
  }
  return false;
}

/**
 * True when the stored name is an auto write (locale default, email local-part,
 * onboarding prefill, or the old English possessive). A captain-chosen name
 * is anything else.
 */
export function isAutoWrittenHouseholdName(input: {
  householdName?: string | null;
  /** Email local-part label (`suggestedHouseholdName`). */
  suggestedHouseholdName?: string | null;
}): boolean {
  const name = input.householdName?.trim() ?? "";
  if (!name) return true;
  if (AUTO_EXACT_NAMES.has(name)) return true;
  if (LEGACY_POSSESSIVE_HOUSEHOLD.test(name)) return true;
  if (matchesLocaleHouseholdTemplate(name)) return true;
  const suggested = input.suggestedHouseholdName?.trim() ?? "";
  if (suggested && name === suggested) return true;
  return false;
}

/** True only when the captain set a name that is not an auto default. */
export function isUserSetHouseholdName(input: {
  householdName?: string | null;
  suggestedHouseholdName?: string | null;
}): boolean {
  const name = input.householdName?.trim() ?? "";
  if (!name) return false;
  return !isAutoWrittenHouseholdName(input);
}
