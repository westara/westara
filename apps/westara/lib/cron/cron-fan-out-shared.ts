/**
 * Stateless cron fan-out (roadmap Phase 4.2).
 *
 * Hash-shard by tenant id so parallel Vercel crons do not overlap, then
 * optionally rotate + time-budget so a slow tick cannot starve the tail.
 */

export const CRON_FAN_OUT_MAX_SHARDS = 32;
export const CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS = 180_000;
/** Price refresh runs as one cron since #336 (`?shard=0&shards=1`). */
export const PRICE_REFRESH_CRON_SHARDS = 1;
export const PRICE_REFRESH_ROTATION_INTERVAL_MS = 15 * 60 * 1000;
export const PRICE_REFRESH_ROTATION_STRIDE = 80;
export const BANK_AIS_CRON_ROTATION_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BANK_AIS_CRON_BATCH = 40;
/** One AIS sync must not hold the cron until maxDuration. */
export const BANK_AIS_PER_SYNC_TIMEOUT_MS = 45_000;
export const BANK_AIS_SYNC_TIMEOUT_CODE = "SYNC_TIMEOUT";

export type CronFanOutRequest = {
  shard: number;
  shards: number;
  cursor: string | null;
  limit: number | null;
  refreshCache: boolean;
  applyBudgetMs: number;
};

export type CronFanOutSummary = {
  shard: number;
  shards: number;
  usersTotal: number;
  usersInShard: number;
  usersProcessed: number;
  incomplete: boolean;
  nextCursor: string | null;
  cacheRefreshed: boolean;
};

export function parsePositiveInt(raw: string | null, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return n;
}

/**
 * FNV-1a 32-bit — stable across Node versions, no crypto dependency.
 */
export function shardIndexForId(id: string, shards: number): number {
  if (shards <= 1) return 0;
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shards;
}

export function parseCronFanOutSearchParams(
  searchParams: URLSearchParams,
  defaults?: { shards?: number; applyBudgetMs?: number },
): CronFanOutRequest {
  const shardsRaw = parsePositiveInt(
    searchParams.get("shards"),
    defaults?.shards ?? 1,
  );
  const shards = Math.min(CRON_FAN_OUT_MAX_SHARDS, Math.max(1, shardsRaw));
  const shard = Math.max(0, parsePositiveInt(searchParams.get("shard"), 0));
  const limitRaw = parsePositiveInt(searchParams.get("limit"), 0);
  const limit = limitRaw > 0 ? limitRaw : null;
  const cursor = searchParams.get("cursor")?.trim() || null;
  const refreshParam = searchParams.get("refreshCache")?.trim().toLowerCase();
  const refreshCache =
    refreshParam === "1" ||
    refreshParam === "true" ||
    (refreshParam !== "0" && refreshParam !== "false" && shard === 0);

  return {
    shard,
    shards,
    cursor,
    limit,
    refreshCache,
    applyBudgetMs:
      defaults?.applyBudgetMs ?? CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS,
  };
}

export function selectIdsForShard(
  ids: string[],
  shard: number,
  shards: number,
): string[] {
  const sorted = [...ids].filter((id) => id.length > 0).sort();
  if (shards <= 1) return sorted;
  if (shard < 0 || shard >= shards) return [];
  return sorted.filter((id) => shardIndexForId(id, shards) === shard);
}

export function rotationStartIndex(
  length: number,
  nowMs: number,
  intervalMs: number,
  stride: number,
): number {
  if (length <= 0 || intervalMs <= 0 || stride <= 0) return 0;
  return (Math.floor(nowMs / intervalMs) * stride) % length;
}

export function rotateItems<T>(items: T[], startIndex: number): T[] {
  if (items.length === 0) return items;
  const start = ((startIndex % items.length) + items.length) % items.length;
  if (start === 0) return items;
  return [...items.slice(start), ...items.slice(0, start)];
}

export function applyCursorAndLimit(
  ids: string[],
  cursor: string | null,
  limit: number | null,
): string[] {
  let slice = ids;
  if (cursor) {
    const idx = slice.indexOf(cursor);
    if (idx >= 0) slice = slice.slice(idx);
  }
  if (limit != null && limit > 0) slice = slice.slice(0, limit);
  return slice;
}

