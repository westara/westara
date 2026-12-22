/**
 * Holen contract — vendor pull then cache read.
 * lastSyncedAt is not proof Istwerte is current.
 */

import type { AggregationRemoteRefresh } from "@/lib/captain/account-aggregation/account-aggregation-shared";

/**
 * Gap (Holen stamp minus newest AIS booking) that still looks like a
 * false-green Holen. 3 days covers Friday tape + Monday cron without
 * flooding Ops every weekend.
 */
export const AIS_BOOKING_STALE_AFTER_DAYS = 3;

/**
 * Earliest lastSyncedAt that can still look false-green vs `now`.
 * Matches `aisHolenLooksStale` (UTC calendar days, inclusive of the 3-day edge).
 */
export function aisHolenStaleEligibleSince(now: Date = new Date()): Date {
  const nowDay = now.toISOString().slice(0, 10);
  const nowMs = Date.parse(`${nowDay}T00:00:00.000Z`);
  return new Date(nowMs - AIS_BOOKING_STALE_AFTER_DAYS * 86_400_000);
}

export function isAggregationRemoteRefresh(
  value: unknown,
): value is AggregationRemoteRefresh {
  return value === "updated" || value === "sca" || value === "unchanged";
}

/** Stamp lastSyncedAt only after the vendor actually talked (or asked for SCA). */
export function aisHolenShouldStampLastSyncedAt(
  vendorRefresh: AggregationRemoteRefresh | null | undefined,
): boolean {
  return vendorRefresh === "updated" || vendorRefresh === "sca";
}

/** Remotes Holen in one isolate so the silent-refresh gate can share a pull. */
export const AIS_HOLEN_REMOTE_CONCURRENCY = 3;

/** Every Holen, including the first, asks for this many calendar days. */
export const AIS_HOLEN_REPEAT_DAYS = 90;

/**
 * First Holen uses the same window as a repeat. A longer window is the
 * explicit earlier-bookings action, not this Holen.
 */
export const AIS_HOLEN_FIRST_DAYS = AIS_HOLEN_REPEAT_DAYS;

/** Card issuers often keep about three years. Not the automatic Holen. */
export const AIS_CASH_EARLIER_CARD_DAYS = 1095;

export function aisHolenLookbackDays(hasPriorAisBookings: boolean): number {
  return hasPriorAisBookings ? AIS_HOLEN_REPEAT_DAYS : AIS_HOLEN_FIRST_DAYS;
}

/**
 * Explicit captain action on one linked cash account.
 * A card asks for about three years. Giro and savings ask for this year,
 * and only when that is longer than the automatic 90 days.
 */
export function aisCashEarlierLookbackDays(
  remoteKind: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (remoteKind === "card") return AIS_CASH_EARLIER_CARD_DAYS;
  if (remoteKind !== "cash" && remoteKind !== "bausparen") return null;
  const start = Date.UTC(now.getUTCFullYear(), 0, 1);
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const days = Math.round((today - start) / 86_400_000) + 1;
  return days > AIS_HOLEN_REPEAT_DAYS ? days : null;
}

export function aisHolenCashFetchPlan(input: {
  earlierBookings?: boolean;
  remoteKind?: string | null;
  hasPriorAisBookings: boolean;
  skipSilentRefresh?: boolean;
  freshEnoughToSkip: boolean;
  now?: Date;
}): { days: number; skipRefresh: boolean; earlier: boolean } {
  if (input.earlierBookings) {
    const days = aisCashEarlierLookbackDays(input.remoteKind, input.now);
    if (days == null) throw new Error("BANK_AIS_EARLIER_UNSUPPORTED");
    return { days, skipRefresh: false, earlier: true };
  }
  return {
    days: aisHolenLookbackDays(input.hasPriorAisBookings),
    skipRefresh: input.skipSilentRefresh ?? input.freshEnoughToSkip,
    earlier: false,
  };
}

/** True when the bank sent at least one booking older than the automatic window. */
export function aisEarlierBookingsFound(
  bookedOn: readonly string[],
  now: Date = new Date(),
): boolean {
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - AIS_HOLEN_REPEAT_DAYS);
  const cutoffDay = cutoff.toISOString().slice(0, 10);
  return bookedOn.some((day) => day.slice(0, 10) < cutoffDay);
}

/** Cap for one captain Holen POST. Client chunks above this. */
export const AIS_HOLEN_SYNC_BATCH_MAX = 20;

/**
 * Web Form just filled the vendor cache — first Holen can skip
 * backgroundUpdate. After this window, pull again.
 */
export const AIS_HOLEN_FRESH_WEBFORM_MS = 15 * 60_000;

