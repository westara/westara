import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import {
  fetchLogoDevLogo,
  fetchLogoDevTheme,
  type LogoDevImage,
  resolveLogoDevCompany,
} from "@/lib/captain/merchants/logo-dev-client";
import {
  canonicalMerchantDomain,
  isMerchantLogoHostname,
  merchantLogoCountryCode,
  merchantLogoPlannedMatch,
  merchantLogoSwappedName,
} from "@/lib/captain/merchants/merchant-logo-query-shared";
import {
  merchantLogoLabelText,
  merchantLogoNameAnswer,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import {
  MERCHANT_LOGO_MISSING_MS,
  MERCHANT_LOGO_UNTRUSTED_MS,
  type MerchantLogoPhrase,
  type MerchantLogoTheme,
  merchantLogoCacheAction,
  merchantLogoIsFresh,
  merchantLogoMissIsFinal,
  merchantLogoShouldRefreshMiss,
} from "@/lib/captain/merchants/merchant-logo-shared";
import { withOwnerDb } from "@/lib/db";
import { merchantLogoCache, merchantLogoNames } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type MerchantLogoFile = {
  bytes: Uint8Array;
  contentType: string;
  /** False when a dark request had to fall back to the light file. */
  store: boolean;
};

function encodeLogo(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function decodeLogo(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64"));
}

type LogoRow = typeof merchantLogoCache.$inferSelect;

function fileFrom(
  bytes: string,
  contentType: string,
  store = true,
): MerchantLogoFile {
  return { bytes: decodeLogo(bytes), contentType, store };
}

async function writeCache(
  domain: string,
  stored: {
    status: "ready" | "missing";
    contentType: string | null;
    bodyBase64: string | null;
    bodyDarkBase64: string | null;
    etag: string | null;
  },
  now: number,
): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db
        .insert(merchantLogoCache)
        .values({
          domain,
          ...stored,
          fetchedAt: new Date(now),
        })
        .onConflictDoUpdate({
          target: merchantLogoCache.domain,
          set: {
            ...stored,
            fetchedAt: new Date(now),
          },
        });
    });
  } catch (err) {
    logger.warn("merchant_logo.cache_write_failed", {
      domain,
      error: err instanceof Error ? err.message : "write failed",
    });
  }
}

async function touchCache(domain: string, now: number): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db
        .update(merchantLogoCache)
        .set({ fetchedAt: new Date(now) })
        .where(eq(merchantLogoCache.domain, domain));
    });
  } catch (err) {
    logger.warn("merchant_logo.cache_write_failed", {
      domain,
      error: err instanceof Error ? err.message : "write failed",
    });
  }
}

async function writeDarkBody(
  domain: string,
  image: LogoDevImage,
): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db
        .update(merchantLogoCache)
        .set({ bodyDarkBase64: encodeLogo(image.bytes) })
        .where(eq(merchantLogoCache.domain, domain));
    });
  } catch (err) {
    logger.warn("merchant_logo.cache_write_failed", {
      domain,
      error: err instanceof Error ? err.message : "write failed",
    });
  }
}

/**
 * Cached logo for one hostname.
 * A pinned domain may be fetched on sight. Any other domain is served only
 * after the company resolver has stored it. The payee is not logged.
 */
