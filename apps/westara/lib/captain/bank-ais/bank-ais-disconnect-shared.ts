/**
 * Remove bank connection vs unlink one Konto vs wipe — pure contracts.
 * Vendor consent is the bank login, not one Westara Konto.
 */

export const BANK_AIS_VENDOR_REVOKE_DELAY_MS = 30 * 60 * 1000;

/** Vendor DELETE of a login that is already gone. */
export function bankAisVendorRevokeIsGone(err: unknown): boolean {
  const message = err instanceof Error ? err.message : "";
  return /_HTTP_404$/.test(message);
}
export const BANK_AIS_WIPE_RESTORE_MS = 30 * 24 * 60 * 60 * 1000;

export const BANK_AIS_DISCONNECT_AUDIT_ACTION = "bank.ais_disconnect";
export const BANK_AIS_WIPE_AUDIT_ACTION = "bank.ais_wipe";

export const BANK_AIS_DISCONNECT_EVENTS = [
  "unlinked_account",
  "scheduled",
  "undone",
  "vendor_revoked",
] as const;

export type BankAisDisconnectEvent =
  (typeof BANK_AIS_DISCONNECT_EVENTS)[number];

export const BANK_AIS_WIPE_EVENTS = ["wiped", "restored", "purged"] as const;

export type BankAisWipeEvent = (typeof BANK_AIS_WIPE_EVENTS)[number];

export function normalizeBankAisWipeConfirm(
  value: string | null | undefined,
): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
}

export function bankAisWipeConfirmMatches(
  typed: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  const needle = normalizeBankAisWipeConfirm(expected);
  if (needle.length < 2) return false;
  return normalizeBankAisWipeConfirm(typed) === needle;
}

export function bankAisDisconnectUndoUntil(
  scheduledAt: Date,
  delayMs: number = BANK_AIS_VENDOR_REVOKE_DELAY_MS,
): Date {
  return new Date(scheduledAt.getTime() + delayMs);
}

export function bankAisDisconnectUndoRemainingMs(
  scheduledAtIso: string | null | undefined,
  nowMs: number,
  delayMs: number = BANK_AIS_VENDOR_REVOKE_DELAY_MS,
): number {
  if (!scheduledAtIso) return 0;
  const scheduled = Date.parse(scheduledAtIso);
  if (!Number.isFinite(scheduled)) return 0;
  return Math.max(0, scheduled + delayMs - nowMs);
}

export function bankAisWipeRestoreUntil(
  wipedAt: Date,
  restoreMs: number = BANK_AIS_WIPE_RESTORE_MS,
): Date {
  return new Date(wipedAt.getTime() + restoreMs);
}

export function bankAisWipeRestoreOptionalText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function bankAisWipeRestoreOptionalNumeric(
  value: unknown,
): string | null {
  if (value == null) return null;
  const text = String(value);
  return text.length > 0 ? text : null;
}

export function bankAisWipeRestoreLogbookFeeFields(raw: {
  feeBase?: unknown;
  taxBase?: unknown;
  exchange?: unknown;
}): {
  feeBase: string | null;
  taxBase: string | null;
  exchange: string | null;
} {
  return {
    feeBase: bankAisWipeRestoreOptionalNumeric(raw.feeBase),
    taxBase: bankAisWipeRestoreOptionalNumeric(raw.taxBase),
    exchange: bankAisWipeRestoreOptionalText(raw.exchange),
  };
}

/** Statuses Trennen may restore — never `revoked`. */
export const BANK_AIS_DISCONNECT_RESTORE_STATUSES = [
  "pending",
  "linked",
  "expired",
  "error",
] as const;

export type BankAisDisconnectRestoreStatus =
  (typeof BANK_AIS_DISCONNECT_RESTORE_STATUSES)[number];

export function parseBankAisDisconnectRestoreStatus(
  raw: string | null | undefined,
): BankAisDisconnectRestoreStatus {
  if (
    raw === "pending" ||
    raw === "linked" ||
    raw === "expired" ||
    raw === "error"
  ) {
    return raw;
  }
  return "linked";
}

