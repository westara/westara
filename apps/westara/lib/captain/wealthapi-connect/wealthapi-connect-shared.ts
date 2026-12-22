/** Client-safe WealthAPI connect types — never secrets. */

export type WealthapiConnectConnectionStatus =
  | "pending"
  | "active"
  | "error"
  | "disconnected";

export type WealthapiConnectConnectionPublic = {
  id: string;
  accountId: string;
  cashShell: boolean;
  brandLabel: string;
  bankSlug: string;
  status: WealthapiConnectConnectionStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastImported: number | null;
  lastSkipUnmapped: number | null;
  openQtyGap: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WealthapiAssignRemote = {
  id: string;
  type: "depot" | "cash" | "other";
  name: string;
  currency: string;
};

export type WealthapiConnectSyncResult = {
  imported: number;
  skippedExisting: number;
  skippedUnmapped: number;
  cashAccounts: number;
  importedSample?: { symbol: string; type: string } | null;
  partial: boolean;
  openQtyGap: boolean;
};

export type WealthapiPickerInstitution = {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  bic: null;
  blz: null;
  city: null;
  countries: string[];
  transactionTotalDays: null;
};

export const WEALTHAPI_CONNECT_HELP_ITEM = "data-broker-import";
export const WEALTHAPI_CONNECT_HELP_HREF = `/help?item=${WEALTHAPI_CONNECT_HELP_ITEM}`;
export const WEALTHAPI_CONNECT_PICKER_PREFIX = "wealthapi:";
export const WEALTHAPI_CONNECT_PARTIAL_CODE = "PARTIAL";

export function wealthapiConnectPickerId(slug: string): string {
  return `${WEALTHAPI_CONNECT_PICKER_PREFIX}${slug.trim()}`;
}

export function isWealthapiConnectPickerId(
  id: string | null | undefined,
): boolean {
  return (
    typeof id === "string" && id.startsWith(WEALTHAPI_CONNECT_PICKER_PREFIX)
  );
}

export function wealthapiConnectPickerSlug(
  id: string | null | undefined,
): string | null {
  if (typeof id !== "string" || !isWealthapiConnectPickerId(id)) return null;
  const slug = id.slice(WEALTHAPI_CONNECT_PICKER_PREFIX.length).trim();
  return slug || null;
}

export function wealthapiPickerInstitution(input: {
  slug: string;
  name: string;
  logo?: string | null;
}): WealthapiPickerInstitution {
  const slug = input.slug.trim();
  return {
    id: wealthapiConnectPickerId(slug),
    name: input.name.trim() || slug,
    slug,
    logo: input.logo?.trim() || null,
    bic: null,
    blz: null,
    city: null,
    countries: [],
    transactionTotalDays: null,
  };
}

export function withWealthapiConnectPicker<T extends { id: string }>(
  institutions: readonly T[],
  rows: readonly T[],
): T[] {
  if (rows.length === 0) return institutions.slice();
  const seen = new Set(rows.map((row) => row.id));
  return [...rows, ...institutions.filter((item) => !seen.has(item.id))];
}

export type LiveBookHolenWealthapiInput = {
  wealthapiLabels?: readonly string[];
};

export function wealthapiHolenLabels(
  labels: readonly string[] | null | undefined,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of labels ?? []) {
    const name = raw.trim();
    if (!name || name.toLowerCase() === "wealthapi") continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}