export async function loadMerchantLogo(
  domain: string,
  theme: MerchantLogoTheme = "light",
  fetchUnknown = false,
  options?: { refreshMiss?: boolean },
): Promise<MerchantLogoFile | null> {
  if (!isMerchantLogoHostname(domain)) return null;
  const now = Date.now();

  let row: LogoRow | null = null;
  try {
    row = await withOwnerDb(async (db) => {
      const rows = await db
        .select()
        .from(merchantLogoCache)
        .where(eq(merchantLogoCache.domain, domain))
        .limit(1);
      return rows[0] ?? null;
    });
  } catch (err) {
    logger.warn("merchant_logo.cache_read_failed", {
      domain,
      error: err instanceof Error ? err.message : "read failed",
    });
    return null;
  }

  const pinned =
    row?.status !== "ready" || !row?.bodyBase64
      ? await domainIsPinned(domain)
      : false;
  if (!row && !pinned && !fetchUnknown) return null;

  const status = row?.status === "ready" ? "ready" : "missing";
  const action = merchantLogoCacheAction(
    row
      ? {
          status,
          fresh: merchantLogoIsFresh(row.fetchedAt, status, now),
          hasLight: Boolean(row.bodyBase64 && row.contentType),
          hasDark: Boolean(row.bodyDarkBase64),
        }
      : null,
    theme,
  );

  if (action.action === "hit" && row?.contentType) {
    const body =
      action.variant === "dark" ? row.bodyDarkBase64 : row.bodyBase64;
    if (body) return fileFrom(body, row.contentType);
  }

  if (
    merchantLogoMissIsFinal(
      action,
      merchantLogoShouldRefreshMiss(
        pinned,
        action,
        options?.refreshMiss === true,
      ),
    )
  ) {
    return null;
  }

  if (action.action === "backfill-dark" && row?.bodyBase64 && row.contentType) {
    const dark = await fetchLogoDevTheme(domain, "dark");
    if (typeof dark === "object") {
      await writeDarkBody(domain, dark);
      return { bytes: dark.bytes, contentType: dark.contentType, store: true };
    }
    return null;
  }

  const fetched = await fetchLogoDevLogo(
    domain,
    row?.bodyBase64 ? row.etag : null,
  );
  if (fetched === "fresh") {
    if (!row?.contentType || !row.bodyBase64) return null;
    await touchCache(domain, now);
    if (theme === "dark") {
      if (row.bodyDarkBase64) {
        return fileFrom(row.bodyDarkBase64, row.contentType);
      }
      const dark = await fetchLogoDevTheme(domain, "dark");
      if (typeof dark === "object") {
        await writeDarkBody(domain, dark);
        return {
          bytes: dark.bytes,
          contentType: dark.contentType,
          store: true,
        };
      }
      return null;
    }
    return fileFrom(row.bodyBase64, row.contentType);
  }
  if (fetched === "skip") {
    if (row?.status === "ready" && row.contentType) {
      if (theme === "dark") {
        return row.bodyDarkBase64
          ? fileFrom(row.bodyDarkBase64, row.contentType)
          : null;
      }
      if (row.bodyBase64) {
        return fileFrom(row.bodyBase64, row.contentType);
      }
    }
    return null;
  }

  const stored =
    fetched === "missing"
      ? {
          status: "missing" as const,
          contentType: null,
          bodyBase64: null,
          bodyDarkBase64: null,
          etag: null,
        }
      : {
          status: "ready" as const,
          contentType: fetched.light.contentType,
          bodyBase64: encodeLogo(fetched.light.bytes),
          bodyDarkBase64: fetched.dark ? encodeLogo(fetched.dark.bytes) : null,
          etag: fetched.light.etag,
        };
  await writeCache(domain, stored, now);

  if (fetched === "missing") return null;
  if (theme === "dark") {
    if (!fetched.dark) return null;
    return {
      bytes: fetched.dark.bytes,
      contentType: fetched.dark.contentType,
      store: true,
    };
  }
  return {
    bytes: fetched.light.bytes,
    contentType: fetched.light.contentType,
    store: true,
  };
}

type NamePlan =
  | { kind: "phrase"; domain: string }
  | { kind: "domain"; domain: string; hash: string }
  | { kind: "query"; query: string; country: string | null; hash: string }
  | { kind: "none" };

export type MerchantLogoResolveRequest = {
  label: string;
  country?: string | null;
};

