/** Client-safe eToro connect types — never secrets. */

export type EtoroConnectConnectionStatus = "active" | "error" | "disconnected";

export type EtoroConnectConnectionPublic = {
  id: string;
  accountId: string;
  /** True when status was asked for a child shell, not the depot. */
  cashShell: boolean;
  /** Child book kind when cashShell is true. */
  childKind: "cash" | "crypto" | "copy" | null;
  username: string | null;
  cidLast4: string;
  status: EtoroConnectConnectionStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastImported: number | null;
  lastSkipCfd: number | null;
  lastSkipCopy: number | null;
  lastSkipLeverage: number | null;
  lastSkipUnmapped: number | null;
  openQtyGap: boolean;
  createdAt: string;
  updatedAt: string;
};

export type EtoroConnectPreview = {
  username: string | null;
  cidLast4: string;
  realCidMasked: string;
};

export type EtoroConnectImportedSample = {
  symbol: string;
  type: string;
};

export type EtoroConnectSyncResult = {
  imported: number;
  skippedExisting: number;
  skippedCfd: number;
  skippedLeverage: number;
  skippedCopy: number;
  skippedUnmapped: number;
  cashAccounts: number;
  /** First new Activity row this Holen — toast names it when imported trades = 1. */
  importedSample?: EtoroConnectImportedSample | null;
  /** Set when Cash Giro was skipped (missing money.balance:read, empty, or error). */
  cashSkipReason: "scope" | "empty" | "error" | "unsupported" | null;
  partial: boolean;
  openQtyGap: boolean;
};

export const ETORO_CONNECT_SYNC_BUDGET_MS_DEFAULT = 100_000;
export const ETORO_CONNECT_MAX_PER_USER_DEFAULT = 5;
/** Vendor cap is 60 GET/min — default just under 1 req/s. */
export const ETORO_CONNECT_PACE_MS_DEFAULT = 1100;

export function etoroConnectPaceMsFromEnv(
  raw: string | null | undefined,
): number {
  const n = Number(raw ?? String(ETORO_CONNECT_PACE_MS_DEFAULT));
  if (!Number.isFinite(n)) return ETORO_CONNECT_PACE_MS_DEFAULT;
  return Math.min(10_000, Math.max(500, Math.floor(n)));
}

/** Persisted `last_error` when history will continue on the next cron/Holen. */
export const ETORO_CONNECT_PARTIAL_CODE = "PARTIAL";
/** Legacy free-text stamp from the first implementation. */
export const ETORO_CONNECT_PARTIAL_LEGACY =
  "Large history — sync continuing on next run";

export const ETORO_CONNECT_HELP_ITEM = "etoro-connect";
export const ETORO_CONNECT_HELP_HREF = `/help?item=${ETORO_CONNECT_HELP_ITEM}`;
/** eToro web Trading settings — API Key Management lives here. */
export const ETORO_KEYS_EXTERNAL_HREF = "https://www.etoro.com/settings/trade";

/**
 * Connect-bank picker sentinel — listed with finAPI banks, routed to Read-key.
 * Never a finAPI institution id.
 */
export const ETORO_CONNECT_PICKER_ID = "etoro:connect";
export const ETORO_CONNECT_PICKER_NAME = "eToro";
export const ETORO_CONNECT_PICKER_LOGO_HREF = "/institutions/etoro-mark.svg";

export function isEtoroConnectPickerId(id: string | null | undefined): boolean {
  return id === ETORO_CONNECT_PICKER_ID;
}

/** Same shape as a bank picker row — logo tile, no BLZ/city meta. */
export function etoroConnectPickerInstitution(): {
  id: typeof ETORO_CONNECT_PICKER_ID;
  name: typeof ETORO_CONNECT_PICKER_NAME;
  bic: null;
  blz: null;
  city: null;
  logo: typeof ETORO_CONNECT_PICKER_LOGO_HREF;
  countries: string[];
  transactionTotalDays: null;
} {
  return {
    id: ETORO_CONNECT_PICKER_ID,
    name: ETORO_CONNECT_PICKER_NAME,
    bic: null,
    blz: null,
    city: null,
    logo: ETORO_CONNECT_PICKER_LOGO_HREF,
    countries: [],
    transactionTotalDays: null,
  };
}

/** Prepend eToro into the same institution list captains already scan. */
export function withEtoroConnectPicker<T extends { id: string }>(
  institutions: readonly T[],
  include: boolean,
  row: T,
): T[] {
  if (!include) return institutions.slice();
  return [row, ...institutions.filter((item) => item.id !== row.id)];
}

export type LiveBookHolenLabelsInput = {
  etoro: boolean;
  ibkr?: boolean;
  wealthapiLabels?: readonly string[];
  bankLabel: string | null;
  bankCount?: number;
  banksManyLabel?: string | null;
};

/** H1 Holen source labels — brand names, never protocol. */
export function liveBookHolenLabels(input: LiveBookHolenLabelsInput): string[] {
  const out: string[] = [];
  if (input.etoro) out.push("eToro");
  if (input.ibkr) out.push("IBKR");
  for (const label of input.wealthapiLabels ?? []) {
    const name = label.trim();
    if (name && name.toLowerCase() !== "wealthapi") out.push(name);
  }
  const many = input.banksManyLabel?.trim() ?? "";
  if ((input.bankCount ?? 0) > 1 && many) {
    out.push(many);
    return out;
  }
  const bank = input.bankLabel?.trim() ?? "";
  if (bank) out.push(bank);
  return out;
}

export function joinLiveBookHolenLabels(labels: readonly string[]): string {
  return labels.filter((s) => s.trim().length > 0).join(" · ");
}

export type LiveBookChipLabelInput = {
  /** Brand names only — eToro, IBKR, depot brands. No bank, no holders. */
  brokerLabels: readonly string[];
  /** Institution plus holders (`Bank · Person · Person`). Chip keeps the institution. */
  bankLabel: string | null;
  bankCount: number;
  /** Already translated, e.g. "3 Banken". */
  banksManyLabel?: string | null;
};

/**
 * Header sync chip. Brokers stay. Several banks collapse to the count.
 * One bank drops the holder list — that list belongs in the chip detail.
 */
export function compactLiveBookChipLabel(
  input: LiveBookChipLabelInput,
): string {
  const parts = input.brokerLabels
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
  if (input.bankCount > 1) {
    const many = input.banksManyLabel?.trim() ?? "";
    if (many) parts.push(many);
  } else {
    const bank = input.bankLabel?.split(" · ")[0]?.trim() ?? "";
    if (bank) parts.push(bank);
  }
  return parts.join(" · ");
}

export function depotHolenSourceLabels(input: {
  etoro: boolean;
  bankLabel: string | null;
}): string[] {
  return liveBookHolenLabels(input);
}

export const joinDepotHolenSources = joinLiveBookHolenLabels;
