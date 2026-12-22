/** Client-safe Ops Open Banking attention list — no IBANs, amounts, or bank names. */

import { AIS_BOOKING_STALE_AFTER_DAYS } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  BANK_AIS_CONSENT_INCOMPLETE,
  bankAisIsAbandonedIncompleteConsent,
  bankAisNeedsReauthSoon,
  isBankAisAccessExpired,
  parseBankAisAddScopePending,
} from "@/lib/captain/bank-ais/bank-ais-shared";

export const OPS_OPEN_BANKING_ATTENTION_LIMIT = 25;

/** Cap raw connection scans so a noisy table cannot blow the Ops page. */
export const OPS_OPEN_BANKING_CONNECTION_SCAN_CAP = 400;

export type OpsOpenBankingAttentionReason =
  | "error"
  | "expired"
  | "consent_incomplete"
  | "add_scope_miss"
  | "reauth_soon"
  | "stale_bookings";

export type OpsOpenBankingErrorBucket =
  | "consent_incomplete"
  | "consent_expired"
  | "unmapped"
  | "host_mismatch"
  | "add_scope"
  | "vendor"
  | "other";

export type OpsOpenBankingPlaybook = {
  headline: string;
  steps: string[];
  selfHealingLikely: boolean;
};

export type OpsOpenBankingAttentionRow = {
  householdId: string;
  householdName: string;
  ownerEmail: string;
  errorCount: number;
  expiredCount: number;
  reauthSoonCount: number;
  incompleteCount: number;
  addScopeMissCount: number;
  staleBookingCount: number;
  linkedCount: number;
  lastSyncedAt: string | null;
  primaryReason: OpsOpenBankingAttentionReason;
  errorBucket: OpsOpenBankingErrorBucket | null;
  playbook: OpsOpenBankingPlaybook;
};

export type OpsOpenBankingAttentionConnection = {
  userId: string;
  status: string;
  accessExpiresAt: string | null;
  lastSyncedAt: string | null;
  lastError?: string | null;
  vendorConnectionId?: string | null;
  accountId?: string | null;
  providerAccountId?: string | null;
  updatedAt?: string | Date | null;
};

export type OpsOpenBankingAttentionHousehold = {
  ownerUserId: string;
  householdId: string;
  householdName: string;
  ownerEmail: string;
};

export const OPS_OPEN_BANKING_ERROR_BUCKET_LABELS: Record<
  OpsOpenBankingErrorBucket,
  string
> = {
  consent_incomplete: "Incomplete form",
  consent_expired: "Consent expired",
  unmapped: "Not assigned",
  host_mismatch: "Mapped onto depot",
  add_scope: "Extra type needs another form",
  vendor: "Bank did not return data",
  other: "Other",
};

export function labelOpsOpenBankingErrorBucket(
  bucket: OpsOpenBankingErrorBucket | null | undefined,
): string | null {
  if (!bucket) return null;
  return OPS_OPEN_BANKING_ERROR_BUCKET_LABELS[bucket];
}

/** Collapse last_error into a stable ops bucket — never IBANs or bank names. */
export function bucketOpsOpenBankingLastError(
  lastError: string | null | undefined,
): OpsOpenBankingErrorBucket | null {
  const raw = lastError?.trim() ?? "";
  if (!raw) return null;
  if (parseBankAisAddScopePending(raw)) return "add_scope";
  const lower = raw.toLowerCase();
  if (
    raw === BANK_AIS_CONSENT_INCOMPLETE ||
    lower.includes("consent did not complete") ||
    lower.includes("bank_ais_not_linked")
  ) {
    return "consent_incomplete";
  }
  if (
    lower.includes("consent expired") ||
    lower.includes("reconnect your bank")
  ) {
    return "consent_expired";
  }
  if (
    lower.includes("link this bank") ||
    lower.includes("account_not_linked")
  ) {
    return "unmapped";
  }
  if (
    lower.includes("mapped onto a depot") ||
    lower.includes("host_mismatch")
  ) {
    return "host_mismatch";
  }
  if (
    /finapi_http|banksapi_http|vendor/i.test(raw) ||
    lower.includes("did not return") ||
    lower.includes("try again or renew")
  ) {
    return "vendor";
  }
  if (raw.startsWith("VENDOR_REVOKE_MANUAL:")) return "vendor";
  return "other";
}