async function domainIsPinned(domain: string): Promise<boolean> {
  try {
    const rows = await withOwnerDb(async (db) => {
      return db
        .select({ domain: merchantLogoNames.domain })
        .from(merchantLogoNames)
        .where(
          and(
            eq(merchantLogoNames.domain, domain),
            eq(merchantLogoNames.verdict, "pinned"),
          ),
        )
        .limit(1);
    });
    return rows.length > 0;
  } catch (err) {
    logger.warn("merchant_logo.pin_read_failed", {
      domain,
      error: err instanceof Error ? err.message : "read failed",
    });
    return false;
  }
}

/** Pinned names, longest phrase first. A reject is not a phrase. */
async function loadPinnedLogoPhrases(): Promise<MerchantLogoPhrase[]> {
  try {
    const rows = await withOwnerDb(async (db) => {
      return db
        .select({
          label: merchantLogoNames.label,
          domain: merchantLogoNames.domain,
        })
        .from(merchantLogoNames)
        .where(
          and(
            eq(merchantLogoNames.verdict, "pinned"),
            isNotNull(merchantLogoNames.domain),
            isNotNull(merchantLogoNames.label),
          ),
        );
    });
    const pins: MerchantLogoPhrase[] = [];
    for (const row of rows) {
      if (!row.label || !row.domain) continue;
      const domain = canonicalMerchantDomain(row.domain);
      if (!domain) continue;
      pins.push({ phrase: row.label, domain });
    }
    pins.sort(
      (a, b) =>
        b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase),
    );
    return pins;
  } catch (err) {
    logger.warn("merchant_logo.pin_read_failed", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return [];
  }
}

function labelHash(label: string): string {
  return createHash("sha256").update(label).digest("hex");
}

function planLabel(
  raw: string,
  countryHint: string | null,
  pins: readonly MerchantLogoPhrase[],
): NamePlan {
  const match = merchantLogoPlannedMatch(raw, pins);
  if (match.kind === "phrase") return { kind: "phrase", domain: match.domain };
  if (match.kind === "none") return { kind: "none" };
  if (match.kind === "domain") {
    return {
      kind: "domain",
      domain: match.domain,
      hash: labelHash(match.domain),
    };
  }
  const country = match.country ?? countryHint;
  return {
    kind: "query",
    query: match.descriptor,
    country,
    hash: labelHash(`${match.descriptor}|${country ?? ""}`),
  };
}

/** Ask hash of the reversed two-word name. A pin of that order does not apply. */
function swappedNameHash(plan: NamePlan): string | null {
  if (plan.kind !== "query") return null;
  const swapped = merchantLogoSwappedName(plan.query);
  if (!swapped) return null;
  return labelHash(`${swapped}|${plan.country ?? ""}`);
}

type NameRow = typeof merchantLogoNames.$inferSelect;

type NameAsk = {
  label: string | null;
  hitCount: number;
};

async function readNameRows(hashes: string[]): Promise<Map<string, NameRow>> {
  if (hashes.length === 0) return new Map();
  const rows = await withOwnerDb(async (db) => {
    return db
      .select()
      .from(merchantLogoNames)
      .where(inArray(merchantLogoNames.labelHash, hashes));
  });
  return new Map(rows.map((row) => [row.labelHash, row]));
}

