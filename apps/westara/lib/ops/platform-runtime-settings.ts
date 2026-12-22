import "server-only";

import { eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { parseBtcEsploraBaseUrl } from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";
import { probeEsploraTipHeight } from "@/lib/captain/btc-watch/esplora-probe-shared";
import { isLiveConnectProviderId } from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { type CaptainDb, withOwnerDb } from "@/lib/db";
import { platformRuntimeSettings } from "@/lib/db/platform-schema";
import { insertOperatorAudit } from "@/lib/ops/operator-audit";
import {
  emptyPlatformRuntimeSettings,
  mergePlatformRuntimeConnectorsPatch,
  normalizePlatformRuntimeBilling,
  normalizePlatformRuntimeBtcWatch,
  normalizePlatformRuntimeFlags,
  normalizePlatformRuntimeSettings,
  normalizePresentSectionKeys,
  PLATFORM_RUNTIME_SETTINGS_ID,
  type PlatformRuntimeBilling,
  type PlatformRuntimeBtcWatch,
  type PlatformRuntimeFlags,
  type PlatformRuntimeSettings,
  type PlatformRuntimeSettingsMeta,
  type PlatformRuntimeSettingsPatch,
} from "@/lib/ops/platform-runtime-settings-shared";

/**
 * In-process snapshot lifetime. Stripe mode reads also compare `updated_at`
 * inside this window so a flip on another instance is not served until it ends.
 */
export const PLATFORM_RUNTIME_SETTINGS_CACHE_TTL_MS = 3_000;

type CacheEntry = {
  meta: PlatformRuntimeSettingsMeta;
  expiresAt: number;
  loadedAt: number;
};

let cache: CacheEntry | null = null;

/** Cold DB read failed. Callers must not assume live Stripe mode. */
export class PlatformRuntimeSettingsReadError extends Error {
  readonly code = "PLATFORM_RUNTIME_SETTINGS_UNAVAILABLE" as const;

  constructor() {
    super("PLATFORM_RUNTIME_SETTINGS_UNAVAILABLE");
    this.name = "PlatformRuntimeSettingsReadError";
  }
}

export function invalidatePlatformRuntimeSettingsCache(): void {
  cache = null;
}

function snapshotIsCurrent(now: number, maxAgeMs?: number): boolean {
  if (!cache) return false;
  if (cache.expiresAt <= now) return false;
  if (maxAgeMs != null && now - cache.loadedAt > maxAgeMs) return false;
  return true;
}

function stampFromUpdatedAt(
  value: Date | string | null | undefined,
): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * One column. `undefined` means the read failed — callers keep the snapshot.
 * `null` means the row is missing or has no timestamp.
 */
async function readPlatformRuntimeSettingsUpdatedAt(): Promise<
  string | null | undefined
> {
  try {
    return await withOwnerDb(async (db) => {
      const [row] = await db
        .select({ updatedAt: platformRuntimeSettings.updatedAt })
        .from(platformRuntimeSettings)
        .where(eq(platformRuntimeSettings.id, PLATFORM_RUNTIME_SETTINGS_ID))
        .limit(1);
      if (!row) return null;
      return stampFromUpdatedAt(row.updatedAt);
    });
  } catch (error) {
    // Name only — driver messages can carry a connection target.
    console.error(
      "[platform-runtime-settings] stamp read failed",
      error instanceof Error ? error.name : "unknown",
    );
    return undefined;
  }
}

/**
 * Sync peek at last-good cache (null only when never loaded).
 * Serves stale-while-revalidate after TTL so mid-request policy getters
 * (pace, flags) do not silently fall back to env during long work.
 * Callers that need freshness should use ensurePlatformRuntimeSettingsLoaded.
 */
export function peekPlatformRuntimeSettings(): PlatformRuntimeSettings | null {
  if (!cache) return null;
  return cache.meta;
}

function defaultsMeta(): PlatformRuntimeSettingsMeta {
  return {
    ...emptyPlatformRuntimeSettings(),
    updatedAt: null,
    updatedBy: null,
    source: "defaults",
  };
}

export async function getPlatformRuntimeSettingsMeta(opts?: {
  /** Refetch when the in-memory entry is older than this (auth kill path). */
  maxAgeMs?: number;
  /**
   * Compare `updated_at` even inside the TTL. Stripe mode uses this so a
   * flip on another instance is not served for the whole window.
   */
  stripeFreshness?: boolean;
  /** Ignore the snapshot and read the row. */
  fresh?: boolean;
}): Promise<PlatformRuntimeSettingsMeta> {
  const now = Date.now();
  if (
    !opts?.fresh &&
    cache &&
    !opts?.stripeFreshness &&
    snapshotIsCurrent(now, opts?.maxAgeMs)
  ) {
    return cache.meta;
  }

  if (!opts?.fresh && cache) {
    const stamp = await readPlatformRuntimeSettingsUpdatedAt();
    if (stamp !== undefined && stamp === cache.meta.updatedAt) {
      cache = {
        meta: cache.meta,
        expiresAt: now + PLATFORM_RUNTIME_SETTINGS_CACHE_TTL_MS,
        loadedAt: cache.loadedAt,
      };
      // Unchanged row. A maxAgeMs caller (turnstile) still wants a full read.
      if (opts?.maxAgeMs == null || now - cache.loadedAt <= opts.maxAgeMs) {
        return cache.meta;
      }
    } else if (stamp === undefined && snapshotIsCurrent(now, opts?.maxAgeMs)) {
      return cache.meta;
    }
  }

  try {
    const meta = await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          flags: platformRuntimeSettings.flags,
          billing: platformRuntimeSettings.billing,
          btcWatch: platformRuntimeSettings.btcWatch,
          connectors: platformRuntimeSettings.connectors,
          updatedAt: platformRuntimeSettings.updatedAt,
          updatedBy: platformRuntimeSettings.updatedBy,
        })
        .from(platformRuntimeSettings)
        .where(eq(platformRuntimeSettings.id, PLATFORM_RUNTIME_SETTINGS_ID))
        .limit(1);

      if (!row) return defaultsMeta();

      const normalized = normalizePlatformRuntimeSettings({
        flags: row.flags as PlatformRuntimeSettings["flags"],
        billing: row.billing as PlatformRuntimeSettings["billing"],
        btcWatch: row.btcWatch as PlatformRuntimeSettings["btcWatch"],
        connectors: row.connectors as PlatformRuntimeSettings["connectors"],
      });

      return {
        ...normalized,
        updatedAt: row.updatedAt?.toISOString() ?? null,
        updatedBy: row.updatedBy ?? null,
        source: "db" as const,
      };
    });

    cache = {
      meta,
      expiresAt: now + PLATFORM_RUNTIME_SETTINGS_CACHE_TTL_MS,
      loadedAt: now,
    };
    return meta;
  } catch (error) {
    // Name only — driver messages can carry a connection target.
    console.error(
      "[platform-runtime-settings] read failed",
      error instanceof Error ? error.name : "unknown",
    );
    // Last successful snapshot only. A cold failure must not invent live mode.
    if (cache) {
      return cache.meta;
    }
    throw new PlatformRuntimeSettingsReadError();
  }
}