export function classifyOpsOpenBankingAttention(
  connection: OpsOpenBankingAttentionConnection,
  now: Date = new Date(),
): OpsOpenBankingAttentionReason | null {
  if (bankAisIsAbandonedIncompleteConsent(connection, now)) {
    return "consent_incomplete";
  }
  if (connection.status === "error") return "error";
  if (
    connection.status === "expired" ||
    isBankAisAccessExpired(connection.accessExpiresAt, now)
  ) {
    return "expired";
  }
  if (
    connection.status === "linked" &&
    parseBankAisAddScopePending(connection.lastError)
  ) {
    return "add_scope_miss";
  }
  if (
    connection.status === "linked" &&
    bankAisNeedsReauthSoon(connection.accessExpiresAt, now)
  ) {
    return "reauth_soon";
  }
  return null;
}

export function pickOpsOpenBankingAttentionReason(counts: {
  errorCount: number;
  expiredCount: number;
  incompleteCount: number;
  reauthSoonCount: number;
  staleBookingCount?: number;
  addScopeMissCount?: number;
}): OpsOpenBankingAttentionReason | null {
  if (counts.errorCount > 0) return "error";
  if (counts.expiredCount > 0) return "expired";
  if (counts.incompleteCount > 0) return "consent_incomplete";
  if ((counts.addScopeMissCount ?? 0) > 0) return "add_scope_miss";
  if (counts.reauthSoonCount > 0) return "reauth_soon";
  if ((counts.staleBookingCount ?? 0) > 0) return "stale_bookings";
  return null;
}

export function opsOpenBankingAttentionReasonRank(
  reason: OpsOpenBankingAttentionReason,
): number {
  if (reason === "error") return 0;
  if (reason === "expired") return 1;
  if (reason === "consent_incomplete") return 2;
  if (reason === "add_scope_miss") return 3;
  if (reason === "reauth_soon") return 4;
  return 5;
}

