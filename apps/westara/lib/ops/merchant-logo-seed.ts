import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, isNotNull, or } from "drizzle-orm";

import {
  fetchLogoDevLogo,
  logoDevPublishableKey,
  logoDevSecret,
} from "@/lib/captain/merchants/logo-dev-client";
import type { MerchantLogoVerdict } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { merchantLogoPinDomain } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { withOwnerDb } from "@/lib/db";
import { merchantLogoCache, merchantLogoNames } from "@/lib/db/schema";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";
import {
  addMerchantLogoPhrase,
  pinMerchantLogoByDomain,
  setMerchantCategoryLock,
  setMerchantLogoVerdict,
} from "@/lib/ops/merchant-logo-ops";
import {
  MERCHANT_LOGO_SEED_PROBE_LIMIT,
  type MerchantLogoSeed,
  type MerchantLogoSeedLogo,
  merchantLogoSeedAliasPhrases,
  merchantLogoSeedById,
  merchantLogoSeedCategoryAllowed,
  merchantLogoSeedPinPhrase,
  merchantLogoSeedProbeOutcome,
  merchantLogoSeedsForLocale,
} from "@/lib/ops/merchant-logo-seed-shared";

const PROBE_TTL_MS = 30 * 60 * 1000;
const PROBE_BATCH = 4;

type ProbeMemory = {
  at: number;
  status: "confirmed" | "unconfirmed";
};

const probeMemory = new Map<string, ProbeMemory>();

export type MerchantLogoSeedStatus = {
  id: string;
  verdict: MerchantLogoVerdict | null;
  lockedCategory: string | null;
  logo: MerchantLogoSeedLogo;
};

type NameRow = {
  label: string | null;
  domain: string | null;
  verdict: string;
  category: string | null;
};

function labelHash(phrase: string): string {
  return createHash("sha256").update(`${phrase}|`).digest("hex");
}

function logoDevConfigured(): boolean {
  return Boolean(logoDevSecret() || logoDevPublishableKey());
}

function remembered(domain: string): ProbeMemory | null {
  const hit = probeMemory.get(domain);
  if (!hit) return null;
  if (Date.now() - hit.at > PROBE_TTL_MS) {
    probeMemory.delete(domain);
    return null;
  }
  return hit;
}

function remember(domain: string, status: "confirmed" | "unconfirmed"): void {
  probeMemory.set(domain, { at: Date.now(), status });
}

function seedsFor(locale: CaptainLocale): MerchantLogoSeed[] {
  const grouped = merchantLogoSeedsForLocale(locale);
  return [...grouped.local, ...grouped.shared];
}

function statusForSeed(
  item: MerchantLogoSeed,
  names: readonly NameRow[],
  ready: ReadonlySet<string>,
): MerchantLogoSeedStatus {
  const phrase = merchantLogoSeedPinPhrase(item.domain);
  const host = phrase ? names.find((row) => row.label === phrase) : undefined;
  const onDomain = names.filter((row) => row.domain === item.domain);
  let verdict: MerchantLogoVerdict | null = null;
  let lockedCategory: string | null = null;
  if (host?.verdict === "rejected") {
    verdict = "rejected";
  } else if (host?.verdict === "pinned") {
    verdict = "pinned";
    lockedCategory = host.category;
  } else if (onDomain.some((row) => row.verdict === "pinned")) {
    verdict = "pinned";
    lockedCategory =
      onDomain.find((row) => row.verdict === "pinned")?.category ?? null;
  } else if (host?.verdict === "open") {
    verdict = "open";
  }

  const memory = remembered(item.domain);
  let logo: MerchantLogoSeedLogo = "unchecked";
  if (ready.has(item.domain) || memory?.status === "confirmed") {
    logo = "confirmed";
  } else if (memory?.status === "unconfirmed") {
    logo = "unconfirmed";
  }

  return { id: item.id, verdict, lockedCategory, logo };
}