export async function getPlatformRuntimeSettings(): Promise<PlatformRuntimeSettings> {
  const meta = await getPlatformRuntimeSettingsMeta();
  return {
    flags: meta.flags,
    billing: meta.billing,
    btcWatch: meta.btcWatch,
    connectors: meta.connectors,
  };
}

/** Drop the snapshot and read the row. Webhook verify retries with this. */
export async function reloadPlatformRuntimeSettingsFromDatabase(): Promise<PlatformRuntimeSettingsMeta> {
  return getPlatformRuntimeSettingsMeta({ fresh: true });
}

/** Ensure cache is warm before sync policy getters that consult DB overrides. */
export async function ensurePlatformRuntimeSettingsLoaded(): Promise<PlatformRuntimeSettings> {
  return getPlatformRuntimeSettings();
}

/**
 * Warm platform policy cache, then run `fn`.
 * Prefer this on async request/cron paths that read policy* getters.
 */
export async function withPlatformPolicy<T>(
  fn: () => T | Promise<T>,
): Promise<T> {
  await ensurePlatformRuntimeSettingsLoaded();
  return fn();
}

export type PlatformEsploraAudit = {
  host: string | null;
  cleared: boolean;
  tipHeight?: number;
};

export type PlatformRuntimeSettingsWriteInput = {
  flags?: Record<string, unknown>;
  billing?: Record<string, unknown>;
  btcWatch?: Record<string, unknown>;
  connectors?: Record<string, unknown>;
};