export function buildOpsOpenBankingCaptainPlaybook(input: {
  primaryReason: OpsOpenBankingAttentionReason | null;
  errorCount?: number;
  expiredCount?: number;
  incompleteCount?: number;
  reauthSoonCount?: number;
  linkedCount?: number;
  errorBucket?: OpsOpenBankingErrorBucket | null;
  staleBookingCount?: number;
  addScopeMissCount?: number;
}): OpsOpenBankingPlaybook | null {
  const linked = input.linkedCount ?? 0;
  const bucket = input.errorBucket;
  if (input.primaryReason === "error") {
    const bucketLabel = labelOpsOpenBankingErrorBucket(bucket);
    return {
      headline:
        (input.errorCount ?? 1) === 1
          ? "One live bank login is in error"
          : `${input.errorCount} live bank logins are in error`,
      steps: [
        bucketLabel
          ? `Cause: ${bucketLabel}.`
          : "Cause is not classified — treat as a Holen/sync miss.",
        "Ask the tenant to Holen on Accounts. If it repeats, Zugang erneuern.",
        linked > 0
          ? `${linked} other login${linked === 1 ? " is" : "s are"} still linked.`
          : "No other live logins on this tenant.",
        "File import (CSV/CAMT) stays available. Never request bank passwords.",
      ],
      selfHealingLikely: bucket === "vendor",
    };
  }
  if (input.primaryReason === "expired") {
    return {
      headline: "PSD2 consent expired (~90 days)",
      steps: [
        "Ask the tenant to open Accounts → the bank → Zugang erneuern.",
        "They approve again on the bank site. Westara never sees the password.",
        "File import stays available until they renew.",
      ],
      selfHealingLikely: false,
    };
  }
  if (input.primaryReason === "add_scope_miss") {
    return {
      headline: "An extra bank type could not use this Giro login",
      steps: [
        "Cause: Extra type needs another form (card, depot, loan, …). Giro on this tenant stays linked.",
        "Ask the tenant to tap that leftover type on Accounts or Integrations. Westara opens a new bank form — not the Giro login.",
        "If the bank still cannot serve it, file import (CSV/CAMT). Never request bank passwords.",
      ],
      selfHealingLikely: false,
    };
  }
  if (input.primaryReason === "consent_incomplete") {
    return {
      headline: "A bank Web Form never finished — no live login was created",
      steps: [
        linked > 0
          ? `${linked} login${linked === 1 ? " is" : "s are"} already linked. This leftover form is not a broken bank.`
          : "No live login exists yet. The tenant closed or failed the bank website.",
        linked > 0
          ? "No Ops action unless the tenant still wants an extra product at that bank."
          : "Ask them to Connect again on Accounts. Do not resume the dead form.",
        "Never request bank passwords.",
      ],
      selfHealingLikely: linked > 0,
    };
  }
  if (input.primaryReason === "reauth_soon") {
    return {
      headline: "Consent expires within 14 days",
      steps: [
        "Ask the tenant to renew in Accounts before the bank blocks refresh.",
        "Not an outage yet — Holen still works until expiry.",
      ],
      selfHealingLikely: false,
    };
  }
  if (
    input.primaryReason === "stale_bookings" ||
    (input.staleBookingCount ?? 0) > 0
  ) {
    return {
      headline: "Holen stamped success but booked days look old",
      steps: [
        "Ask the tenant to Holen again. A gap longer than a weekend is worth a retry.",
        "If the bank wants SCA, they renew on Accounts. File import stays available.",
      ],
      selfHealingLikely: true,
    };
  }
  return null;
}