/**
 * Leave headroom under the 120s sync isolate so a second remote wave
 * can still persist with local+rules if Grok will not fit.
 */
export const AIS_HOLEN_GROK_BUDGET_MS = 85_000;

/** Complete already waited. Linked remotes must not poll getStatus again. */
export function aisHolenShouldSkipVendorReadyWait(input: {
  status?: string | null;
  providerAccountId?: string | null;
}): boolean {
  return input.status === "linked" && Boolean(input.providerAccountId?.trim());
}

function aisHolenStampAgeMs(
  stamp: string | Date | null | undefined,
  now: Date,
): number | null {
  const iso = isoStamp(stamp);
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return now.getTime() - at;
}

function aisHolenStampIsFresh(
  stamp: string | Date | null | undefined,
  now: Date,
): boolean {
  const age = aisHolenStampAgeMs(stamp, now);
  return age != null && age >= 0 && age <= AIS_HOLEN_FRESH_WEBFORM_MS;
}

/**
 * First Holen after a just-finished Web Form. GET still reads the cache;
 * skip the silent pull so five remotes do not each wait on backgroundUpdate.
 * A fresh `vendorCacheReadyAt` skips even when this row already has `lastSyncedAt`
 * (an add onto an existing Giro). Otherwise keys off `createdAt`, not `updatedAt` —
 * Zuweisen and heal bump `updatedAt` hours later and must not reopen skip.
 */
export function aisHolenShouldSkipSilentRefresh(input: {
  lastSyncedAt?: string | Date | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
  /** Set when a Web Form just left this login's vendor cache ready. */
  vendorCacheReadyAt?: string | Date | null;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  if (aisHolenStampIsFresh(input.vendorCacheReadyAt, now)) return true;
  if (isoStamp(input.lastSyncedAt)) return false;
  if (!aisHolenStampIsFresh(input.createdAt, now)) return false;
  if (input.updatedAt != null && !aisHolenStampIsFresh(input.updatedAt, now)) {
    return false;
  }
  return true;
}

/** Empty skip-refresh cache — vendor may still be importing. One real pull. */
export function aisHolenShouldRetrySilentRefresh(input: {
  skippedSilentRefresh: boolean;
  fetchedRowCount: number;
}): boolean {
  return input.skippedSilentRefresh && input.fetchedRowCount <= 0;
}

/**
 * Skipped pull still read a fresh Web Form snapshot — stamp Holen success
 * so the next Holen is a real silent refresh, not another skip.
 * Do not forge a stamp when the skipped GET was empty.
 */
export function aisHolenVendorRefreshForStamp(input: {
  skippedSilentRefresh: boolean;
  vendorRefresh: AggregationRemoteRefresh | null;
  fetchedRowCount?: number;
}): AggregationRemoteRefresh | null {
  if (input.skippedSilentRefresh) {
    if ((input.fetchedRowCount ?? 0) <= 0) return null;
    return "updated";
  }
  return input.vendorRefresh;
}

export function aisHolenGrokDeadlineAt(nowMs: number = Date.now()): number {
  return nowMs + AIS_HOLEN_GROK_BUDGET_MS;
}

export function aisHolenShouldSkipGrok(
  deadlineAt?: number | null,
  nowMs: number = Date.now(),
): boolean {
  return deadlineAt != null && nowMs >= deadlineAt;
}

export function resolveBankAisSyncConnectionIds(input: {
  connectionId?: string | null;
  connectionIds?: readonly string[] | null;
}): string[] {
  const many = (input.connectionIds ?? [])
    .map((id) => id.trim())
    .filter(Boolean);
  if (many.length > 0) return [...new Set(many)];
  const one = input.connectionId?.trim();
  return one ? [one] : [];
}

export function chunkBankAisHolenSyncIds(
  ids: readonly string[],
  size: number = AIS_HOLEN_SYNC_BATCH_MAX,
): string[][] {
  const unique = resolveBankAisSyncConnectionIds({ connectionIds: ids });
  if (unique.length === 0) return [];
  const cap = Math.max(1, size);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += cap) {
    chunks.push(unique.slice(i, i + cap));
  }
  return chunks;
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item === undefined) continue;
      results[index] = await mapper(item, index);
    }
  }
  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}

/**
 * Ops stale-booking count: hosted remotes that feed booked Actuals.
 * Unassigned, depot, loan, and membership do not count.
 */
export function aisHolenRemoteCountsTowardStaleBookings(input: {
  accountId?: string | null;
  remoteKind?: string | null;
}): boolean {
  if (!input.accountId?.trim()) return false;
  const kind = input.remoteKind?.trim().toLowerCase() ?? "";
  return kind !== "depot" && kind !== "loan" && kind !== "membership";
}