/**
 * Normalize a PATCH body, probe Esplora when the platform URL changes, then persist.
 */
async function esploraUrlWrite(
  raw: unknown,
  currentUrl: string | null,
  field: string,
): Promise<{ url: string | null; audit: PlatformEsploraAudit | null }> {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    return {
      url: null,
      audit: currentUrl != null ? { host: null, cleared: true } : null,
    };
  }
  if (typeof raw !== "string") {
    throw new DomainError("INVALID_ESPLORA_URL", {
      message: `Invalid value for ${field}`,
      httpStatus: 400,
    });
  }
  const parsed = parseBtcEsploraBaseUrl(raw);
  if (!parsed.ok) {
    throw new DomainError("INVALID_ESPLORA_URL", {
      message: parsed.message,
      httpStatus: 400,
    });
  }
  if (currentUrl === parsed.baseUrl) {
    return { url: parsed.baseUrl, audit: null };
  }
  const probe = await probeEsploraTipHeight(parsed.baseUrl);
  if (!probe.ok) {
    throw new DomainError("ESPLORA_PROBE_FAILED", {
      message: `Esplora probe failed — not saved. ${probe.message}`,
      httpStatus: 400,
    });
  }
  return {
    url: parsed.baseUrl,
    audit: {
      host: parsed.displayHost,
      cleared: false,
      tipHeight: probe.tipHeight,
    },
  };
}

