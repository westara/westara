import {
  defaultAccountNativeCurrency,
  resolveAccountCurrencyOptions,
} from "@/lib/captain/accounts/account-currency-shared";
import type { IlliquidFormPick } from "@/lib/captain/accounts/account-form-type-picker-shared";
import { loanOriginalPrincipalPatch } from "@/lib/captain/accounts/account-hub-actions-shared";
import {
  type AccountFormValues,
  type AccountSettingsRow,
  accountTypeAccentColor,
  DEFAULT_MANUAL_CREATE_ACCOUNT_TYPE,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  type BtcWalletChain,
  parseBtcWalletChain,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  illiquidCreateValueAsOf,
  illiquidFormAccountType,
  illiquidIncludeForFormPick,
  illiquidIncludeForTypePick,
  illiquidIncludeInTotalDefault,
  illiquidPhysicalMetaForType,
  isIlliquidAccountType,
  landAreaFormFields,
  landAreaM2FromInput,
  nextIlliquidIncludeInTotal,
  parseIlliquidPhysicalMeta,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  isBtcAccountType,
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { formSavingsAccount } from "@/lib/captain/budget/savings-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import {
  formatNumberForGermanInput,
  parseGermanMoneyInput,
  parseGermanNumberInput,
} from "@/lib/captain/core/number-input-shared";
import type { AccountType } from "@/lib/captain/core/types";

export function emptyAccountForm(
  portfolioBase: string,
  defaultType: AccountType = DEFAULT_MANUAL_CREATE_ACCOUNT_TYPE,
): AccountFormValues {
  return {
    name: "",
    accountType: defaultType,
    asPortemonnaie: false,
    nativeCurrency: defaultAccountNativeCurrency(defaultType, portfolioBase),
    ownerLabel: "",
    attribution: "unassigned",
    color: accountTypeAccentColor(defaultType),
    iban: "",
    institutionName: "",
    externalRef: "",
    network: "",
    notes: "",
    yourValue: "",
    valueAsOf: "",
    purchaseAmount: "",
    purchaseDate: "",
    includeInTotal: illiquidIncludeInTotalDefault(defaultType),
    savingsAccount: null,
    statementBook: false,
    linkedLoanAccountId: "",
    remainingPrincipal: "",
    remainingPrincipalAsOf: "",
    originalPrincipal: "",
    livingSpaceM2: "",
    yearBuilt: "",
    mileageKm: "",
    metal: "",
    form: "",
    weightGrams: "",
    fineness: "",
    siteKind: "",
    landUse: "",
    landArea: "",
    landAreaUnit: "ha",
    itemKind: "",
    miscKind: "",
  };
}