async function writeName(
  hash: string,
  stored: {
    status: "ready" | "missing";
    domain: string | null;
    label: string | null;
    hitCount: number;
  },
  now: number,
): Promise<void> {
  const fetchedAt = new Date(now);
  try {
    await withOwnerDb(async (db) => {
      await db
        .insert(merchantLogoNames)
        .values({
          labelHash: hash,
          status: stored.status,
          domain: stored.domain,
          label: stored.label,
          hitCount: stored.hitCount,
          fetchedAt,
        })
        .onConflictDoUpdate({
          target: merchantLogoNames.labelHash,
          // A pin or reject already on the row stays. The ask count stays too.
          set: {
            status: sql`case when ${merchantLogoNames.verdict} = 'open' then ${stored.status} else ${merchantLogoNames.status} end`,
            domain: sql`case when ${merchantLogoNames.verdict} = 'open' then ${stored.domain} else ${merchantLogoNames.domain} end`,
            fetchedAt: sql`case when ${merchantLogoNames.verdict} = 'open' then ${fetchedAt} else ${merchantLogoNames.fetchedAt} end`,
            label: sql`coalesce(${merchantLogoNames.label}, ${stored.label})`,
          },
        });
    });
  } catch (err) {
    logger.warn("merchant_logo.name_write_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
  }
}

/** Count this batch against rows that already exist. A new row is inserted later. */
async function noteLogoAsks(
  asks: readonly { hash: string; label: string | null; hitCount: number }[],
): Promise<void> {
  if (asks.length === 0) return;
  const values = sql.join(
    asks.map(
      (ask) =>
        sql`(${ask.hash}::text, ${ask.label}::text, ${ask.hitCount}::integer)`,
    ),
    sql`, `,
  );
  try {
    await withOwnerDb(async (db) => {
      await db.execute(sql`
        update ${merchantLogoNames} as n
        set
          hit_count = n.hit_count + v.hit_count,
          label = coalesce(n.label, v.label)
        from (values ${values}) as v(label_hash, label, hit_count)
        where n.label_hash = v.label_hash
      `);
    });
  } catch (err) {
    logger.warn("merchant_logo.name_write_failed", {
      error: err instanceof Error ? err.message : "write failed",
    });
  }
}

async function rememberCompany(
  hash: string,
  domain: string,
  ask: NameAsk,
  now: number,
): Promise<string | null> {
  const started = Date.now();
  const logo = await loadMerchantLogo(domain, "light", true);
  if (logo) {
    await writeName(hash, { status: "ready", domain, ...ask }, now);
    return domain;
  }
  let row: { status: string; fetchedAt: Date } | null = null;
  try {
    row = await withOwnerDb(async (db) => {
      const rows = await db
        .select({
          status: merchantLogoCache.status,
          fetchedAt: merchantLogoCache.fetchedAt,
        })
        .from(merchantLogoCache)
        .where(eq(merchantLogoCache.domain, domain))
        .limit(1);
      return rows[0] ?? null;
    });
  } catch (err) {
    logger.warn("merchant_logo.cache_read_failed", {
      domain,
      error: err instanceof Error ? err.message : "read failed",
    });
    return null;
  }
  // An older miss stays put when this download timed out. Only a row written
  // by this call is a durable miss.
  if (row?.status === "missing" && row.fetchedAt.getTime() >= started) {
    await writeName(hash, { status: "missing", domain: null, ...ask }, now);
  }
  return null;
}

function nameAnswer(cached: NameRow, now: number) {
  const status = cached.status === "ready" ? "ready" : "missing";
  return merchantLogoNameAnswer({
    verdict: cached.verdict,
    domain: cached.domain,
    status,
    fresh: merchantLogoIsFresh(cached.fetchedAt, status, now),
  });
}

async function resolvePlanned(
  plan: Extract<NamePlan, { kind: "domain" | "query" }>,
  cached: NameRow | undefined,
  ask: NameAsk,
  now: number,
): Promise<string | null> {
  if (cached) {
    const answer = nameAnswer(cached, now);
    if (!answer.fetch) return answer.serve;
  }
  if (plan.kind === "domain") {
    return rememberCompany(plan.hash, plan.domain, ask, now);
  }
  const resolved = await resolveLogoDevCompany({
    descriptor: plan.query,
    country: plan.country,
  });
  if (resolved.kind === "skip") {
    if (
      cached?.status === "ready" &&
      cached.domain &&
      cached.verdict !== "rejected"
    ) {
      return cached.domain;
    }
    return null;
  }
  // A cleaned row and a matched row with no brand id both stay off the
  // booking. The name table only stores a domain when the row is ready,
  // and a ready row is shown. The ask still lands on the ops queue.
  if (resolved.kind === "missing" || resolved.kind === "untrusted") {
    // An untrusted row is backdated so it expires after a week, not a month.
    const stamp =
      resolved.kind === "untrusted"
        ? now - (MERCHANT_LOGO_MISSING_MS - MERCHANT_LOGO_UNTRUSTED_MS)
        : now;
    await writeName(
      plan.hash,
      { status: "missing", domain: null, ...ask },
      stamp,
    );
    return null;
  }
  return rememberCompany(plan.hash, resolved.domain, ask, now);
}

async function mapPool<T>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        const item = items[index];
        if (item !== undefined) await run(item);
      }
    },
  );
  await Promise.all(workers);
}