export function buildOpsOpenBankingAttentionRows(
  connections: readonly OpsOpenBankingAttentionConnection[],
  households: readonly OpsOpenBankingAttentionHousehold[],
  now: Date = new Date(),
  limit = OPS_OPEN_BANKING_ATTENTION_LIMIT,
  linkedCountByUser: ReadonlyMap<string, number> = new Map(),
  staleCountByUser: ReadonlyMap<string, number> = new Map(),
  staleLastSyncedByUser: ReadonlyMap<string, string> = new Map(),
): { rows: OpsOpenBankingAttentionRow[]; truncated: boolean } {
  const householdByOwner = new Map<string, OpsOpenBankingAttentionHousehold>();
  for (const household of households) {
    if (!householdByOwner.has(household.ownerUserId)) {
      householdByOwner.set(household.ownerUserId, household);
    }
  }

  const linkedByUser = new Map(linkedCountByUser);
  if (linkedByUser.size === 0) {
    for (const connection of connections) {
      if (connection.status !== "linked") continue;
      linkedByUser.set(
        connection.userId,
        (linkedByUser.get(connection.userId) ?? 0) + 1,
      );
    }
  }

  const byUser = new Map<
    string,
    {
      errorCount: number;
      expiredCount: number;
      incompleteCount: number;
      addScopeMissCount: number;
      reauthSoonCount: number;
      staleBookingCount: number;
      lastSyncedAt: string | null;
      errorBucket: OpsOpenBankingErrorBucket | null;
    }
  >();

  for (const connection of connections) {
    const reason = classifyOpsOpenBankingAttention(connection, now);
    if (!reason) continue;
    const current = byUser.get(connection.userId) ?? {
      errorCount: 0,
      expiredCount: 0,
      incompleteCount: 0,
      addScopeMissCount: 0,
      reauthSoonCount: 0,
      staleBookingCount: 0,
      lastSyncedAt: null,
      errorBucket: null,
    };
    if (reason === "error") {
      current.errorCount += 1;
      if (!current.errorBucket) {
        current.errorBucket = bucketOpsOpenBankingLastError(
          connection.lastError,
        );
      }
    } else if (reason === "expired") current.expiredCount += 1;
    else if (reason === "consent_incomplete") {
      current.incompleteCount += 1;
      if (!current.errorBucket) current.errorBucket = "consent_incomplete";
    } else if (reason === "add_scope_miss") {
      current.addScopeMissCount += 1;
      if (!current.errorBucket) current.errorBucket = "add_scope";
    } else current.reauthSoonCount += 1;
    if (
      connection.lastSyncedAt &&
      (!current.lastSyncedAt || connection.lastSyncedAt > current.lastSyncedAt)
    ) {
      current.lastSyncedAt = connection.lastSyncedAt;
    }
    byUser.set(connection.userId, current);
  }

  for (const [userId, stale] of staleCountByUser) {
    if (stale <= 0) continue;
    const current = byUser.get(userId) ?? {
      errorCount: 0,
      expiredCount: 0,
      incompleteCount: 0,
      addScopeMissCount: 0,
      reauthSoonCount: 0,
      staleBookingCount: 0,
      lastSyncedAt: null,
      errorBucket: null,
    };
    current.staleBookingCount = stale;
    const staleSynced = staleLastSyncedByUser.get(userId);
    if (
      staleSynced &&
      (!current.lastSyncedAt || staleSynced > current.lastSyncedAt)
    ) {
      current.lastSyncedAt = staleSynced;
    }
    byUser.set(userId, current);
  }

  const ranked: OpsOpenBankingAttentionRow[] = [];
  for (const [userId, counts] of byUser) {
    const household = householdByOwner.get(userId);
    const primaryReason = pickOpsOpenBankingAttentionReason(counts);
    if (!household || !primaryReason) continue;
    const linkedCount = linkedByUser.get(userId) ?? 0;
    const playbook = buildOpsOpenBankingCaptainPlaybook({
      primaryReason,
      errorCount: counts.errorCount,
      expiredCount: counts.expiredCount,
      incompleteCount: counts.incompleteCount,
      reauthSoonCount: counts.reauthSoonCount,
      staleBookingCount: counts.staleBookingCount,
      addScopeMissCount: counts.addScopeMissCount,
      linkedCount,
      errorBucket: counts.errorBucket,
    });
    ranked.push({
      householdId: household.householdId,
      householdName: household.householdName,
      ownerEmail: household.ownerEmail,
      errorCount: counts.errorCount,
      expiredCount: counts.expiredCount,
      reauthSoonCount: counts.reauthSoonCount,
      incompleteCount: counts.incompleteCount,
      addScopeMissCount: counts.addScopeMissCount,
      staleBookingCount: counts.staleBookingCount,
      linkedCount,
      lastSyncedAt: counts.lastSyncedAt,
      primaryReason,
      errorBucket: counts.errorBucket,
      playbook: playbook ?? {
        headline: "Needs a tenant",
        steps: [
          "They act on Accounts. Ops cannot sign in for them. Never request bank passwords.",
        ],
        selfHealingLikely: false,
      },
    });
  }

  ranked.sort((a, b) => {
    const reasonDelta =
      opsOpenBankingAttentionReasonRank(a.primaryReason) -
      opsOpenBankingAttentionReasonRank(b.primaryReason);
    if (reasonDelta !== 0) return reasonDelta;
    if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
    if (b.expiredCount !== a.expiredCount) {
      return b.expiredCount - a.expiredCount;
    }
    if (a.lastSyncedAt && b.lastSyncedAt) {
      return b.lastSyncedAt.localeCompare(a.lastSyncedAt);
    }
    if (a.lastSyncedAt) return -1;
    if (b.lastSyncedAt) return 1;
    return a.ownerEmail.localeCompare(b.ownerEmail);
  });

  return {
    rows: ranked.slice(0, limit),
    truncated: ranked.length > limit,
  };
}