async function readSeedRows(
  domains: readonly string[],
  phrases: readonly string[],
): Promise<{
  names: NameRow[];
  ready: Set<string>;
}> {
  const hashes = phrases.map(labelHash);
  if (domains.length === 0) return { names: [], ready: new Set() };

  return withOwnerDb(async (db) => {
    const names =
      hashes.length === 0
        ? await db
            .select({
              label: merchantLogoNames.label,
              domain: merchantLogoNames.domain,
              verdict: merchantLogoNames.verdict,
              category: merchantLogoNames.category,
            })
            .from(merchantLogoNames)
            .where(inArray(merchantLogoNames.domain, domains))
        : await db
            .select({
              label: merchantLogoNames.label,
              domain: merchantLogoNames.domain,
              verdict: merchantLogoNames.verdict,
              category: merchantLogoNames.category,
            })
            .from(merchantLogoNames)
            .where(
              or(
                inArray(merchantLogoNames.labelHash, hashes),
                inArray(merchantLogoNames.domain, domains),
              ),
            );
    const readyRows = await db
      .select({ domain: merchantLogoCache.domain })
      .from(merchantLogoCache)
      .where(
        and(
          inArray(merchantLogoCache.domain, domains),
          eq(merchantLogoCache.status, "ready"),
          isNotNull(merchantLogoCache.bodyBase64),
        ),
      );
    return {
      names,
      ready: new Set(readyRows.map((row) => row.domain)),
    };
  });
}

export async function loadMerchantLogoSeedStatus(
  locale: CaptainLocale,
): Promise<{ keyConfigured: boolean; rows: MerchantLogoSeedStatus[] }> {
  const items = seedsFor(locale);
  const phrases = items
    .map((item) => merchantLogoSeedPinPhrase(item.domain))
    .filter((phrase): phrase is string => Boolean(phrase));
  try {
    const { names, ready } = await readSeedRows(
      items.map((item) => item.domain),
      phrases,
    );
    return {
      keyConfigured: logoDevConfigured(),
      rows: items.map((item) => statusForSeed(item, names, ready)),
    };
  } catch (err) {
    logger.warn("ops.merchant_logos.seed_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return {
      keyConfigured: logoDevConfigured(),
      rows: items.map((item) => ({
        id: item.id,
        verdict: null,
        lockedCategory: null,
        logo: "unchecked" as const,
      })),
    };
  }
}

export type MerchantLogoSeedCheck = {
  keyConfigured: boolean;
  probed: number;
  halted: boolean;
  rows: { seedId: string; domain: string; logo: MerchantLogoSeedLogo }[];
};

function probeResult(
  fetched: Awaited<ReturnType<typeof fetchLogoDevLogo>>,
): "file" | "fresh" | "missing" | "skip" {
  if (fetched === "skip" || fetched === "missing" || fetched === "fresh") {
    return fetched;
  }
  return "file";
}

/**
 * Asks Logo.dev whether the preferred domain has a file.
 * A cached ready file counts as confirmed and does not spend a credit.
 */