export async function applyPlatformRuntimeSettingsPatch(
  body: PlatformRuntimeSettingsWriteInput,
  actorUserId: string,
): Promise<{
  meta: PlatformRuntimeSettingsMeta;
  platformEsploraAudit: PlatformEsploraAudit | null;
  xbtPlatformEsploraAudit: PlatformEsploraAudit | null;
}> {
  const current = await getPlatformRuntimeSettings();
  const partial: PlatformRuntimeSettingsPatch = {};

  if (body.flags) {
    const flagsNorm = normalizePresentSectionKeys<PlatformRuntimeFlags>(
      body.flags,
      normalizePlatformRuntimeFlags,
    );
    if (!flagsNorm.ok) {
      throw new DomainError("INVALID_PLATFORM_FLAGS", {
        message: flagsNorm.message,
        httpStatus: 400,
      });
    }
    partial.flags = flagsNorm.value;
  }
  if (body.billing) {
    const billingNorm = normalizePresentSectionKeys<PlatformRuntimeBilling>(
      body.billing,
      normalizePlatformRuntimeBilling,
    );
    if (!billingNorm.ok) {
      throw new DomainError("INVALID_PLATFORM_BILLING", {
        message: billingNorm.message,
        httpStatus: 400,
      });
    }
    partial.billing = billingNorm.value;
  }

  let platformEsploraAudit: PlatformEsploraAudit | null = null;
  let xbtPlatformEsploraAudit: PlatformEsploraAudit | null = null;

  if (body.btcWatch) {
    const btcPresent = { ...body.btcWatch };

    if ("platformEsploraUrl" in body.btcWatch) {
      const wrote = await esploraUrlWrite(
        body.btcWatch.platformEsploraUrl,
        current.btcWatch.platformEsploraUrl,
        "platformEsploraUrl",
      );
      btcPresent.platformEsploraUrl = wrote.url;
      platformEsploraAudit = wrote.audit;
    }

    if ("xbtPlatformEsploraUrl" in body.btcWatch) {
      const wrote = await esploraUrlWrite(
        body.btcWatch.xbtPlatformEsploraUrl,
        current.btcWatch.xbtPlatformEsploraUrl,
        "xbtPlatformEsploraUrl",
      );
      btcPresent.xbtPlatformEsploraUrl = wrote.url;
      xbtPlatformEsploraAudit = wrote.audit;
    }

    const btcNorm = normalizePresentSectionKeys<PlatformRuntimeBtcWatch>(
      btcPresent,
      normalizePlatformRuntimeBtcWatch,
    );
    if (!btcNorm.ok) {
      throw new DomainError("INVALID_PLATFORM_BTC_WATCH", {
        message: btcNorm.message,
        httpStatus: 400,
      });
    }
    partial.btcWatch = btcNorm.value;
  }

  if (body.connectors) {
    const connectorsPartial: PlatformRuntimeSettingsPatch["connectors"] = {};
    for (const [key, value] of Object.entries(body.connectors)) {
      if (!isLiveConnectProviderId(key)) {
        throw new DomainError("INVALID_PLATFORM_CONNECTORS", {
          message: `Unknown live-connect provider: ${key}`,
          httpStatus: 400,
        });
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new DomainError("INVALID_PLATFORM_CONNECTORS", {
          message: `Invalid value for ${key}`,
          httpStatus: 400,
        });
      }
      const knobs = value as Record<string, unknown>;
      const next: { newConnects?: boolean | null; sync?: boolean | null } = {};
      if ("newConnects" in knobs) {
        if (
          knobs.newConnects !== null &&
          typeof knobs.newConnects !== "boolean"
        ) {
          throw new DomainError("INVALID_PLATFORM_CONNECTORS", {
            message: `Invalid value for ${key}.newConnects`,
            httpStatus: 400,
          });
        }
        next.newConnects = knobs.newConnects as boolean | null;
      }
      if ("sync" in knobs) {
        if (knobs.sync !== null && typeof knobs.sync !== "boolean") {
          throw new DomainError("INVALID_PLATFORM_CONNECTORS", {
            message: `Invalid value for ${key}.sync`,
            httpStatus: 400,
          });
        }
        next.sync = knobs.sync as boolean | null;
      }
      connectorsPartial[key] = next;
    }
    partial.connectors = connectorsPartial;
  }

  const meta = await setPlatformRuntimeSettings(partial, actorUserId);
  return { meta, platformEsploraAudit, xbtPlatformEsploraAudit };
}

export async function setStripeAccountMode(
  mode: "live" | "sandbox",
  actorUserId: string,
): Promise<{ from: "live" | "sandbox" | null; to: "live" | "sandbox" }> {
  const result = await withOwnerDb(async (db) =>
    writeStripeModeSwitch(db, { actorUserId, to: mode }),
  );
  invalidatePlatformRuntimeSettingsCache();
  return result;
}

/**
 * Lock the settings row and change `billing.stripeMode` only.
 * Flags, connectors, and the BTC watch stay as they are on the locked row.
 * The mode switch and its audit commit or roll back together.
 */
