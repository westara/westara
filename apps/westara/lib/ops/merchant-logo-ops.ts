import "server-only";

import { createHash } from "node:crypto";

import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  max,
} from "drizzle-orm";

import {
  logoDevSecret,
  logoDevTransactionConfigured,
} from "@/lib/captain/merchants/logo-dev-client";
import { isMerchantCategoryLock } from "@/lib/captain/merchants/merchant-category-lock-shared";
import { loadMerchantLogo } from "@/lib/captain/merchants/merchant-logo";
import { readLogoDevUsageToday } from "@/lib/captain/merchants/merchant-logo-budget";
import {
  isMerchantLogoLabelHash,
  isMerchantLogoVerdict,
  type MerchantLogoQueueRow,
  merchantLogoAliasPhrase,
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
  sortMerchantLogoQueue,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { merchantLogoCache, merchantLogoNames } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import {
  deriveMerchantLogoOpsReport,
  type MerchantLogoOpsReport,
} from "@/lib/ops/merchant-logo-ops-shared";

function countByStatus(rows: readonly { status: string; n: number }[]): {
  ready: number;
  missing: number;
  other: number;
} {
  let ready = 0;
  let missing = 0;
  let other = 0;
  for (const row of rows) {
    if (row.status === "ready") ready += row.n;
    else if (row.status === "missing") missing += row.n;
    else other += row.n;
  }
  return { ready, missing, other };
}

function isoTimestamp(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

/** Open pin-queue rows with a cleaned name. Null when the table cannot be read. */
async function countOpenMerchantLogoNames(): Promise<number | null> {
  try {
    const rows = await withServiceDb(async (db) => {
      return db
        .select({ n: count() })
        .from(merchantLogoNames)
        .where(
          and(
            isNotNull(merchantLogoNames.label),
            eq(merchantLogoNames.verdict, "open"),
            inArray(merchantLogoNames.status, ["ready", "missing"]),
          ),
        );
    });
    return Number(rows[0]?.n ?? 0);
  } catch (err) {
    logger.warn("ops.merchant_logos.open_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return null;
  }
}

/** Staff posture: secret present or not, plus cache counts. No domains. */
export async function loadMerchantLogoOpsReport(): Promise<MerchantLogoOpsReport> {
  const generatedAt = new Date().toISOString();
  const secretConfigured = Boolean(logoDevSecret());
  const transactionConfigured = logoDevTransactionConfigured();
  const openCountPromise = countOpenMerchantLogoNames();
  try {
    const snapshot = await withServiceDb(async (db) => {
      const [rows, latestRows] = await Promise.all([
        db
          .select({
            status: merchantLogoCache.status,
            n: count(),
          })
          .from(merchantLogoCache)
          .groupBy(merchantLogoCache.status),
        db
          .select({ fetchedAt: max(merchantLogoCache.fetchedAt) })
          .from(merchantLogoCache),
      ]);
      return { rows, fetchedAt: latestRows[0]?.fetchedAt ?? null };
    });
    const counts = countByStatus(
      snapshot.rows.map((row) => ({
        status: row.status,
        n: Number(row.n),
      })),
    );
    const [usage, openCount] = await Promise.all([
      readLogoDevUsageToday(),
      openCountPromise,
    ]);
    return deriveMerchantLogoOpsReport({
      usage,
      generatedAt,
      secretConfigured,
      transactionConfigured,
      cacheAvailable: true,
      readyCount: counts.ready,
      missingCount: counts.missing,
      otherCount: counts.other,
      lastFetchedAt: isoTimestamp(snapshot.fetchedAt),
      openCount,
    });
  } catch (err) {
    logger.warn("ops.merchant_logos.cache_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return deriveMerchantLogoOpsReport({
      generatedAt,
      secretConfigured,
      transactionConfigured,
      cacheAvailable: false,
      readyCount: 0,
      missingCount: 0,
      otherCount: 0,
      lastFetchedAt: null,
      openCount: await openCountPromise,
    });
  }
}

const QUEUE_LIMIT = 200;

/**
 * Cleaned names Logo.dev was asked, most-asked first.
 * A missing migration returns an empty queue. No booking line.
 */
export async function loadMerchantLogoQueue(): Promise<MerchantLogoQueueRow[]> {
  try {
    const rows = await withServiceDb(async (db) => {
      return db
        .select({
          labelHash: merchantLogoNames.labelHash,
          label: merchantLogoNames.label,
          domain: merchantLogoNames.domain,
          status: merchantLogoNames.status,
          verdict: merchantLogoNames.verdict,
          hitCount: merchantLogoNames.hitCount,
          category: merchantLogoNames.category,
        })
        .from(merchantLogoNames)
        .where(isNotNull(merchantLogoNames.label))
        .orderBy(desc(merchantLogoNames.hitCount), asc(merchantLogoNames.label))
        .limit(QUEUE_LIMIT);
    });
    const mapped: MerchantLogoQueueRow[] = [];
    for (const row of rows) {
      if (!row.label || !isMerchantLogoVerdict(row.verdict)) continue;
      if (row.status !== "ready" && row.status !== "missing") continue;
      mapped.push({
        labelHash: row.labelHash,
        label: row.label,
        domain: row.domain,
        status: row.status,
        verdict: row.verdict,
        hitCount: row.hitCount,
        category:
          row.verdict === "pinned" &&
          row.domain &&
          row.category &&
          isMerchantCategoryLock(row.category)
            ? row.category
            : null,
      });
    }
    return sortMerchantLogoQueue(mapped);
  } catch (err) {
    logger.warn("ops.merchant_logos.queue_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return [];
  }
}

export type MerchantLogoVerdictWrite =
  | {
      ok: true;
      label: string | null;
      domain: string | null;
      verdict: "pinned" | "rejected";
    }
  | { ok: false; status: 400 | 404 | 422; error: string };

/**
 * Pin stores the logo file first, then the domain.
 * Reject keeps any domain already stored so the row can still show that mark.
 */
export async function setMerchantLogoVerdict(input: {
  labelHash: string;
  verdict: "pinned" | "rejected";
  domain?: string;
}): Promise<MerchantLogoVerdictWrite> {
  if (!isMerchantLogoLabelHash(input.labelHash)) {
    return { ok: false, status: 400, error: "Unknown label." };
  }

  if (input.verdict === "pinned") {
    const domain = merchantLogoPinDomain(input.domain ?? "");
    if (!domain) {
      return {
        ok: false,
        status: 400,
        error: "Enter a domain such as tegut.de.",
      };
    }
    const file = await loadMerchantLogo(domain, "light", true, {
      refreshMiss: true,
    });
    if (!file) {
      return {
        ok: false,
        status: 422,
        error: "Logo.dev did not return a file for that domain.",
      };
    }
    const category = await categoryKeptOnSamePin(input.labelHash, domain);
    return writeMerchantLogoVerdict(input.labelHash, {
      verdict: "pinned",
      status: "ready",
      domain,
      category,
      fetchedAt: new Date(),
    });
  }

  return writeMerchantLogoVerdict(input.labelHash, {
    verdict: "rejected",
    category: null,
  });
}

/** Removes a rejected name so a later booking can ask Logo.dev again. */
export async function deleteRejectedMerchantLogo(
  labelHash: string,
): Promise<
  | { ok: true; label: string | null }
  | { ok: false; status: 400 | 422; error: string }
> {
  if (!isMerchantLogoLabelHash(labelHash)) {
    return { ok: false, status: 400, error: "Unknown label." };
  }
  try {
    const removed = await withOwnerDb(async (db) => {
      const rows = await db
        .delete(merchantLogoNames)
        .where(
          and(
            eq(merchantLogoNames.labelHash, labelHash),
            eq(merchantLogoNames.verdict, "rejected"),
          ),
        )
        .returning({ label: merchantLogoNames.label });
      return rows[0] ?? null;
    });
    if (!removed) {
      return {
        ok: false,
        status: 422,
        error: "Only a rejected name can be deleted.",
      };
    }
    return { ok: true, label: removed.label };
  } catch (err) {
    logger.warn("ops.merchant_logos.delete_failed", {
      error: err instanceof Error ? err.message : "delete failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not delete that name.",
    };
  }
}

/** Same key as a no-country Logo.dev ask for this phrase. */
function pinLabelHash(phrase: string): string {
  return createHash("sha256").update(`${phrase}|`).digest("hex");
}

/**
 * Fetches a domain that is not on the list. A file from Logo.dev becomes a pin.
 * The stored name is the first host label, so liferant.de matches Liferant.
 */
export async function pinMerchantLogoByDomain(
  raw: string,
): Promise<
  | { ok: true; label: string; domain: string }
  | { ok: false; status: 400 | 422; error: string }
> {
  const domain = merchantLogoPinDomain(raw);
  const phrase = merchantLogoPhraseFromDomain(raw);
  if (!domain || !phrase) {
    return {
      ok: false,
      status: 400,
      error: "Enter a domain such as liferant.de.",
    };
  }
  let file: Awaited<ReturnType<typeof loadMerchantLogo>>;
  try {
    file = await loadMerchantLogo(domain, "light", true, {
      refreshMiss: true,
    });
  } catch (err) {
    logger.warn("ops.merchant_logos.fetch_failed", {
      error: err instanceof Error ? err.message : "fetch failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Logo.dev did not return a file for that domain.",
    };
  }
  if (!file) {
    return {
      ok: false,
      status: 422,
      error:
        "Logo.dev did not return a file for that domain. Fetch again in a moment.",
    };
  }
  const labelHash = pinLabelHash(phrase);
  try {
    const saved = await withOwnerDb(async (db) => {
      const existing = await db
        .select({
          domain: merchantLogoNames.domain,
          verdict: merchantLogoNames.verdict,
          category: merchantLogoNames.category,
        })
        .from(merchantLogoNames)
        .where(eq(merchantLogoNames.labelHash, labelHash))
        .limit(1);
      const row = existing[0];
      if (row?.verdict === "rejected") return "rejected" as const;
      if (row?.verdict === "pinned" && row.domain && row.domain !== domain) {
        return row.domain;
      }
      await db
        .insert(merchantLogoNames)
        .values({
          labelHash,
          status: "ready",
          domain,
          label: phrase,
          hitCount: 0,
          verdict: "pinned",
          category:
            row?.verdict === "pinned" && row.domain === domain
              ? row.category
              : null,
          fetchedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: merchantLogoNames.labelHash,
          set: {
            status: "ready",
            domain,
            label: phrase,
            verdict: "pinned",
            category:
              row?.verdict === "pinned" && row.domain === domain
                ? row.category
                : null,
            fetchedAt: new Date(),
          },
        });
      return "saved" as const;
    });
    if (saved === "rejected") {
      return {
        ok: false,
        status: 422,
        error: "That name was rejected.",
      };
    }
    if (saved !== "saved") {
      return {
        ok: false,
        status: 422,
        error: `That name is already pinned to ${saved}.`,
      };
    }
    return { ok: true, label: phrase, domain };
  } catch (err) {
    logger.warn("ops.merchant_logos.fetch_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not save that domain.",
    };
  }
}

/**
 * Adds a booking phrase for a domain that is already pinned.
 * Does not ask Logo.dev. Rejecting one phrase leaves the others.
 */
export async function addMerchantLogoPhrase(input: {
  phrase: string;
  domain: string;
}): Promise<
  | { ok: true; label: string; domain: string }
  | { ok: false; status: 400 | 422; error: string }
> {
  const phrase = merchantLogoAliasPhrase(input.phrase);
  const domain = merchantLogoPinDomain(input.domain);
  if (!phrase) {
    return {
      ok: false,
      status: 400,
      error: "Enter a shop name, not a domain.",
    };
  }
  if (!domain) {
    return {
      ok: false,
      status: 400,
      error: "Enter a domain such as amazon.de.",
    };
  }
  const labelHash = pinLabelHash(phrase);
  try {
    const saved = await withOwnerDb(async (db) => {
      const pinned = await db
        .select({ domain: merchantLogoNames.domain })
        .from(merchantLogoNames)
        .where(
          and(
            eq(merchantLogoNames.domain, domain),
            eq(merchantLogoNames.verdict, "pinned"),
          ),
        )
        .limit(1);
      if (!pinned[0]) return "missing" as const;
      const existing = await db
        .select({
          domain: merchantLogoNames.domain,
          verdict: merchantLogoNames.verdict,
        })
        .from(merchantLogoNames)
        .where(eq(merchantLogoNames.labelHash, labelHash))
        .limit(1);
      const row = existing[0];
      if (row?.verdict === "rejected") return "rejected" as const;
      if (row?.verdict === "pinned" && row.domain === domain) {
        return "saved" as const;
      }
      if (row?.verdict === "pinned" && row.domain && row.domain !== domain) {
        return row.domain;
      }
      await db
        .insert(merchantLogoNames)
        .values({
          labelHash,
          status: "ready",
          domain,
          label: phrase,
          hitCount: 0,
          verdict: "pinned",
          category: null,
          fetchedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: merchantLogoNames.labelHash,
          set: {
            status: "ready",
            domain,
            label: phrase,
            verdict: "pinned",
            category: null,
            fetchedAt: new Date(),
          },
        });
      return "saved" as const;
    });
    if (saved === "missing") {
      return {
        ok: false,
        status: 422,
        error: "Fetch that domain before adding another name.",
      };
    }
    if (saved === "rejected") {
      return { ok: false, status: 422, error: "That name was rejected." };
    }
    if (saved !== "saved") {
      return {
        ok: false,
        status: 422,
        error: `That name is already pinned to ${saved}.`,
      };
    }
    return { ok: true, label: phrase, domain };
  } catch (err) {
    logger.warn("ops.merchant_logos.alias_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not save that name.",
    };
  }
}

/** A new domain is a new shop, so the old category does not come along. */
async function categoryKeptOnSamePin(
  labelHash: string,
  domain: string,
): Promise<string | null> {
  try {
    const rows = await withOwnerDb(async (db) => {
      return db
        .select({
          domain: merchantLogoNames.domain,
          verdict: merchantLogoNames.verdict,
          category: merchantLogoNames.category,
        })
        .from(merchantLogoNames)
        .where(eq(merchantLogoNames.labelHash, labelHash))
        .limit(1);
    });
    const row = rows[0];
    if (
      row?.verdict !== "pinned" ||
      row.domain !== domain ||
      !row.category ||
      !isMerchantCategoryLock(row.category)
    ) {
      return null;
    }
    return row.category;
  } catch (err) {
    logger.warn("ops.merchant_logos.category_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return null;
  }
}

export type MerchantCategoryLockWrite =
  | { ok: true; label: string | null; category: string | null }
  | { ok: false; status: 400 | 422; error: string };

/** Sets or clears the category. Pin is a separate action and does not call this. */
export async function setMerchantCategoryLock(input: {
  labelHash: string;
  category: string;
}): Promise<MerchantCategoryLockWrite> {
  if (!isMerchantLogoLabelHash(input.labelHash)) {
    return { ok: false, status: 400, error: "Unknown label." };
  }
  const category = input.category.trim();
  if (category && !isMerchantCategoryLock(category)) {
    return { ok: false, status: 400, error: "Choose a spending category." };
  }
  try {
    const updated = await withOwnerDb(async (db) => {
      const rows = await db
        .update(merchantLogoNames)
        .set({ category: category || null })
        .where(
          and(
            eq(merchantLogoNames.labelHash, input.labelHash),
            eq(merchantLogoNames.verdict, "pinned"),
            isNotNull(merchantLogoNames.domain),
          ),
        )
        .returning({
          label: merchantLogoNames.label,
          category: merchantLogoNames.category,
        });
      return rows[0] ?? null;
    });
    if (!updated) {
      return {
        ok: false,
        status: 422,
        error: "Pin a domain before a category lock.",
      };
    }
    return { ok: true, label: updated.label, category: updated.category };
  } catch (err) {
    logger.warn("ops.merchant_logos.category_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not save that category.",
    };
  }
}

async function writeMerchantLogoVerdict(
  labelHash: string,
  set: {
    verdict: "pinned" | "rejected";
    status?: "ready";
    domain?: string;
    category: string | null;
    fetchedAt?: Date;
  },
): Promise<MerchantLogoVerdictWrite> {
  try {
    const updated = await withOwnerDb(async (db) => {
      const rows = await db
        .update(merchantLogoNames)
        .set(set)
        .where(eq(merchantLogoNames.labelHash, labelHash))
        .returning({
          label: merchantLogoNames.label,
          domain: merchantLogoNames.domain,
          verdict: merchantLogoNames.verdict,
        });
      return rows[0] ?? null;
    });
    if (
      !updated ||
      (updated.verdict !== "pinned" && updated.verdict !== "rejected")
    ) {
      return {
        ok: false,
        status: 404,
        error: "That name is not in the queue.",
      };
    }
    return {
      ok: true,
      label: updated.label,
      domain: updated.domain,
      verdict: updated.verdict,
    };
  } catch (err) {
    logger.warn("ops.merchant_logos.verdict_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not save that decision.",
    };
  }
}
