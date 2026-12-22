/**
 * Empty shell accounts seeded at onboarding so import / logbook never dead-end.
 * Client-safe catalog + pure selection helpers.
 *
 * Ops policy (`off` / `minimal` / `role_pack` + match-focus) decides which
 * seeds run. Default is off — empty Accounts until the captain creates one.
 */

import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { AccountType } from "@/lib/captain/core/types";
import {
  CAPTAIN_LOCALES,
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

/** Primary product types we seed — never loan, membership, receivable, or leftover other. */
export type StarterAccountType = Exclude<
  AccountType,
  "other" | "loan" | "membership" | "receivable"
>;

/**
 * Stable catalog keys for multi same-type shells.
 * Idempotency matches any locale default name for the seed — not account type alone.
 */
export type StarterAccountSeedId =
  | "giro"
  | "giro_2"
  | "savings"
  | "credit_card"
  | "broker"
  | "broker_2"
  | "btc_wallet"
  | "btc_exchange";

export type StarterAccountShell = {
  seedId: StarterAccountSeedId;
  accountType: StarterAccountType;
  /** Stored on btc_wallet shells. */
  network?: string;
  /** Optional accent for calm type recognition on Accounts. */
  color?: string;
};

export type StarterAccountDef = StarterAccountShell & {
  name: string;
};

/**
 * Role pack for consolidated multi-account overview.
 * Cash: everyday ×2, savings, card · Broker ×2 · BTC wallet + exchange.
 */
export const STARTER_ACCOUNT_SHELLS = [
  {
    seedId: "giro",
    accountType: "bank_cash",
    color: accountTypeAccentColor("bank_cash"),
  },
  {
    seedId: "giro_2",
    accountType: "bank_cash",
    color: accountTypeAccentColor("bank_cash"),
  },
  {
    seedId: "savings",
    accountType: "bank_cash",
    color: accountTypeAccentColor("bank_cash"),
  },
  {
    seedId: "credit_card",
    accountType: "bank_cash",
    color: accountTypeAccentColor("bank_cash"),
  },
  {
    seedId: "broker",
    accountType: "bank_portfolio",
    color: accountTypeAccentColor("bank_portfolio"),
  },
  {
    seedId: "broker_2",
    accountType: "bank_portfolio",
    color: accountTypeAccentColor("bank_portfolio"),
  },
  {
    seedId: "btc_wallet",
    accountType: "btc_wallet",
    network: "bitcoin",
    color: accountTypeAccentColor("btc_wallet"),
  },
  {
    seedId: "btc_exchange",
    accountType: "btc_exchange",
    color: accountTypeAccentColor("btc_exchange"),
  },
] as const satisfies readonly StarterAccountShell[];

/** Ops presets for which catalog slots to seed. Default is off. */
export const STARTER_SHELL_PRESETS = ["off", "minimal", "role_pack"] as const;

export type StarterShellPreset = (typeof STARTER_SHELL_PRESETS)[number];

export const DEFAULT_STARTER_SHELL_PRESET: StarterShellPreset = "off";

export const DEFAULT_STARTER_SHELLS_MATCH_FOCUS = true;

export const STARTER_SHELL_PRESET_SEED_IDS: Record<
  StarterShellPreset,
  readonly StarterAccountSeedId[]
> = {
  off: [],
  minimal: ["giro", "broker"],
  role_pack: STARTER_ACCOUNT_SHELLS.map((shell) => shell.seedId),
};

export function isStarterShellPreset(
  value: unknown,
): value is StarterShellPreset {
  return (
    typeof value === "string" &&
    (STARTER_SHELL_PRESETS as readonly string[]).includes(value)
  );
}

export function normalizeStarterShellPreset(raw: unknown): StarterShellPreset {
  return isStarterShellPreset(raw) ? raw : DEFAULT_STARTER_SHELL_PRESET;
}

/** Cash shells only for household; depot + BTC for portfolio; all for unified. */
export function starterShellMatchesFocus(
  accountType: StarterAccountType,
  focus: CaptainFocus,
): boolean {
  if (focus === "household") return accountType === "bank_cash";
  if (focus === "portfolio") return accountType !== "bank_cash";
  return true;
}

/**
 * Catalog seed ids for an Ops policy + captain focus.
 * `off` always returns []. `matchFocus` trims the chosen preset.
 */
export function starterSeedIdsForPolicy(input: {
  preset: StarterShellPreset | string | null | undefined;
  matchFocus: boolean;
  focus: CaptainFocus;
}): StarterAccountSeedId[] {
  const preset = normalizeStarterShellPreset(input.preset);
  const allowed = new Set(STARTER_SHELL_PRESET_SEED_IDS[preset]);
  if (allowed.size === 0) return [];
  return STARTER_ACCOUNT_SHELLS.filter((shell) => {
    if (!allowed.has(shell.seedId)) return false;
    if (!input.matchFocus) return true;
    return starterShellMatchesFocus(shell.accountType, input.focus);
  }).map((shell) => shell.seedId);
}

/** Default EN labels — also used as fallback. */
export const STARTER_ACCOUNT_NAMES_EN: Record<StarterAccountSeedId, string> = {
  giro: "Checking",
  giro_2: "Checking 2",
  savings: "Savings",
  credit_card: "Credit card",
  broker: "Broker",
  broker_2: "Broker 2",
  btc_wallet: "BTC Wallet",
  btc_exchange: "BTC Exchange",
};

export const STARTER_ACCOUNT_NAMES_DE: Record<StarterAccountSeedId, string> = {
  giro: "Giro",
  giro_2: "Giro 2",
  savings: "Sparen",
  credit_card: "Kreditkarte",
  broker: "Depot",
  broker_2: "Depot 2",
  btc_wallet: "BTC-Wallet",
  btc_exchange: "BTC-Börse",
};

export const STARTER_ACCOUNT_NAMES_ES: Record<StarterAccountSeedId, string> = {
  giro: "Cuenta corriente",
  giro_2: "Cuenta corriente 2",
  savings: "Ahorro",
  credit_card: "Tarjeta de crédito",
  broker: "Bróker",
  broker_2: "Bróker 2",
  btc_wallet: "Monedero BTC",
  btc_exchange: "Exchange BTC",
};

export const STARTER_ACCOUNT_NAMES_FR: Record<StarterAccountSeedId, string> = {
  giro: "Compte courant",
  giro_2: "Compte courant 2",
  savings: "Épargne",
  credit_card: "Carte de crédit",
  broker: "Compte-titres",
  broker_2: "Compte-titres 2",
  btc_wallet: "Portefeuille BTC",
  btc_exchange: "Exchange BTC",
};

export const STARTER_ACCOUNT_NAMES_IT: Record<StarterAccountSeedId, string> = {
  giro: "Conto corrente",
  giro_2: "Conto corrente 2",
  savings: "Risparmio",
  credit_card: "Carta di credito",
  broker: "Conto titoli",
  broker_2: "Conto titoli 2",
  btc_wallet: "Portafoglio BTC",
  btc_exchange: "Exchange BTC",
};

export const STARTER_ACCOUNT_NAMES_PT: Record<StarterAccountSeedId, string> = {
  giro: "Conta à ordem",
  giro_2: "Conta à ordem 2",
  savings: "Poupança",
  credit_card: "Cartão de crédito",
  broker: "Conta de títulos",
  broker_2: "Conta de títulos 2",
  btc_wallet: "Carteira BTC",
  btc_exchange: "Exchange BTC",
};

export const STARTER_ACCOUNT_NAMES_NL: Record<StarterAccountSeedId, string> = {
  giro: "Betaalrekening",
  giro_2: "Betaalrekening 2",
  savings: "Spaarrekening",
  credit_card: "Creditcard",
  broker: "Effectenrekening",
  broker_2: "Effectenrekening 2",
  btc_wallet: "BTC-portemonnee",
  btc_exchange: "BTC-exchange",
};

export const STARTER_ACCOUNT_NAMES_DA: Record<StarterAccountSeedId, string> = {
  giro: "Lønkonto",
  giro_2: "Lønkonto 2",
  savings: "Opsparing",
  credit_card: "Kreditkort",
  broker: "Depot",
  broker_2: "Depot 2",
  btc_wallet: "BTC-pung",
  btc_exchange: "BTC-børs",
};

export const STARTER_ACCOUNT_NAMES_PL: Record<StarterAccountSeedId, string> = {
  giro: "Konto osobiste",
  giro_2: "Konto osobiste 2",
  savings: "Oszczędności",
  credit_card: "Karta kredytowa",
  broker: "Rachunek maklerski",
  broker_2: "Rachunek maklerski 2",
  btc_wallet: "Portfel BTC",
  btc_exchange: "Giełda BTC",
};

export const STARTER_ACCOUNT_NAMES_EL: Record<StarterAccountSeedId, string> = {
  giro: "Τρεχούμενος",
  giro_2: "Τρεχούμενος 2",
  savings: "Αποταμίευση",
  credit_card: "Πιστωτική κάρτα",
  broker: "Χρηματιστής",
  broker_2: "Χρηματιστής 2",
  btc_wallet: "Πορτοφόλι BTC",
  btc_exchange: "Ανταλλακτήριο BTC",
};

export const STARTER_ACCOUNT_NAMES_RU: Record<StarterAccountSeedId, string> = {
  giro: "Текущий",
  giro_2: "Текущий 2",
  savings: "Накопительный",
  credit_card: "Кредитная карта",
  broker: "Брокер",
  broker_2: "Брокер 2",
  btc_wallet: "Кошелёк BTC",
  btc_exchange: "Биржа BTC",
};

/**
 * Day-0 seed marker — not demo/sample (no Muster / Beispiel).
 * Stored on create; captains rename when they assign a real bank.
 */
export const STARTER_ACCOUNT_NAME_SUFFIX: Record<CaptainLocale, string> = {
  en: "starter",
  de: "Start",
  es: "inicio",
  fr: "démarrage",
  it: "avvio",
  pt: "arranque",
  nl: "start",
  da: "start",
  pl: "start",
  el: "αρχή",
  ru: "старт",
};

export function withStarterAccountNameSuffix(
  baseName: string,
  locale: CaptainLocale,
): string {
  return `${baseName} (${STARTER_ACCOUNT_NAME_SUFFIX[locale]})`;
}

/**
 * Legacy default names from earlier shell catalogs.
 * Still count as “seed present” so re-onboarding does not double up.
 */
const STARTER_ACCOUNT_LEGACY_NAMES: Partial<
  Record<StarterAccountSeedId, readonly string[]>
> = {
  giro: ["Cash Reserve", "Bargeldreserve"],
  broker: ["Main Broker", "Hauptbroker"],
};

const NAMES_BY_LOCALE: Record<
  CaptainLocale,
  Record<StarterAccountSeedId, string>
> = {
  en: STARTER_ACCOUNT_NAMES_EN,
  de: STARTER_ACCOUNT_NAMES_DE,
  es: STARTER_ACCOUNT_NAMES_ES,
  fr: STARTER_ACCOUNT_NAMES_FR,
  it: STARTER_ACCOUNT_NAMES_IT,
  pt: STARTER_ACCOUNT_NAMES_PT,
  nl: STARTER_ACCOUNT_NAMES_NL,
  da: STARTER_ACCOUNT_NAMES_DA,
  pl: STARTER_ACCOUNT_NAMES_PL,
  el: STARTER_ACCOUNT_NAMES_EL,
  ru: STARTER_ACCOUNT_NAMES_RU,
};

export function normalizeStarterLocale(
  locale: string | null | undefined,
): CaptainLocale {
  return normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
}

/** Case-fold + collapse whitespace for shell name matching. */
export function normalizeStarterAccountName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** All known default labels for a seed (EN + DE + EL + RU + suffix + legacy). */
export function starterShellKnownNames(
  seedId: StarterAccountSeedId,
): readonly string[] {
  const bases = [
    STARTER_ACCOUNT_NAMES_EN[seedId],
    STARTER_ACCOUNT_NAMES_DE[seedId],
    STARTER_ACCOUNT_NAMES_ES[seedId],
    STARTER_ACCOUNT_NAMES_FR[seedId],
    STARTER_ACCOUNT_NAMES_IT[seedId],
    STARTER_ACCOUNT_NAMES_PT[seedId],
    STARTER_ACCOUNT_NAMES_NL[seedId],
    STARTER_ACCOUNT_NAMES_DA[seedId],
    STARTER_ACCOUNT_NAMES_PL[seedId],
    STARTER_ACCOUNT_NAMES_EL[seedId],
    STARTER_ACCOUNT_NAMES_RU[seedId],
    ...(STARTER_ACCOUNT_LEGACY_NAMES[seedId] ?? []),
  ];
  const suffixed = CAPTAIN_LOCALES.map((locale) =>
    withStarterAccountNameSuffix(NAMES_BY_LOCALE[locale][seedId], locale),
  );
  return [...bases, ...suffixed];
}

/** Reverse lookup: default/legacy label → seed id (if any). */
export function resolveStarterSeedIdByName(
  name: string,
): StarterAccountSeedId | null {
  const key = normalizeStarterAccountName(name);
  if (!key) return null;
  for (const shell of STARTER_ACCOUNT_SHELLS) {
    for (const known of starterShellKnownNames(shell.seedId)) {
      if (normalizeStarterAccountName(known) === key) {
        return shell.seedId;
      }
    }
  }
  return null;
}

export function starterAccountName(
  seedId: StarterAccountSeedId,
  locale: string | null | undefined = DEFAULT_CAPTAIN_LOCALE,
): string {
  const resolved = normalizeStarterLocale(locale);
  const base =
    NAMES_BY_LOCALE[resolved][seedId] ?? STARTER_ACCOUNT_NAMES_EN[seedId];
  return withStarterAccountNameSuffix(base, resolved);
}

/** True when an existing account already covers this seed slot. */
export function starterShellIsPresent(
  seedId: StarterAccountSeedId,
  existing: readonly { name: string; accountType?: string }[],
): boolean {
  const known = new Set(
    starterShellKnownNames(seedId).map(normalizeStarterAccountName),
  );
  return existing.some((row) =>
    known.has(normalizeStarterAccountName(row.name)),
  );
}

/** Localized shell defs ready to create (or filter). */
export function buildStarterAccountDefs(
  locale: string | null | undefined = DEFAULT_CAPTAIN_LOCALE,
): StarterAccountDef[] {
  return STARTER_ACCOUNT_SHELLS.map((shell) => ({
    ...shell,
    name: starterAccountName(shell.seedId, locale),
  }));
}

/**
 * Returns starter shells still needed given existing accounts.
 * Idempotent by seed default names (any locale + legacy), not by type alone —
 * multiple cash/broker shells are intentional.
 *
 * Pass `seedIds` from the onboarding plan so Ops policy is honored.
 * Omit to consider the full catalog (tests / legacy callers).
 */
export function starterAccountsToCreate(
  existing: readonly { name: string; accountType: string }[],
  locale: string | null | undefined = DEFAULT_CAPTAIN_LOCALE,
  seedIds?: readonly StarterAccountSeedId[],
): StarterAccountDef[] {
  const allowed =
    seedIds == null ? null : new Set<StarterAccountSeedId>(seedIds);
  return buildStarterAccountDefs(locale).filter((def) => {
    if (allowed && !allowed.has(def.seedId)) return false;
    return !starterShellIsPresent(def.seedId, existing);
  });
}

/** Normalize profile base currency for shell nativeCurrency. */
export function normalizeStarterCurrency(
  raw: string | null | undefined,
): string {
  const code = raw?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}