export async function checkMerchantLogoSeeds(input: {
  locale: CaptainLocale;
  rows?: readonly { seedId: string; domain: string }[];
  again?: boolean;
}): Promise<MerchantLogoSeedCheck> {
  const catalog = seedsFor(input.locale);
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const requested =
    input.rows && input.rows.length > 0
      ? input.rows.flatMap((row) => {
          const item = byId.get(row.seedId);
          const domain = merchantLogoPinDomain(row.domain);
          if (!item || !domain) return [];
          return [{ seedId: item.id, domain }];
        })
      : catalog.map((item) => ({ seedId: item.id, domain: item.domain }));

  const domains = [...new Set(requested.map((row) => row.domain))];
  let ready = new Set<string>();
  try {
    const read = await readSeedRows(domains, []);
    ready = read.ready;
  } catch (err) {
    logger.warn("ops.merchant_logos.seed_unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
  }

  const resolved = new Map<string, MerchantLogoSeedLogo>();
  for (const domain of domains) {
    if (ready.has(domain)) {
      remember(domain, "confirmed");
      resolved.set(domain, "confirmed");
      continue;
    }
    const memory = remembered(domain);
    if (!memory) continue;
    if (memory.status === "unconfirmed" && input.again) {
      probeMemory.delete(domain);
      continue;
    }
    resolved.set(domain, memory.status);
  }

  const keyConfigured = logoDevConfigured();
  let probed = 0;
  let halted = false;
  const pending = domains.filter((domain) => !resolved.has(domain));

  if (!keyConfigured) {
    for (const domain of pending) {
      remember(domain, "unconfirmed");
      resolved.set(domain, "unconfirmed");
    }
  } else {
    const queue = pending.slice(0, MERCHANT_LOGO_SEED_PROBE_LIMIT);
    for (let index = 0; index < queue.length; index += PROBE_BATCH) {
      if (halted) break;
      const batch = queue.slice(index, index + PROBE_BATCH);
      const results = await Promise.all(
        batch.map(async (domain) => {
          try {
            const fetched = await fetchLogoDevLogo(domain);
            return { domain, outcome: probeResult(fetched) };
          } catch (err) {
            logger.warn("ops.merchant_logos.seed_probe_failed", {
              error: err instanceof Error ? err.message : "probe failed",
            });
            return { domain, outcome: "skip" as const };
          }
        }),
      );
      for (const result of results) {
        const outcome = merchantLogoSeedProbeOutcome(result.outcome);
        if (outcome === "halt") {
          halted = true;
          continue;
        }
        remember(result.domain, outcome);
        resolved.set(result.domain, outcome);
        probed += 1;
      }
    }
  }

  logger.info("ops.merchant_logos.seed_check", {
    locale: input.locale,
    probed,
    halted,
    keyConfigured,
  });

  return {
    keyConfigured,
    probed,
    halted,
    rows: requested.map((row) => ({
      seedId: row.seedId,
      domain: row.domain,
      logo: resolved.get(row.domain) ?? "unchecked",
    })),
  };
}

export type MerchantLogoSeedPinResult =
  | {
      ok: true;
      label: string;
      domain: string;
      category: string | null;
      warnings: string[];
    }
  | { ok: false; status: 400 | 404 | 422; error: string };

/** Pin the picture first, then lock the suggested category. */
export async function pinMerchantLogoSeed(input: {
  seedId: string;
  domain: string;
}): Promise<MerchantLogoSeedPinResult> {
  const item = merchantLogoSeedById(input.seedId);
  if (!item) return { ok: false, status: 404, error: "Unknown suggestion." };
  if (!merchantLogoSeedCategoryAllowed(item.category)) {
    return { ok: false, status: 400, error: "Choose a spending category." };
  }
  const domain = merchantLogoPinDomain(input.domain);
  if (!domain) {
    return {
      ok: false,
      status: 400,
      error: "Enter a domain such as rewe.de.",
    };
  }

  const pinned = await pinMerchantLogoByDomain(domain);
  if (!pinned.ok) return pinned;

  const warnings: string[] = [];
  const locked = await setMerchantCategoryLock({
    labelHash: labelHash(pinned.label),
    category: item.category,
  });
  if (!locked.ok) warnings.push(locked.error);

  for (const phrase of merchantLogoSeedAliasPhrases(item, domain)) {
    const added = await addMerchantLogoPhrase({ phrase, domain });
    if (!added.ok) {
      warnings.push(added.error);
      continue;
    }
    const aliasLock = await setMerchantCategoryLock({
      labelHash: labelHash(added.label),
      category: item.category,
    });
    if (!aliasLock.ok) warnings.push(aliasLock.error);
  }

  return {
    ok: true,
    label: pinned.label,
    domain: pinned.domain,
    category: locked.ok ? item.category : null,
    warnings,
  };
}

export type MerchantLogoSeedRejectResult =
  | { ok: true; label: string }
  | { ok: false; status: 400 | 404 | 422; error: string };

/** Rejects the host name so bookings keep the category tile. A pin is left alone. */
export async function rejectMerchantLogoSeed(
  seedId: string,
): Promise<MerchantLogoSeedRejectResult> {
  const item = merchantLogoSeedById(seedId);
  if (!item) return { ok: false, status: 404, error: "Unknown suggestion." };
  const phrase = merchantLogoSeedPinPhrase(item.domain);
  if (!phrase) {
    return {
      ok: false,
      status: 400,
      error: "That shop has no name to reject. Skip it instead.",
    };
  }
  const hash = labelHash(phrase);
  try {
    const existing = await withOwnerDb(async (db) => {
      const rows = await db
        .select({
          verdict: merchantLogoNames.verdict,
          label: merchantLogoNames.label,
        })
        .from(merchantLogoNames)
        .where(eq(merchantLogoNames.labelHash, hash))
        .limit(1);
      return rows[0] ?? null;
    });
    if (existing?.verdict === "pinned") {
      return {
        ok: false,
        status: 422,
        error: "That name is already pinned.",
      };
    }
    if (existing?.verdict === "rejected") {
      return { ok: true, label: existing.label ?? phrase };
    }
    if (existing) {
      const updated = await setMerchantLogoVerdict({
        labelHash: hash,
        verdict: "rejected",
      });
      if (!updated.ok) return updated;
      return { ok: true, label: updated.label ?? phrase };
    }
    await withOwnerDb(async (db) => {
      await db.insert(merchantLogoNames).values({
        labelHash: hash,
        status: "missing",
        domain: null,
        label: phrase,
        hitCount: 0,
        verdict: "rejected",
        category: null,
      });
    });
    return { ok: true, label: phrase };
  } catch (err) {
    logger.warn("ops.merchant_logos.seed_reject_failed", {
      error: err instanceof Error ? err.message : "reject failed",
    });
    return {
      ok: false,
      status: 422,
      error: "Could not save that decision.",
    };
  }
}
