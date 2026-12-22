/** Cached fleet-account picker loads — command palette, quick log, import. */

import { normalizeInstitutionName } from "@/lib/captain/accounts/account-iban-shared";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import {
  accountListTitleName,
  accountNameCoversInstitution,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";

const PICKER_CACHE_TTL_MS = 60_000;
const PICKER_CACHE_VERSION = 5;

let pickerCache: {
  accounts: FleetAccount[];
  fetchedAt: number;
  version: number;
} | null = null;
let pickerInflight: Promise<FleetAccount[]> | null = null;

export function toFleetAccount(row: AccountSettingsRow): FleetAccount {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    accountType: row.accountType,
    ownerLabel: row.ownerLabel,
    institutionName: normalizeInstitutionName(row.institutionName),
    ibanLast4: row.ibanLast4,
    institutionLogoUrl: row.institutionLogoUrl ?? null,
    connectionStatus: row.connectionStatus,
    hasBankLink: row.hasBankLink,
    hasEtoroConnect: row.hasEtoroConnect,
    hasWealthapiConnect: row.hasWealthapiConnect,
    hasIbkrConnect: row.hasIbkrConnect,
    hasBtcWatchConnection: row.hasWatchOnly,
    statementBook: row.statementBook === true,
  };
}

/** Calm one-line identity for pickers: "Volksbank · ····3000" */
export function accountIdentitySubtitle(account: {
  name?: string | null;
  institutionName?: string | null;
  ibanLast4?: string | null;
  ownerLabel?: string | null;
}): string | null {
  const parts: string[] = [];
  const institution = normalizeInstitutionName(account.institutionName);
  if (institution) parts.push(institution);
  const name = account.name?.trim() ?? "";
  const last4 = account.ibanLast4?.trim();
  if (last4 && !name.includes(last4)) parts.push(`····${last4}`);
  if (parts.length === 0) {
    const owner = account.ownerLabel?.trim();
    if (owner) return owner;
    return null;
  }
  return parts.join(" · ");
}

/**
 * Mobile account list title trailer (name · Inhaber).
 * Owner only — bankdaten use {@link accountBankDetailsLine} on line 2.
 */
export function accountMobileListIdentity(account: {
  ownerLabel?: string | null;
}): string | null {
  const owner = account.ownerLabel?.trim();
  return owner || null;
}

/**
 * Mobile second line: Bankdaten only (institution · masked IBAN).
 * Not statement closing / Endsaldo — that lives in hub / value stats.
 */
export function accountBankDetailsLine(account: {
  institutionName?: string | null;
  ibanLast4?: string | null;
}): string | null {
  return accountIdentitySubtitle({
    institutionName: account.institutionName,
    ibanLast4: account.ibanLast4,
    ownerLabel: null,
  });
}

/** Masked IBAN last-4 for list meta (`····0043`). */
export function accountListLast4Meta(ibanLast4?: string | null): string | null {
  const last4 = ibanLast4?.trim();
  return last4 ? `····${last4}` : null;
}

/**
 * Accounts list line 2 — bankdaten that are not already in the title.
 * AIS default names (`Bank · 0043`) hide this line entirely.
 * Pass `ibanLast4` only when last-4 should sit in this string; list rows
 * keep it in a shrink-0 sibling via {@link accountListLast4Meta}.
 */