export async function aisHolenPullVendorData<T>(input: {
  vendorRef?: string | null;
  refresh?: (
    vendorRef: string,
  ) => Promise<AggregationRemoteRefresh | undefined>;
  fetch: () => Promise<T>;
}): Promise<{
  data: T;
  refreshed: boolean;
  vendorRefresh: AggregationRemoteRefresh | null;
}> {
  const ref = input.vendorRef?.trim() ?? "";
  let vendorRefresh: AggregationRemoteRefresh | null = null;
  if (ref && input.refresh) {
    const result = await input.refresh(ref);
    vendorRefresh = isAggregationRemoteRefresh(result) ? result : null;
  }
  const data = await input.fetch();
  return { data, refreshed: Boolean(ref && input.refresh), vendorRefresh };
}

function dayStamp(raw: string | Date | null | undefined): string | null {
  if (raw == null) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return raw.toISOString().slice(0, 10);
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match?.[1] ?? null;
}

/** Calendar days lastSyncedAt is ahead of the newest AIS booking. */
export function aisHolenBookingGapDays(input: {
  lastSyncedAt: string | Date | null | undefined;
  latestBookingDate: string | Date | null | undefined;
}): number | null {
  const synced = dayStamp(input.lastSyncedAt);
  const booked = dayStamp(input.latestBookingDate);
  if (!synced || !booked) return null;
  const syncedMs = Date.parse(`${synced}T00:00:00.000Z`);
  const bookedMs = Date.parse(`${booked}T00:00:00.000Z`);
  if (!Number.isFinite(syncedMs) || !Number.isFinite(bookedMs)) return null;
  return Math.round((syncedMs - bookedMs) / 86_400_000);
}

/** False-green Holen: we stamped lastSyncedAt but bookings are stale. */
export function aisHolenLooksStale(input: {
  lastSyncedAt: string | Date | null | undefined;
  latestBookingDate: string | Date | null | undefined;
  now?: Date;
}): boolean {
  const synced = dayStamp(input.lastSyncedAt);
  if (!synced) return false;
  const nowDay = (input.now ?? new Date()).toISOString().slice(0, 10);
  const syncedMs = Date.parse(`${synced}T00:00:00.000Z`);
  const nowMs = Date.parse(`${nowDay}T00:00:00.000Z`);
  if (!Number.isFinite(syncedMs) || !Number.isFinite(nowMs)) return false;
  if (nowMs - syncedMs > AIS_BOOKING_STALE_AFTER_DAYS * 86_400_000) {
    return false;
  }
  const booked = dayStamp(input.latestBookingDate);
  if (!booked) return true;
  const gap = aisHolenBookingGapDays(input);
  return gap != null && gap > AIS_BOOKING_STALE_AFTER_DAYS;
}

function isoStamp(raw: string | Date | null | undefined): string | null {
  if (raw == null) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return raw.toISOString();
  }
  const trimmed = raw.trim();
  return trimmed || null;
}

/** Count hosted remotes whose Holen stamp is ahead of booked AIS days. */
export function tallyStaleAisHolenRemotes(
  remotes: readonly {
    userId: string;
    accountId?: string | null;
    remoteKind?: string | null;
    lastSyncedAt?: string | Date | null;
  }[],
  latestBookingByAccount: ReadonlyMap<string, string>,
  now: Date = new Date(),
): {
  total: number;
  byUserId: Map<string, number>;
  lastSyncedAtByUserId: Map<string, string>;
} {
  const byUserId = new Map<string, number>();
  const lastSyncedAtByUserId = new Map<string, string>();
  let total = 0;
  for (const remote of remotes) {
    if (!aisHolenRemoteCountsTowardStaleBookings(remote)) continue;
    const accountId = remote.accountId?.trim() ?? "";
    if (
      !aisHolenLooksStale({
        lastSyncedAt: remote.lastSyncedAt,
        latestBookingDate: accountId
          ? (latestBookingByAccount.get(accountId) ?? null)
          : null,
        now,
      })
    ) {
      continue;
    }
    total += 1;
    byUserId.set(remote.userId, (byUserId.get(remote.userId) ?? 0) + 1);
    const synced = isoStamp(remote.lastSyncedAt);
    if (synced) {
      const current = lastSyncedAtByUserId.get(remote.userId);
      if (!current || synced > current) {
        lastSyncedAtByUserId.set(remote.userId, synced);
      }
    }
  }
  return { total, byUserId, lastSyncedAtByUserId };
}