export function accountToFormValues(
  account: AccountSettingsRow | null,
  portfolioBase: string,
  defaultType?: AccountType,
): AccountFormValues {
  if (!account) return emptyAccountForm(portfolioBase, defaultType);
  return {
    name: account.name,
    accountType: illiquidFormAccountType(account.accountType) as AccountType,
    nativeCurrency:
      account.nativeCurrency ??
      defaultAccountNativeCurrency(account.accountType, portfolioBase),
    ownerLabel: account.ownerLabel ?? "",
    attribution: account.attribution ?? "unassigned",
    color: accountTypeAccentColor(account.accountType),
    iban: account.iban ?? "",
    institutionName: account.institutionName ?? "",
    externalRef: account.externalRef ?? "",
    network: isBtcWalletAccountType(account.accountType)
      ? (parseBtcWalletChain(account.network) ?? "bitcoin")
      : (account.network ?? ""),
    notes: account.notes ?? "",
    yourValue: account.yourValue == null ? "" : String(account.yourValue),
    valueAsOf: account.valueAsOf ?? "",
    purchaseAmount:
      account.purchaseAmount == null ? "" : String(account.purchaseAmount),
    purchaseDate: account.purchaseDate ?? "",
    includeInTotal:
      account.includeInTotal ??
      illiquidIncludeInTotalDefault(account.accountType),
    savingsAccount: account.savingsAccount ?? null,
    statementBook: account.statementBook === true,
    linkedLoanAccountId: account.linkedLoanAccountId ?? "",
    remainingPrincipal:
      account.remainingPrincipal == null
        ? ""
        : String(account.remainingPrincipal),
    remainingPrincipalAsOf: account.remainingPrincipalAsOf ?? "",
    originalPrincipal:
      account.originalPrincipal == null
        ? ""
        : String(account.originalPrincipal),
    livingSpaceM2:
      account.illiquidMeta?.livingSpaceM2 == null
        ? ""
        : String(account.illiquidMeta.livingSpaceM2),
    yearBuilt:
      account.illiquidMeta?.yearBuilt == null
        ? ""
        : String(account.illiquidMeta.yearBuilt),
    mileageKm:
      account.illiquidMeta?.mileageKm == null
        ? ""
        : String(account.illiquidMeta.mileageKm),
    metal: account.illiquidMeta?.metal ?? "",
    form: account.illiquidMeta?.form ?? "",
    weightGrams:
      account.illiquidMeta?.weightGrams == null
        ? ""
        : formatNumberForGermanInput(account.illiquidMeta.weightGrams, {
            grouping: false,
          }),
    fineness:
      account.illiquidMeta?.fineness == null
        ? ""
        : String(account.illiquidMeta.fineness),
    siteKind: account.illiquidMeta?.siteKind === "land" ? "land" : "",
    landUse: account.illiquidMeta?.landUse ?? "",
    ...landAreaFormFields(account.illiquidMeta?.landAreaM2),
    itemKind: account.illiquidMeta?.itemKind === "misc" ? "misc" : "",
    miscKind: account.illiquidMeta?.miscKind ?? "",
  };
}

/**
 * Sheet open state. A new Sachwert gets today's value date. Edit keeps the
 * stored date. The stamp stays out of accountToFormValues so a new row does
 * not open Weitere Angaben.
 */
export function initialAccountFormValues(input: {
  mode: "create" | "edit";
  account: AccountSettingsRow | null;
  portfolioBase: string;
  defaultAccountType?: AccountType;
  defaultName?: string;
  /** Tests pin the calendar day. The sheet uses the local today. */
  today?: string;
}): AccountFormValues {
  const today = input.today ?? isoDateToday();
  const next = accountToFormValues(
    input.mode === "edit" ? input.account : null,
    input.portfolioBase,
    input.defaultAccountType,
  );
  if (input.mode === "create") {
    const name = input.defaultName?.trim();
    if (name) next.name = name;
    next.valueAsOf = illiquidCreateValueAsOf({
      accountType: next.accountType,
      current: next.valueAsOf,
      today,
    });
  }
  if (
    next.accountType === "loan" &&
    next.remainingPrincipalAsOf.trim() === ""
  ) {
    next.remainingPrincipalAsOf = today;
  }
  return next;
}

/** Sachwert row pick. Land stores `home`. Other stores `valuable`. */
export function withIlliquidFormPick(
  prev: AccountFormValues,
  pick: string,
  baseCode: string,
  options?: { firstPick?: boolean },
): AccountFormValues {
  const nextPick: IlliquidFormPick =
    pick === "land" ||
    pick === "vehicle" ||
    pick === "valuable" ||
    pick === "misc"
      ? pick
      : "home";
  const nextType: AccountType =
    nextPick === "vehicle"
      ? "vehicle"
      : nextPick === "valuable" || nextPick === "misc"
        ? "valuable"
        : "home";
  const next = withAccountFormType(prev, nextType, baseCode);
  return {
    ...next,
    siteKind: nextPick === "land" ? "land" : "",
    itemKind: nextPick === "misc" ? "misc" : "",
    includeInTotal: illiquidIncludeForFormPick({
      firstPick: options?.firstPick === true,
      toPick: nextPick,
      current: prev.includeInTotal,
    }),
  };
}

/**
 * Weight in grams. One comma is a decimal, also with three digits behind it:
 * `31,103` is an ounce of gold. A dot groups thousands: `1.000` is a kilo.
 */
export function parseWeightInput(value: string): number | null {
  return /^\d+,\d+$/.test(value.trim())
    ? parseGermanNumberInput(value)
    : parseGermanMoneyInput(value);
}