export function labelOpsOpenBankingAttentionReason(
  reason: OpsOpenBankingAttentionReason,
): string {
  if (reason === "error") return "Error";
  if (reason === "expired") return "Expired";
  if (reason === "consent_incomplete") return "Incomplete form";
  if (reason === "add_scope_miss") return "Extra type form";
  if (reason === "stale_bookings") return "Stale bookings";
  return "Reauth soon";
}

export type OpsOpenBankingCountNote = {
  id: string;
  text: string;
};

/**
 * One meaning line per non-zero radar count. No household names.
 * Counts stay on the chips above these lines.
 */
export function buildOpsOpenBankingCountNotes(summary: {
  expiredCount: number;
  reauthSoonCount: number;
  pendingCount: number;
  addScopeMissCount?: number;
  staleBookingCount: number;
  staleBookingScanTruncated?: boolean;
  errorCount: number;
  topErrorBuckets?: readonly { label: string; count: number }[];
}): OpsOpenBankingCountNote[] {
  const notes: OpsOpenBankingCountNote[] = [];
  if (summary.expiredCount > 0) {
    notes.push({
      id: "expired",
      text: "Expired consent: only the captain can approve the bank again. A small share of linked logins is normal.",
    });
  }
  if (summary.reauthSoonCount > 0) {
    notes.push({
      id: "reauth",
      text: "Reauth soon: Holen still works. They renew on Accounts before the bank blocks it.",
    });
  }
  if (summary.pendingCount > 0) {
    notes.push({
      id: "pending",
      text: "Pending: they closed the bank form. They connect again. Ops cannot resume it.",
    });
  }
  if ((summary.addScopeMissCount ?? 0) > 0) {
    notes.push({
      id: "extra-type",
      text: "Extra type: Giro stays linked. They start a new form for the missing type.",
    });
  }
  if (summary.staleBookingCount > 0) {
    notes.push({
      id: "stale",
      text: `Stale bookings: last Holen succeeded. Booked days are still older than ${AIS_BOOKING_STALE_AFTER_DAYS} days. No ops action.`,
    });
  } else if (summary.staleBookingScanTruncated) {
    notes.push({
      id: "stale-cap",
      text: "Stale scan hit its cap, so a zero here can be low.",
    });
  }
  if (summary.errorCount > 0) {
    const vendorCount =
      summary.topErrorBuckets?.find(
        (bucket) =>
          bucket.label === OPS_OPEN_BANKING_ERROR_BUCKET_LABELS.vendor,
      )?.count ?? 0;
    const text =
      vendorCount > 1
        ? "Fetch refused: several logins were refused. Check the AIS cron. Ops cannot sign in."
        : vendorCount === 1 && summary.errorCount === 1
          ? "Fetch refused: the bank refused one fetch. They can Holen again. Ops cannot sign in."
          : "Live errors: they Holen again on Accounts, or renew if the bank asks. Ops cannot sign in.";
    notes.push({ id: "error", text });
  }
  return notes;
}

/** Household line on /ops/banking — the group already names the issue. */
export function formatOpsOpenBankingAttentionMeta(
  row: Pick<OpsOpenBankingAttentionRow, "householdName" | "linkedCount">,
): string {
  const name = row.householdName.trim() || "Household";
  if (row.linkedCount > 0) return `${name} · ${row.linkedCount} linked`;
  return name;
}

/** Overview compact list: diagnosis plus the captain action, not filler. */
export function compactOpsOpenBankingPlaybookSteps(
  steps: readonly string[],
): string[] {
  if (steps.length <= 2) return [...steps];
  const action = steps.find(
    (step, index) =>
      index > 0 &&
      /Holen|Zugang|renew|Connect again|No Ops action|Ask the tenant|leftover type/i.test(
        step,
      ),
  );
  if (action && action !== steps[0]) return [steps[0], action];
  return [steps[0], steps[1]];
}