/**
 * Domain for each booking line, in order.
 * People stay null. A company is cached by a hash of the scrubbed merchant
 * and its country hint. A pinned name keeps its domain. A rejected name
 * stays on the category tile. A Transaction miss is not a Search guess.
 */
export async function resolveMerchantLogos(
  raws: readonly MerchantLogoResolveRequest[],
): Promise<(string | null)[]> {
  const now = Date.now();
  const pins = await loadPinnedLogoPhrases();
  const plans = raws.map((raw) =>
    planLabel(raw.label, merchantLogoCountryCode(raw.country), pins),
  );
  const hashes = [
    ...new Set(
      plans.flatMap((plan) => {
        if (plan.kind !== "domain" && plan.kind !== "query") return [];
        const swapped = swappedNameHash(plan);
        return swapped ? [plan.hash, swapped] : [plan.hash];
      }),
    ),
  ];
  let known = new Map<string, NameRow>();
  try {
    known = await readNameRows(hashes);
  } catch (err) {
    logger.warn("merchant_logo.name_read_failed", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return plans.map((plan) => (plan.kind === "phrase" ? plan.domain : null));
  }

  const blocked = new Set(
    plans.flatMap((plan) => {
      if (plan.kind !== "query") return [];
      const swapped = swappedNameHash(plan);
      if (!swapped || known.get(swapped)?.verdict !== "rejected") return [];
      return [plan.hash];
    }),
  );

  const asks = new Map<string, NameAsk>();
  for (const plan of plans) {
    if (plan.kind !== "domain" && plan.kind !== "query") continue;
    if (blocked.has(plan.hash)) continue;
    const current = asks.get(plan.hash);
    if (current) {
      current.hitCount += 1;
      continue;
    }
    const text = plan.kind === "query" ? plan.query : plan.domain;
    asks.set(plan.hash, {
      label: merchantLogoLabelText(text),
      hitCount: 1,
    });
  }

  const answered = new Map<string, string | null>();
  const queued = new Set<string>();
  const pending: Extract<NamePlan, { kind: "domain" | "query" }>[] = [];
  for (const plan of plans) {
    if (plan.kind !== "domain" && plan.kind !== "query") continue;
    if (blocked.has(plan.hash)) {
      answered.set(plan.hash, null);
      continue;
    }
    if (answered.has(plan.hash) || queued.has(plan.hash)) continue;
    const cached = known.get(plan.hash);
    if (cached) {
      const answer = nameAnswer(cached, now);
      if (!answer.fetch) {
        answered.set(plan.hash, answer.serve);
        continue;
      }
    }
    queued.add(plan.hash);
    pending.push(plan);
  }

  await noteLogoAsks(
    [...asks.entries()].map(([hash, ask]) => ({ hash, ...ask })),
  );

  await mapPool(pending, 4, async (plan) => {
    try {
      const ask = asks.get(plan.hash) ?? { label: null, hitCount: 1 };
      const domain = await resolvePlanned(plan, known.get(plan.hash), ask, now);
      answered.set(plan.hash, domain);
    } catch (err) {
      logger.warn("merchant_logo.resolve_failed", {
        error: err instanceof Error ? err.message : "resolve failed",
      });
    }
  });

  return plans.map((plan) => {
    if (plan.kind === "phrase") return plan.domain;
    if (plan.kind === "none") return null;
    return answered.get(plan.hash) ?? null;
  });
}