export function accountListBankDetailsLine(account: {
  name?: string | null;
  institutionName?: string | null;
  ibanLast4?: string | null;
}): string | null {
  const name = account.name?.trim() ?? "";
  const institution = normalizeInstitutionName(account.institutionName);
  const last4 = account.ibanLast4?.trim() || null;
  const institutionInName = accountNameCoversInstitution(name, institution);
  const last4InName = Boolean(last4 && name.includes(last4));
  const last4Meta = accountListLast4Meta(last4);

  const parts: string[] = [];
  if (institution && !institutionInName) parts.push(institution);
  if (last4Meta && !last4InName) parts.push(last4Meta);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Booking-dialog `<option>` text: "QA XBT TEMP — Кошелёк XBT".
 * Type label is already translated (`accounts.table.xbtWallet` / `btcWallet`).
 */
export function accountPickerDropdownLabel(input: {
  displayName: string;
  typeLabel?: string | null;
  ownerLabel?: string | null;
}): string {
  const name = input.displayName.trim();
  const meta = [input.typeLabel?.trim(), input.ownerLabel?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  return meta ? `${name} — ${meta}` : name;
}

/**
 * Select/option label: "Giro · Volksbank · ····3000"
 * Keeps multi-account households scannable in compact dropdowns.
 */
export function accountOptionLabel(account: {
  name: string;
  institutionName?: string | null;
  ibanLast4?: string | null;
  ownerLabel?: string | null;
}): string {
  const name = account.name.trim() || "Account";
  const identity = accountIdentitySubtitle(account);
  return identity ? `${name} · ${identity}` : name;
}

/**
 * Actuals duplicate-review line: name, then owner / bankdaten not already
 * in the title. Never repeats last4 or institution that AIS baked into `name`.
 */
export function accountSpendIdentityLine(account: {
  name: string;
  institutionName?: string | null;
  ibanLast4?: string | null;
  ownerLabel?: string | null;
}): string {
  const name = account.name.trim();
  const parts: string[] = [];
  if (name) parts.push(name);
  const owner = account.ownerLabel?.trim();
  if (owner && !name.includes(owner)) parts.push(owner);
  const details = accountListBankDetailsLine(account);
  if (details) parts.push(details);
  return parts.join(" · ");
}

/** Map-sheet Link option: "Giro · Max · ····0042". */
export function accountNameOwnerOptionLabel(account: {
  name: string;
  ownerLabel?: string | null;
  ibanLast4?: string | null;
}): string {
  const name = account.name.trim() || "Account";
  const parts = [name];
  const owner = account.ownerLabel?.trim();
  if (owner && !name.includes(owner)) parts.push(owner);
  const last4 = account.ibanLast4?.trim();
  if (last4 && !name.includes(last4)) parts.push(`····${last4}`);
  return parts.join(" · ");
}

/**
 * Collapsed map sentence. The bank row already shows the masked IBAN,
 * and the sheet is grouped by holder, so drop initials and a trailing last-4.
 * "Kontokorrent · NB 0042" + Nina Beispiel → "Kontokorrent · Nina Beispiel".
 */
export function mapSheetLinkedAccountLabel(account: {
  name: string;
  ownerLabel?: string | null;
  ibanLast4?: string | null;
}): string {
  const title =
    accountListTitleName(
      account.name.trim() || "Account",
      true,
      account.ibanLast4,
    ) || "Account";
  const owner = account.ownerLabel?.trim();
  if (owner && !title.includes(owner)) return `${title} · ${owner}`;
  return title;
}

/**
 * Picker row title. Owner and last-4 sit on their own lines.
 * "Kontokorrent · NB 6620" → "Kontokorrent".
 * "Portemonnaie Max Beispiel" with that owner → "Portemonnaie".
 */
export function mapSheetPickerAccountTitle(account: {
  name: string;
  ownerLabel?: string | null;
  ibanLast4?: string | null;
}): string {
  const owner = account.ownerLabel?.trim() ?? "";
  const titled =
    accountListTitleName(
      account.name.trim() || "Account",
      true,
      account.ibanLast4,
    ) || "Account";
  if (!owner || titled === owner) return titled;
  const dotted = ` · ${owner}`;
  if (titled.endsWith(dotted)) {
    return titled.slice(0, -dotted.length).trim() || titled;
  }
  if (titled.endsWith(` ${owner}`)) {
    return titled.slice(0, -owner.length).trim() || titled;
  }
  return titled;
}

/** Map-sheet account picker, one block per Inhaber. The bank holder is first. */
export function mapSheetPickerOwnerGroups<
  T extends { ownerLabel?: string | null },
>(
  accounts: readonly T[],
  holderName?: string | null,
): { owner: string | null; rows: T[] }[] {
  const holder = holderName?.trim().toLowerCase() ?? "";
  const groups = new Map<string, { owner: string | null; rows: T[] }>();
  const order: string[] = [];
  for (const account of accounts) {
    const owner = account.ownerLabel?.trim() || null;
    const key = owner?.toLowerCase() ?? "";
    const existing = groups.get(key);
    if (existing) {
      existing.rows.push(account);
      continue;
    }
    groups.set(key, { owner, rows: [account] });
    order.push(key);
  }
  order.sort((left, right) => {
    const leftHold = holder.length > 0 && left === holder;
    const rightHold = holder.length > 0 && right === holder;
    if (leftHold !== rightHold) return leftHold ? -1 : 1;
    if (!left) return 1;
    if (!right) return -1;
    return left.localeCompare(right);
  });
  return order.flatMap((key) => {
    const group = groups.get(key);
    return group ? [group] : [];
  });
}

/**
 * Same product first inside one Inhaber, then the original order.
 * Mapping a Termineinlage should not bury it under Giro and Karte.
 */
export function mapSheetPickerScanOrder<
  T extends {
    name: string;
    ownerLabel?: string | null;
    ibanLast4?: string | null;
  },
>(rows: readonly T[], productTitle: string): T[] {
  const product = productTitle.trim();
  if (!product) return [...rows];
  const lead: T[] = [];
  const rest: T[] = [];
  for (const row of rows) {
    if (mapSheetPickerAccountTitle(row) === product) lead.push(row);
    else rest.push(row);
  }
  return lead.length === 0 ? [...rows] : [...lead, ...rest];
}

export function invalidateAccountsPickerCache(): void {
  pickerCache = null;
  pickerInflight = null;
}

export async function loadFleetAccountsForPicker(options?: {
  maxAgeMs?: number;
  force?: boolean;
}): Promise<FleetAccount[]> {
  const maxAgeMs = options?.maxAgeMs ?? PICKER_CACHE_TTL_MS;
  const now = Date.now();

  if (
    !options?.force &&
    pickerCache &&
    pickerCache.version === PICKER_CACHE_VERSION &&
    now - pickerCache.fetchedAt < maxAgeMs
  ) {
    return pickerCache.accounts;
  }

  if (pickerInflight) return pickerInflight;

  pickerInflight = fetchAccountsSettingsClient()
    .then((rows) => {
      const accounts = rows.map(toFleetAccount);
      pickerCache = {
        accounts,
        fetchedAt: Date.now(),
        version: PICKER_CACHE_VERSION,
      };
      return accounts;
    })
    .catch(() => {
      // Soft-fail for callers, but do NOT cache empty — a transient /api failure
      // would otherwise hide Account-column names for the full TTL.
      return [] as FleetAccount[];
    })
    .finally(() => {
      pickerInflight = null;
    });

  return pickerInflight;
}
