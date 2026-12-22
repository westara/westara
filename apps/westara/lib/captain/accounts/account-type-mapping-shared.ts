import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import type { AccountType } from "@/lib/captain/core/types";

const DEFAULT_ACCOUNT_TYPE: AccountType = "bank_portfolio";
const DEFAULT_ACCOUNT_COLOR = "#4f46e5";

export const ACCOUNT_TYPE_VALUES: readonly AccountType[] = [
  "bank_cash",
  "credit_card",
  "bank_portfolio",
  "btc_wallet",
  "btc_exchange",
  "loan",
  "membership",
  "other",
  "home",
  "property",
  "vehicle",
  "valuable",
  "receivable",
] as const;

export const ACCOUNT_TYPE_OPTIONS: { value: AccountType }[] =
  ACCOUNT_TYPE_VALUES.map((value) => ({ value }));

function normalizeAccountTypeToken(raw?: string) {
  return (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function mapLegacyAccountType(legacy: string): AccountType {
  switch (legacy) {
    case "cash":
      return "bank_cash";
    case "bank":
    case "broker":
      return "bank_portfolio";
    case "crypto_wallet":
      return "btc_wallet";
    case "crypto_exchange":
      return "btc_exchange";
    case "other":
      return "other";
    default:
      return DEFAULT_ACCOUNT_TYPE;
  }
}

const LEGACY_ACCOUNT_TYPES = [
  "cash",
  "bank",
  "broker",
  "crypto_wallet",
  "crypto_exchange",
  "other",
] as const;

/** Maps workbook labels, legacy slugs, and account names to canonical account types. */
export function mapAccountType(
  raw?: string,
  accountName?: string,
): AccountType {
  const explicit = normalizeAccountTypeToken(raw);
  if (explicit) {
    const direct = ACCOUNT_TYPE_OPTIONS.find(
      (option) => option.value === explicit,
    );
    if (direct) return direct.value;

    if ((LEGACY_ACCOUNT_TYPES as readonly string[]).includes(explicit)) {
      return mapLegacyAccountType(explicit);
    }

    if (explicit.includes("bank_cash")) return "bank_cash";
    if (explicit.includes("bank_portfolio")) return "bank_portfolio";
    if (explicit.includes("btc_wallet")) return "btc_wallet";
    if (explicit.includes("btc_exchange")) return "btc_exchange";
    if (explicit.includes("exchange")) return "btc_exchange";
    if (explicit.includes("wallet")) return "btc_wallet";
    if (explicit.includes("cash")) return "bank_cash";
    if (
      explicit.includes("portfolio") ||
      explicit.includes("broker") ||
      explicit.includes("trading") ||
      explicit.includes("depot")
    ) {
      return "bank_portfolio";
    }
    if (explicit.includes("bank") || explicit.includes("custody")) {
      return "bank_portfolio";
    }
    if (explicit.includes("btc")) return "btc_wallet";
  }

  const inferred = normalizeAccountTypeToken(accountName);
  if (!inferred) return DEFAULT_ACCOUNT_TYPE;

  if (inferred.includes("exchange") || inferred.includes("kraken")) {
    return "btc_exchange";
  }
  if (inferred.includes("wallet")) return "btc_wallet";
  if (inferred.includes("cash")) return "bank_cash";
  if (
    inferred.includes("portfolio") ||
    inferred.includes("broker") ||
    inferred.includes("bank") ||
    inferred.includes("depot")
  ) {
    return "bank_portfolio";
  }
  if (inferred.includes("btc")) return "btc_wallet";

  return DEFAULT_ACCOUNT_TYPE;
}

/** Stable slug for account registry keys and import matching. */
export function slugifyAccountName(name: string) {
  return foldEuropeanLetters(name)
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Normalize legacy hex for storage.
 * Prefer {@link accountTypeAccentColor} for display — free accents retired.
 */
export function normalizeAccountColor(
  value: string | null | undefined,
): string {
  if (!value) return DEFAULT_ACCOUNT_COLOR;
  const trimmed = value.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toLowerCase();
  }
  return DEFAULT_ACCOUNT_COLOR;
}