/** Wipe is only after the bank connection is removed, or while vendor DELETE is still outstanding. */
export function bankAisVendorGroupAllowsWipe(
  remotes: readonly {
    status: string;
    disconnectScheduledAt?: string | Date | null;
  }[],
): boolean {
  if (remotes.length === 0) return false;
  return remotes.every(
    (row) =>
      row.status === "revoked" ||
      (row.disconnectScheduledAt != null &&
        String(row.disconnectScheduledAt).length > 0),
  );
}

export function bankAisWipeBatchMatchesVendorGroup(
  batch: {
    originConnectionId?: string | null;
    vendorConnectionId?: string | null;
    restoredAt?: string | null;
  },
  group: {
    id?: string | null;
    connections: readonly {
      id: string;
      vendorConnectionId?: string | null;
    }[];
  },
): boolean {
  const originIds = new Set(group.connections.map((row) => row.id));
  const groupId = group.id?.trim();
  if (groupId) originIds.add(groupId);
  const origin = batch.originConnectionId?.trim();
  if (origin && originIds.has(origin)) return true;
  const vendor = batch.vendorConnectionId?.trim();
  if (!vendor) return false;
  return group.connections.some(
    (row) => (row.vendorConnectionId?.trim() ?? "") === vendor,
  );
}

export function bankAisVendorGroupHasPendingDisconnect(
  connections: readonly { disconnectScheduledAt?: string | Date | null }[],
): boolean {
  return connections.some(
    (row) =>
      row.disconnectScheduledAt != null &&
      String(row.disconnectScheduledAt).length > 0,
  );
}

/**
 * Integrationen drops a removed login immediately.
 * The row stays only while vendor DELETE is still outstanding, or while a
 * wipe batch can still be restored.
 */
export function bankAisVendorGroupShouldShowOnIntegrationen(
  group: {
    id?: string | null;
    connections: readonly {
      id: string;
      status: string;
      vendorConnectionId?: string | null;
      disconnectScheduledAt?: string | Date | null;
    }[];
  },
  batches: readonly {
    originConnectionId?: string | null;
    vendorConnectionId?: string | null;
    restoredAt?: string | null;
  }[],
): boolean {
  if (group.connections.some((row) => row.status !== "revoked")) return true;
  if (bankAisVendorGroupHasPendingDisconnect(group.connections)) return true;
  return batches.some(
    (batch) =>
      !batch.restoredAt && bankAisWipeBatchMatchesVendorGroup(batch, group),
  );
}

export type BankAisDisconnectPreviewAccount = {
  id: string;
  name: string;
};

export function bankAisDisconnectHostNames(
  accounts: readonly BankAisDisconnectPreviewAccount[],
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const row of accounts) {
    const name = row.name.trim();
    if (!name || seen.has(row.id)) continue;
    seen.add(row.id);
    names.push(name);
  }
  return names;
}

export const BANK_AIS_REVOKE_RETRY_PREFIX = "VENDOR_REVOKE_RETRY:";
export const BANK_AIS_REVOKE_MANUAL_PREFIX = "VENDOR_REVOKE_MANUAL:";
export const BANK_AIS_REVOKE_MAX_ATTEMPTS = 8;

export function parseBankAisRevokeAttempts(
  lastError: string | null | undefined,
): number {
  const raw = (lastError ?? "").trim();
  if (raw.startsWith(BANK_AIS_REVOKE_RETRY_PREFIX)) {
    const rest = raw.slice(BANK_AIS_REVOKE_RETRY_PREFIX.length);
    const n = Number.parseInt(rest.split(":")[0] ?? "", 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

export function nextBankAisRevokeRetry(input: {
  attempts: number;
  now: Date;
  code: string;
}): { manual: boolean; lastError: string; nextAt: Date | null } {
  const n = input.attempts + 1;
  const code = (input.code ?? "").replace(/:/g, " ").slice(0, 40).trim();
  if (n >= BANK_AIS_REVOKE_MAX_ATTEMPTS) {
    return {
      manual: true,
      lastError: `${BANK_AIS_REVOKE_MANUAL_PREFIX}${n}:${code}`,
      nextAt: null,
    };
  }
  const delayH = Math.min(24, 2 ** (n - 1));
  const nextAt = new Date(input.now.getTime() + delayH * 60 * 60 * 1000);
  return {
    manual: false,
    lastError: `${BANK_AIS_REVOKE_RETRY_PREFIX}${n}:${code}`,
    nextAt,
  };
}