export function selectIdsForFanOut(
  ids: string[],
  request: CronFanOutRequest,
  nowMs = Date.now(),
): string[] {
  const inShard = selectIdsForShard(ids, request.shard, request.shards);
  const rotated = rotateItems(
    inShard,
    rotationStartIndex(
      inShard.length,
      nowMs,
      PRICE_REFRESH_ROTATION_INTERVAL_MS,
      PRICE_REFRESH_ROTATION_STRIDE,
    ),
  );
  return applyCursorAndLimit(rotated, request.cursor, request.limit);
}

export function shouldStopForBudget(
  startedAtMs: number,
  budgetMs: number,
  nowMs: number,
): boolean {
  if (budgetMs <= 0) return false;
  return nowMs - startedAtMs >= budgetMs;
}

/**
 * Reject when `work` is still pending after `timeoutMs`.
 * The underlying promise is not cancelled; the caller can move on.
 */
export function withDeadline<T>(
  work: Promise<T>,
  timeoutMs: number,
  code: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(code);
      (err as { code?: string }).code = code;
      reject(err);
    }, timeoutMs);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Vercel `maxDuration` of the broker connect sync crons. */
export const CONNECT_SYNC_CRON_MAX_DURATION_MS = 300_000;
/** Left for post-sync persist, holdings rebuild, and the cron audit row. */
export const CONNECT_SYNC_CRON_RESERVE_MS = 45_000;
/** Below this a started sync cannot do useful work. */
export const CONNECT_SYNC_CRON_MIN_SYNC_MS = 20_000;

/**
 * Per-sync budget for the next connect batch, or null when the cron must stop
 * starting connections. Pass `minSyncMs = perSyncBudgetMs` for syncs that
 * cannot be capped.
 */
export function connectSyncCronBatchBudgetMs(input: {
  startedAtMs: number;
  nowMs: number;
  perSyncBudgetMs: number;
  maxDurationMs?: number;
  reserveMs?: number;
  minSyncMs?: number;
}): number | null {
  const maxDuration = input.maxDurationMs ?? CONNECT_SYNC_CRON_MAX_DURATION_MS;
  const reserve = input.reserveMs ?? CONNECT_SYNC_CRON_RESERVE_MS;
  const minSync = input.minSyncMs ?? CONNECT_SYNC_CRON_MIN_SYNC_MS;
  const remaining = maxDuration - (input.nowMs - input.startedAtMs) - reserve;
  if (remaining < minSync) return null;
  return Math.min(input.perSyncBudgetMs, remaining);
}

export function emptyFanOutSummary(
  request: CronFanOutRequest,
  usersTotal: number,
  usersInShard: number,
): CronFanOutSummary {
  return {
    shard: request.shard,
    shards: request.shards,
    usersTotal,
    usersInShard,
    usersProcessed: 0,
    incomplete: false,
    nextCursor: null,
    cacheRefreshed: request.refreshCache,
  };
}

/**
 * Two-component projection: most of today’s p95 is global cache, not per-tenant
 * apply. Naive linear (p95 × target / N) overstates wall time at hundreds of fleets.
 */
export function recommendRefreshShards(input: {
  currentFleets: number;
  refreshP95Ms: number | null;
  redLineMs: number;
  targetFleets: number;
  cacheShare?: number;
  maxShards?: number;
}): number {
  if (input.refreshP95Ms == null || input.currentFleets <= 0) return 1;
  const cacheShare = input.cacheShare ?? 0.65;
  const fixedMs = input.refreshP95Ms * cacheShare;
  const variableMs = input.refreshP95Ms * (1 - cacheShare);
  const perFleetMs = variableMs / input.currentFleets;
  const applyBudget = Math.max(1, input.redLineMs - fixedMs);
  const needed = Math.ceil((perFleetMs * input.targetFleets) / applyBudget);
  const maxShards = input.maxShards ?? CRON_FAN_OUT_MAX_SHARDS;
  return Math.min(maxShards, Math.max(1, needed));
}

export function projectRefreshP95WithShards(input: {
  currentFleets: number;
  refreshP95Ms: number | null;
  targetFleets: number;
  shards: number;
  cacheShare?: number;
}): number | null {
  if (input.refreshP95Ms == null || input.currentFleets <= 0) return null;
  const shards = Math.max(1, input.shards);
  const cacheShare = input.cacheShare ?? 0.65;
  const fixedMs = input.refreshP95Ms * cacheShare;
  const variableMs = input.refreshP95Ms * (1 - cacheShare);
  const perFleetMs = variableMs / input.currentFleets;
  return Math.round(fixedMs + (perFleetMs * input.targetFleets) / shards);
}