export async function writeStripeModeSwitch(
  db: CaptainDb,
  input: {
    actorUserId: string;
    to: "live" | "sandbox";
  },
): Promise<{ from: "live" | "sandbox" | null; to: "live" | "sandbox" }> {
  let from: "live" | "sandbox" | null = null;
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ billing: platformRuntimeSettings.billing })
      .from(platformRuntimeSettings)
      .where(eq(platformRuntimeSettings.id, PLATFORM_RUNTIME_SETTINGS_ID))
      .for("update");

    if (!locked) {
      const empty = emptyPlatformRuntimeSettings();
      const next = normalizePlatformRuntimeSettings({
        flags: empty.flags,
        billing: { ...empty.billing, stripeMode: input.to },
        btcWatch: empty.btcWatch,
        connectors: empty.connectors,
      });
      await tx.insert(platformRuntimeSettings).values({
        id: PLATFORM_RUNTIME_SETTINGS_ID,
        flags: next.flags,
        billing: next.billing,
        btcWatch: next.btcWatch,
        connectors: next.connectors,
        updatedAt: new Date(),
        updatedBy: input.actorUserId,
      });
      await insertOperatorAudit(tx, {
        actorUserId: input.actorUserId,
        action: "ops.stripe_mode_switch",
        entityType: "platform",
        metadata: { from: null, to: input.to },
      });
      return;
    }

    const billing = normalizePlatformRuntimeBilling(locked.billing);
    from = billing.stripeMode;
    if (from === input.to) return;

    await tx
      .update(platformRuntimeSettings)
      .set({
        billing: { ...billing, stripeMode: input.to },
        updatedAt: new Date(),
        updatedBy: input.actorUserId,
      })
      .where(eq(platformRuntimeSettings.id, PLATFORM_RUNTIME_SETTINGS_ID));
    await insertOperatorAudit(tx, {
      actorUserId: input.actorUserId,
      action: "ops.stripe_mode_switch",
      entityType: "platform",
      metadata: { from, to: input.to },
    });
  });
  return { from, to: input.to };
}

export async function setPlatformRuntimeSettings(
  partial: PlatformRuntimeSettingsPatch,
  actorUserId: string,
): Promise<PlatformRuntimeSettingsMeta> {
  const current = await getPlatformRuntimeSettings();
  // Partial section keys only — omitted keys keep current values.
  const next = normalizePlatformRuntimeSettings({
    flags: { ...current.flags, ...(partial.flags ?? {}) },
    billing: { ...current.billing, ...(partial.billing ?? {}) },
    btcWatch: { ...current.btcWatch, ...(partial.btcWatch ?? {}) },
    connectors: mergePlatformRuntimeConnectorsPatch(
      current.connectors,
      partial.connectors,
    ),
  });

  await withOwnerDb(async (db) => {
    await db
      .insert(platformRuntimeSettings)
      .values({
        id: PLATFORM_RUNTIME_SETTINGS_ID,
        flags: next.flags,
        billing: next.billing,
        btcWatch: next.btcWatch,
        connectors: next.connectors,
        updatedAt: new Date(),
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformRuntimeSettings.id,
        set: {
          flags: next.flags,
          billing: next.billing,
          btcWatch: next.btcWatch,
          connectors: next.connectors,
          updatedAt: new Date(),
          updatedBy: actorUserId,
        },
      });
  });

  invalidatePlatformRuntimeSettingsCache();
  if (partial.btcWatch) {
    const { clearOpsBtcWatchCache } = await import("@/lib/ops/platform-health");
    clearOpsBtcWatchCache();
  }
  if (partial.connectors) {
    const { clearOpsOpenBankingCache } = await import(
      "@/lib/ops/platform-health"
    );
    clearOpsOpenBankingCache();
    const { clearOpsEtoroConnectCache } = await import(
      "@/lib/ops/etoro-connect-ops"
    );
    clearOpsEtoroConnectCache();
  }
  return getPlatformRuntimeSettingsMeta();
}

/** Test helper — clear cache between unit tests. */
export function clearPlatformRuntimeSettingsCacheForTests(): void {
  cache = null;
}

/**
 * Inject settings into cache (tests). Production code should only use DB load.
 */
export function seedPlatformRuntimeSettingsCacheForTests(
  settings: PlatformRuntimeSettings,
  ttlMs = 60_000,
  updatedAt?: string | null,
): void {
  cache = {
    meta: {
      ...normalizePlatformRuntimeSettings(settings),
      updatedAt:
        updatedAt === undefined
          ? new Date().toISOString()
          : updatedAt === null
            ? null
            : new Date(updatedAt).toISOString(),
      updatedBy: null,
      source: "db",
    },
    expiresAt: Date.now() + ttlMs,
    loadedAt: Date.now(),
  };
}