/** Fineness in parts per thousand. `0,999` is another way to write 999. */
export function parseFinenessInput(value: string): number | null {
  const n = parseGermanMoneyInput(value);
  if (n == null || n <= 0 || n >= 1) return n;
  return Math.round(n * 1_000_000) / 1000;
}

export function illiquidMetaFromForm(values: AccountFormValues) {
  return illiquidPhysicalMetaForType(
    parseIlliquidPhysicalMeta({
      livingSpaceM2: parseGermanMoneyInput(values.livingSpaceM2),
      yearBuilt: parseGermanMoneyInput(values.yearBuilt),
      mileageKm: parseGermanMoneyInput(values.mileageKm),
      metal: values.metal.trim() || undefined,
      form: values.form.trim() || undefined,
      weightGrams: parseWeightInput(values.weightGrams),
      fineness: parseFinenessInput(values.fineness),
      siteKind: values.siteKind === "land" ? "land" : undefined,
      landUse: values.landUse.trim() || undefined,
      itemKind: values.itemKind === "misc" ? "misc" : undefined,
      miscKind: values.miscKind.trim() || undefined,
      landAreaM2: landAreaM2FromInput(
        parseGermanMoneyInput(values.landArea),
        values.landAreaUnit,
      ),
    }),
    values.accountType,
  );
}

/** Create-list Portemonnaie. Bargeld in EUR, flagged, name left blank. */
export function withPortemonnaieFormPick(
  prev: AccountFormValues,
  baseCode: string,
): AccountFormValues {
  return {
    ...withAccountFormType(prev, "bank_cash", baseCode),
    asPortemonnaie: true,
    nativeCurrency: "EUR",
  };
}

/** Type change inside the account sheet. BTC settles in the portfolio base. */
export function withAccountFormType(
  prev: AccountFormValues,
  nextType: AccountType,
  baseCode: string,
  options?: { firstIlliquidPick?: boolean },
): AccountFormValues {
  const nativeCurrency = isBtcAccountType(nextType)
    ? defaultAccountNativeCurrency(nextType, baseCode)
    : resolveAccountCurrencyOptions(nextType).includes(prev.nativeCurrency)
      ? prev.nativeCurrency
      : defaultAccountNativeCurrency(nextType, baseCode);
  const includeInTotal = isIlliquidAccountType(nextType)
    ? illiquidIncludeForTypePick({
        firstPick: options?.firstIlliquidPick === true,
        fromType: prev.accountType,
        toType: nextType,
        current: prev.includeInTotal,
      })
    : nextIlliquidIncludeInTotal({
        fromType: prev.accountType,
        toType: nextType,
        current: prev.includeInTotal,
      });
  return {
    ...prev,
    accountType: nextType,
    asPortemonnaie: false,
    statementBook: nextType === "bank_portfolio" ? prev.statementBook : false,
    nativeCurrency,
    includeInTotal,
    remainingPrincipalAsOf:
      nextType === "loan" && prev.remainingPrincipalAsOf.trim() === ""
        ? isoDateToday()
        : prev.remainingPrincipalAsOf,
  };
}

/**
 * `iban` field of the account save payload.
 * Create: the entered value or null. Edit: only sent when it changes something:
 * - the user typed a new IBAN (sent as entered; the server keeps last4 and
 *   the full IBAN, sealed when the household book envelope is configured);
 *   one to four characters keep last4 only and drop a stored full IBAN;
 * - the user emptied a field that had a value (explicit clear -> null);
 * - the account moved from a cash type to a non-bank type (clear -> null).
 * Otherwise omitted, so PATCH keeps `iban` / `ibanLast4`. Last4-only rows open
 * with an empty field, so saving them used to send null and wipe ibanLast4.
 */
export function accountIbanPayload(input: {
  mode: "create" | "edit";
  accountType: AccountType;
  iban: string;
  initialIban: string;
  initialAccountType: string | null;
}): { iban?: string | null } {
  const isCash = isCashAccountType(input.accountType);
  const entered = input.iban.trim();
  if (input.mode === "create") return { iban: isCash ? entered || null : null };
  if (!isCash) {
    return isCashAccountType(input.initialAccountType) ? { iban: null } : {};
  }
  if (entered === input.initialIban.trim()) return {};
  return { iban: entered || null };
}

