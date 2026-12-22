import "server-only";

import { eq } from "drizzle-orm";
import {
  HOLDING_LOGO_DEV_SIZE,
  type HoldingLogoLoad,
  type HoldingLogoQuery,
  holdingLogoCacheFresh,
  holdingLogoCacheKey,
  normalizeHoldingLogoQuery,
} from "@/lib/captain/holdings/holding-logo-shared";
import { fetchLogoDevBrandImage } from "@/lib/captain/merchants/logo-dev-client";
import { withOwnerDb } from "@/lib/db";
import { holdingLogoCache } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

type CacheRow = typeof holdingLogoCache.$inferSelect;

const inflight = new Map<string, Promise<HoldingLogoLoad>>();

function decodeLogo(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64"));
}

function encodeLogo(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "failed";
}

async function readCache(key: string): Promise<CacheRow | null> {
  try {
    return await withOwnerDb(async (db) => {
      const rows = await db
        .select()
        .from(holdingLogoCache)
        .where(eq(holdingLogoCache.lookupKey, key))
        .limit(1);
      return rows[0] ?? null;
    });
  } catch (error) {
    logger.warn("holding_logo.cache_read_failed", {
      key,
      error: errorMessage(error),
    });
    return null;
  }
}

async function writeCache(
  key: string,
  stored: {
    status: "ready" | "missing";
    contentType: string | null;
    bodyBase64: string | null;
    etag: string | null;
  },
  now: number,
): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db
        .insert(holdingLogoCache)
        .values({
          lookupKey: key,
          ...stored,
          fetchedAt: new Date(now),
        })
        .onConflictDoUpdate({
          target: holdingLogoCache.lookupKey,
          set: {
            ...stored,
            fetchedAt: new Date(now),
          },
        });
    });
  } catch (error) {
    logger.warn("holding_logo.cache_write_failed", {
      key,
      error: errorMessage(error),
    });
  }
}

function fileFrom(row: CacheRow): HoldingLogoLoad | null {
  if (row.status !== "ready" || !row.bodyBase64 || !row.contentType) {
    return null;
  }
  return {
    status: "file",
    bytes: decodeLogo(row.bodyBase64),
    contentType: row.contentType,
    etag: row.etag ?? "",
  };
}

async function loadHoldingLogoOnce(
  query: HoldingLogoQuery,
  key: string,
): Promise<HoldingLogoLoad> {
  const now = Date.now();
  const row = await readCache(key);
  if (row) {
    const status = row.status === "ready" ? "ready" : "missing";
    const fresh = holdingLogoCacheFresh(
      status,
      new Date(row.fetchedAt).getTime(),
      now,
    );
    if (fresh && status === "missing") return { status: "miss" };
    if (fresh) {
      const file = fileFrom(row);
      if (file) return file;
    }
  }

  const image = await fetchLogoDevBrandImage(
    { lookup: query.kind, key: query.value },
    { size: HOLDING_LOGO_DEV_SIZE },
  );
  if (image === "skip") return { status: "skip" };
  if (image === "missing") {
    // A coin miss is not stored. The old brands/logo path 404'd every symbol
    // and a stored miss would keep the tile blank after the CDN fix.
    if (query.kind !== "crypto") {
      await writeCache(
        key,
        {
          status: "missing",
          contentType: null,
          bodyBase64: null,
          etag: null,
        },
        now,
      );
    }
    return { status: "miss" };
  }

  await writeCache(
    key,
    {
      status: "ready",
      contentType: image.contentType,
      bodyBase64: encodeLogo(image.bytes),
      etag: image.etag || null,
    },
    now,
  );
  return {
    status: "file",
    bytes: image.bytes,
    contentType: image.contentType,
    etag: image.etag,
  };
}

/**
 * Cached Logo.dev file for one ISIN or crypto symbol.
 * A skip (no key, 202, network) is not stored. A crypto miss is not stored
 * either. The caller must not pass a request, a cookie, or a client address.
 */
export function loadHoldingLogo(
  query: HoldingLogoQuery,
): Promise<HoldingLogoLoad> {
  const normalized = normalizeHoldingLogoQuery(query);
  const key = normalized ? holdingLogoCacheKey(normalized) : null;
  if (!normalized || !key) return Promise.resolve({ status: "skip" });
  const existing = inflight.get(key);
  if (existing) return existing;
  const pending = loadHoldingLogoOnce(normalized, key).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, pending);
  return pending;
}
