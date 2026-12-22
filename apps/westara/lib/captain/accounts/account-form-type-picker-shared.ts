import { parseBtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import type { AccountType } from "@/lib/captain/core/types";

/** Manual-create rows. Illiquid and leftover `other` stay off this list. */
const ACCOUNT_FORM_TYPE_PICKER_KEYS = {
  bank_cash: "bankCash",
  bank_portfolio: "bankPortfolio",
  btc_wallet: "btcWallet",
  btc_exchange: "btcExchange",
  loan: "loan",
  membership: "membership",
} as const satisfies Partial<Record<AccountType, string>>;

export type AccountFormTypePickerKey =
  (typeof ACCOUNT_FORM_TYPE_PICKER_KEYS)[keyof typeof ACCOUNT_FORM_TYPE_PICKER_KEYS];

const ACCOUNT_FORM_TYPE_PICKER_EXTRA = {
  btc_wallet: "btcWallet",
} as const satisfies Partial<Record<AccountType, string>>;

export type AccountFormTypePickerExtraKey =
  (typeof ACCOUNT_FORM_TYPE_PICKER_EXTRA)[keyof typeof ACCOUNT_FORM_TYPE_PICKER_EXTRA];

/** Create-list row. Stored as Bargeld plus `is_portemonnaie`, not a new type. */
export const PORTEMONNAIE_FORM_PICK = "portemonnaie";

/**
 * Disabled create line. "Du" only when the slot is the signed-in captain.
 * Another member stays on the person-neutral sentence.
 */
export function portemonnaieTakenLine(
  subjectIsViewer: boolean,
): "you" | "person" {
  return subjectIsViewer ? "you" : "person";
}

/** One EUR Portemonnaie per write-user. Another member's flag does not count. */
export function eurPortemonnaieSlotTaken(
  rows: readonly {
    isPortemonnaie?: boolean;
    userId?: string;
    nativeCurrency?: string | null;
  }[],
  writeUserId: string,
): boolean {
  const owner = writeUserId.trim();
  if (!owner) return false;
  return rows.some(
    (row) =>
      row.isPortemonnaie === true &&
      row.userId === owner &&
      (row.nativeCurrency?.trim().toUpperCase() || "EUR") === "EUR",
  );
}

export function accountFormTypePickerKey(
  type: string,
): AccountFormTypePickerKey | null {
  if (Object.hasOwn(ACCOUNT_FORM_TYPE_PICKER_KEYS, type)) {
    return ACCOUNT_FORM_TYPE_PICKER_KEYS[
      type as keyof typeof ACCOUNT_FORM_TYPE_PICKER_KEYS
    ];
  }
  return null;
}

/**
 * Sachwert create rows. Land is stored as `home`.
 * Other is stored as `valuable`. Stored `property` is the Immobilie row.
 */
const ILLIQUID_FORM_TYPE_PICKER_KEYS = {
  home: "home",
  land: "land",
  vehicle: "vehicle",
  valuable: "valuable",
  misc: "misc",
} as const;

export const ILLIQUID_FORM_PICKS = [
  "home",
  "land",
  "vehicle",
  "valuable",
  "misc",
] as const;

export type IlliquidFormPick = (typeof ILLIQUID_FORM_PICKS)[number];

export type IlliquidFormTypePickerKey =
  (typeof ILLIQUID_FORM_TYPE_PICKER_KEYS)[keyof typeof ILLIQUID_FORM_TYPE_PICKER_KEYS];

export function illiquidFormTypePickerKey(
  type: string,
): IlliquidFormTypePickerKey | null {
  const key = type === "property" ? "home" : type;
  if (Object.hasOwn(ILLIQUID_FORM_TYPE_PICKER_KEYS, key)) {
    return ILLIQUID_FORM_TYPE_PICKER_KEYS[
      key as keyof typeof ILLIQUID_FORM_TYPE_PICKER_KEYS
    ];
  }
  return null;
}

/** Radio and edit select. Land stays `home`. Other stays `valuable`. */
export function illiquidFormPickId(input: {
  accountType: string;
  siteKind?: string | null;
  itemKind?: string | null;
}): IlliquidFormPick {
  if (
    input.siteKind === "land" &&
    (input.accountType === "home" || input.accountType === "property")
  ) {
    return "land";
  }
  if (input.accountType === "valuable" && input.itemKind === "misc") {
    return "misc";
  }
  if (input.accountType === "vehicle" || input.accountType === "valuable") {
    return input.accountType;
  }
  return "home";
}

/**
 * Extra line under the list. A self-custody wallet names the zpub fact
 * for both SHA-256 Bitcoin and Bitcoin XBT (the account type decides, not the chain).
 */
export function accountFormTypePickerExtraKey(
  type: string,
): AccountFormTypePickerExtraKey | null {
  if (Object.hasOwn(ACCOUNT_FORM_TYPE_PICKER_EXTRA, type)) {
    return ACCOUNT_FORM_TYPE_PICKER_EXTRA[
      type as keyof typeof ACCOUNT_FORM_TYPE_PICKER_EXTRA
    ];
  }
  return null;
}

/** Edit-account type option. A Bitcoin XBT wallet uses the chain name, not "BTC wallet". */
export function accountTypeSelectLabel(input: {
  value: string;
  label: string;
  network?: string | null;
  xbtWalletLabel: string;
}): string {
  if (
    input.value === "btc_wallet" &&
    parseBtcWalletChain(input.network) === "xbt"
  ) {
    return input.xbtWalletLabel;
  }
  return input.label;
}