/**
 * POST/PATCH body for the account form. `name` is already trimmed.
 * `walletChain` is set only after a btc_wallet chain passed validation.
 */
export function accountFormWritePayload(input: {
  mode: "create" | "edit";
  name: string;
  values: AccountFormValues;
  baseCode: string;
  isIlliquid: boolean;
  isLoanOther: boolean;
  initialIban: string;
  initialAccountType: string | null;
  walletChain: BtcWalletChain | null;
}) {
  const { mode, name, values, baseCode, isIlliquid, isLoanOther, walletChain } =
    input;
  const showBankIdentity =
    isCashAccountType(values.accountType) ||
    values.accountType === "bank_portfolio";
  const showExternalRef =
    values.accountType === "bank_portfolio" ||
    isBtcExchangeAccountType(values.accountType);
  // BTC accounts hold Bitcoin; nativeCurrency is reporting fiat only, never shown in the form.
  const nativeCurrency = values.asPortemonnaie
    ? "EUR"
    : isBtcAccountType(values.accountType)
      ? defaultAccountNativeCurrency(values.accountType, baseCode)
      : values.nativeCurrency.trim().toUpperCase();
  // notes stay UI-hidden so PATCH preserves them. Network is the wallet chain.
  return {
    name,
    accountType: values.accountType,
    nativeCurrency,
    ownerLabel: values.ownerLabel.trim() || null,
    // Accent is type-owned server-side; send for create storage only.
    color: accountTypeAccentColor(values.accountType),
    // Edit: only when the user changed the IBAN (keeps a stored ibanLast4).
    ...accountIbanPayload({
      mode,
      accountType: values.accountType,
      iban: values.iban,
      initialIban: input.initialIban,
      initialAccountType: input.initialAccountType,
    }),
    institutionName: showBankIdentity
      ? values.institutionName.trim() || null
      : isBtcExchangeAccountType(values.accountType)
        ? values.institutionName.trim() || null
        : null,
    // Omit externalRef for btc_wallet (preserve legacy); clear for cash; set for depot/exchange.
    ...(isBtcWalletAccountType(values.accountType)
      ? { network: walletChain }
      : {
          externalRef: showExternalRef
            ? values.externalRef.trim() || null
            : null,
        }),
    ...(isIlliquid
      ? {
          yourValue: parseGermanMoneyInput(values.yourValue),
          valueAsOf: values.valueAsOf.trim() || null,
          purchaseAmount: parseGermanMoneyInput(values.purchaseAmount),
          purchaseDate: values.purchaseDate.trim() || null,
          includeInTotal: values.includeInTotal,
          linkedLoanAccountId: values.linkedLoanAccountId.trim() || null,
          illiquidMeta: illiquidMetaFromForm(values),
        }
      : {}),
    ...(isLoanOther
      ? {
          remainingPrincipal: parseGermanMoneyInput(values.remainingPrincipal),
          remainingPrincipalAsOf: values.remainingPrincipalAsOf.trim() || null,
          // Darlehensbetrag is stored only on `loan` (DB check).
          ...(values.accountType === "loan"
            ? loanOriginalPrincipalPayload(values.originalPrincipal)
            : {}),
        }
      : {}),
    // What the switch shows on a new cash account is what gets saved.
    ...(values.savingsAccount != null ||
    (mode === "create" &&
      values.accountType === "bank_cash" &&
      !values.asPortemonnaie)
      ? { savingsAccount: formSavingsAccount(values, mode) }
      : {}),
    statementBook:
      values.accountType === "bank_portfolio" && values.statementBook,
    ...(mode === "create" && values.asPortemonnaie
      ? { asPortemonnaie: true }
      : {}),
  };
}

/**
 * Payload Darlehensbetrag: a valid amount, null for a blank field (clears),
 * and nothing at all for an unreadable or zero draft, so a typo never wipes
 * the stored amount.
 */
function loanOriginalPrincipalPayload(text: string): {
  originalPrincipal?: number | null;
} {
  const patch = loanOriginalPrincipalPatch(text);
  return patch.ok ? { originalPrincipal: patch.originalPrincipal } : {};
}
