/**
 * Ops Bot Digest — pure helpers + allow-listed DTO (L-33).
 * Aggregates only: no names, emails, user/household ids, IBANs, free text.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isUsablePublicDisplayPrice } from "@captain/billing-shared/gtm-shared";

export const BOT_DIGEST_TOKEN_ENV = "OPS_BOT_DIGEST_TOKEN_SHA256";
export const BOT_DIGEST_AUDIT_ACTION = "ops.bot_digest_read";
export const BOT_DIGEST_RL_SECRET_ENV = "OPS_BOT_DIGEST_RL_SECRET";
export const BOT_DIGEST_RATE_LIMIT = { max: 30, windowMs: 60 * 60_000 };
/** Audit rows carrying the keyed client hash are purged after 24 h (L-61 M5). */
export const BOT_DIGEST_AUDIT_RETENTION_MS = 24 * 60 * 60_000;

/** Fixed attention kinds (L-61 M1). job-* → jobs, tile-* → tiles, else other. */
export const BOT_DIGEST_ATTENTION_KINDS = [
  "database",
  "auth",
  "prices",
  "merchant-logos",
  "jobs",
  "import",
  "ai",
  "banking",
  "btc-watch",
  "etoro-connect",
  "errors",
  "legal",
  "payment-infra",
  "feedback-new",
  "contact-new",
  "ea-unverified",
  "ea-comped-expiring",
  "ea-onboarding",
  "ea-login-errors",
  "ea-verify-drop",
  "tiles",
  "other",
] as const;
export type BotDigestAttentionKind =
  (typeof BOT_DIGEST_ATTENTION_KINDS)[number];
export type BotDigestOldestOpen = "<24h" | "1-3d" | ">3d";

/** Small-cell suppressed count: 0 or ≥5 as number, 1–4 as "<5". */
export type SuppressedCount = number | "<5";
export type BotDigestStatus = "ok" | "warn" | "error" | "unknown";
export type BotDigestSeverity = "ok" | "warn" | "error";

export type BotDigestMarketingAttributionRow = {
  slug: string;
  signUps: SuppressedCount;
  firstImportRate: number | null;
};

export type BotDigestMarketing = {
  /** Null: the platform settings could not be read. Never a default. */
  truth: {
    subscriptionsEnabled: boolean;
    trialDays: number | null;
    liveBankSyncPublic: boolean;
    btcPayPublic: boolean;
    soloDisplayEn: string | null;
    soloDisplayDe: string | null;
    familyDisplayEn: string | null;
    familyDisplayDe: string | null;
    activeCampaignSlugs: string[] | null;
  } | null;
  attribution28d: {
    bySource: BotDigestMarketingAttributionRow[];
    byCampaign: BotDigestMarketingAttributionRow[];
  };
  topHelpSlugs28d: string[];
};

export type BotDigestV1 = {
  version: 1;
  generatedAt: string;
  deploy: { sha: string | null; env: string | null; release: string | null };
  platform: {
    status: BotDigestStatus;
    db: BotDigestStatus;
    migrationsOk: boolean | null;
    envOk: boolean | null;
  };
  attention: {
    kind: BotDigestAttentionKind;
    severity: BotDigestSeverity;
    count: SuppressedCount;
  }[];
  funnel: {
    cohortDays: number;
    /** Suppressed rates only, no absolute counts (L-61 M6). */
    onboardingRate: number | null;
    activationRate: number | null;
    /** Share of the rolling 7-day signup cohort that reached a real total. */
    firstNetWorthRate: number | null;
    /**
     * Share of the rolling 7-day signup cohort that reached a real book
     * on the same day onboarding finished. Suppressed like the other rates.
     */
    firstSessionRealBookRate: number | null;
  };
  activation: { d7: number | null; d30: number | null };
  support: {
    contactOpen: SuppressedCount;
    feedbackOpen: SuppressedCount;
    oldestOpenHours: BotDigestOldestOpen | null;
    /** Hilfe & Kontakt. Same suppression as the other counts. No ticket text. */
    ticketsDue: SuppressedCount;
    ticketsOpen: SuppressedCount;
    ticketsUrgent: SuppressedCount;
    ticketsPrivacy: SuppressedCount;
    ticketsOldest: BotDigestOldestOpen | null;
    /** § 312k / § 356a contract declarations. Same suppression. No PII.
     * Null: the count could not be read. Never 0, these have legal deadlines. */
    contractsPendingReview: SuppressedCount | null;
    contractsSlaOverdue: SuppressedCount | null;
    contractsRefundDue: SuppressedCount | null;
  };
  ai: { requests7d: SuppressedCount; costEur7d: number | null };
  billing: { mode: "test" | "live"; activeSubs: SuppressedCount };
  marketing: BotDigestMarketing;
};

export function suppressCount(n: number | null | undefined): SuppressedCount {
  const v = Number.isFinite(n) ? Math.max(0, Math.floor(Number(n))) : 0;
  return v >= 1 && v <= 4 ? "<5" : v;
}

/**
 * Rate is only published for cohorts ≥20 where both the activated and the
 * not-activated group are 0 or ≥5; rounded to 0.05 (L-61 M2).
 */
export function suppressedRate(
  numerator: number,
  denominator: number,
): number | null {
  if (!Number.isFinite(denominator) || !Number.isFinite(numerator)) return null;
  if (denominator < 20 || numerator < 0 || numerator > denominator) return null;
  const k = numerator;
  const r = denominator - numerator;
  if ((k > 0 && k < 5) || (r > 0 && r < 5)) return null;
  return Math.round((k / denominator) * 20) / 20;
}

/** Fixed attention kind; never passes an id through (L-61 M1). */
export function attentionKind(value: unknown): BotDigestAttentionKind {
  const s = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (s.startsWith("job-")) return "jobs";
  if (s.startsWith("tile-")) return "tiles";
  return (BOT_DIGEST_ATTENTION_KINDS as readonly string[]).includes(s)
    ? (s as BotDigestAttentionKind)
    : "other";
}

/** Age bucket of the oldest open ticket; null when 1–4 are open (L-61 M3). */
export function oldestOpenBucket(
  now: Date,
  oldest: Date | null,
  openTotal: number,
): BotDigestOldestOpen | null {
  if (!oldest || !Number.isFinite(openTotal) || openTotal < 5) return null;
  const hours = (now.getTime() - oldest.getTime()) / 3_600_000;
  if (hours < 24) return "<24h";
  if (hours <= 72) return "1-3d";
  return ">3d";
}

const SHA = /^[0-9a-f]{7,40}$/i;
const RELEASE = /^[0-9A-Za-z.+-]{1,40}$/;

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function toStatus(v: unknown): BotDigestStatus {
  return pick(v, ["ok", "warn", "error", "unknown"] as const, "unknown");
}

export function toSeverity(v: unknown): BotDigestSeverity {
  return pick(v, ["ok", "warn", "error"] as const, "warn");
}

export function safeSha(v: unknown): string | null {
  return typeof v === "string" && SHA.test(v) ? v.toLowerCase() : null;
}

export function safeRelease(v: unknown): string | null {
  return typeof v === "string" && RELEASE.test(v) ? v : null;
}

export function safeEnv(v: unknown): string | null {
  return typeof v === "string" &&
    ["production", "preview", "development"].includes(v)
    ? v
    : null;
}

export function billingModeFromKey(key: string | undefined): "test" | "live" {
  return key?.startsWith("sk_live_") || key?.startsWith("rk_live_")
    ? "live"
    : "test";
}

/** Raw inputs gathered server-side; mapped through the allow-list only. */
export type BotDigestRawInput = {
  now: Date;
  deploy: { sha?: unknown; env?: unknown; release?: unknown };
  platform: {
    status?: unknown;
    db?: unknown;
    migrationsOk?: unknown;
    envOk?: unknown;
  } | null;
  attention: { id?: unknown; severity?: unknown }[];
  funnel: {
    cohortDays: number;
    cohortTotal: number;
    onboardingCompleted: number;
    fullyActivated: number;
    /** Rolling 7-day signup counts. Mapped to a suppressed rate only. */
    firstNetWorth7d?: { signUps: number; reached: number } | null;
    /** Same shape as firstNetWorth7d. Mapped to a suppressed rate only. */
    firstSession7d?: { signUps: number; reached: number } | null;
  } | null;
  activation7: { cohortTotal: number; fullyActivated: number } | null;
  activation30: { cohortTotal: number; fullyActivated: number } | null;
  support: {
    contactOpen: number;
    feedbackOpen: number;
    oldestOpenAt: Date | null;
    ticketsDue?: number;
    ticketsOpen?: number;
    ticketsUrgent?: number;
    ticketsPrivacy?: number;
    ticketsOldestAt?: Date | null;
    contractsPendingReview?: number | null;
    contractsSlaOverdue?: number | null;
    contractsRefundDue?: number | null;
  } | null;
  ai: { messages: number; costEur: number | null } | null;
  billing: { stripeKey: string | undefined; activeSubs: number };
  marketing?: {
    truth?: {
      subscriptionsEnabled?: boolean;
      trialDays?: number;
      liveBankSyncPublic?: boolean;
      btcPayPublic?: boolean;
      soloDisplayEn?: string | null;
      soloDisplayDe?: string | null;
      familyDisplayEn?: string | null;
      familyDisplayDe?: string | null;
      activeCampaignSlugs?: readonly string[] | null;
    } | null;
    attribution28d?: {
      bySource?: readonly {
        key: string;
        signUps: number;
        firstImports: number;
      }[];
      byCampaign?: readonly {
        key: string;
        signUps: number;
        firstImports: number;
      }[];
    } | null;
    topHelpPages28d?: readonly { value: string; count: number }[] | null;
  } | null;
};

/** Like suppressCount, but a count that could not be read stays null. */
function knownCount(n: number | null | undefined): SuppressedCount | null {
  return n == null ? null : suppressCount(n);
}

const SAFE_DIGEST_SLUG = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const SAFE_DIGEST_HELP_PATH = /^\/help\/[a-z0-9][a-z0-9-]{0,79}$/;

function safeDigestSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.includes("@")) return null;
  return SAFE_DIGEST_SLUG.test(cleaned) ? cleaned : null;
}

function safePublicPrice(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || trimmed.includes("@")) return null;
  return isUsablePublicDisplayPrice(trimmed) ? trimmed : null;
}

function mapMarketingAttributionRows(
  rows:
    | readonly { key: string; signUps: number; firstImports: number }[]
    | undefined,
): BotDigestMarketingAttributionRow[] {
  if (!rows) return [];
  const merged = new Map<string, { signUps: number; firstImports: number }>();
  for (const row of rows) {
    const slug = safeDigestSlug(row.key);
    if (!slug) continue;
    const prev = merged.get(slug) ?? { signUps: 0, firstImports: 0 };
    const signUps = Number.isFinite(row.signUps)
      ? Math.max(0, Math.floor(row.signUps))
      : 0;
    const firstImports = Number.isFinite(row.firstImports)
      ? Math.max(0, Math.floor(row.firstImports))
      : 0;
    merged.set(slug, {
      signUps: prev.signUps + signUps,
      firstImports: prev.firstImports + firstImports,
    });
  }
  return [...merged.entries()]
    .filter(([, counts]) => counts.signUps > 0)
    .sort(
      (a, b) =>
        b[1].signUps - a[1].signUps ||
        b[1].firstImports - a[1].firstImports ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, 10)
    .map(([slug, counts]) => ({
      slug,
      signUps: suppressCount(counts.signUps),
      firstImportRate: suppressedRate(counts.firstImports, counts.signUps),
    }));
}

function mapTopHelpSlugs(
  rows: readonly { value: string; count: number }[] | null | undefined,
): string[] {
  if (!rows) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!Number.isFinite(row.count) || row.count < 5) continue;
    const cleaned = row.value.trim().toLowerCase();
    if (!SAFE_DIGEST_HELP_PATH.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out;
}

function mapActiveCampaignSlugs(
  raw: readonly string[] | null | undefined,
): string[] | null {
  if (!raw) return null;
  const slugs = raw
    .map(safeDigestSlug)
    .filter((slug): slug is string => slug !== null);
  return [...new Set(slugs)].slice(0, 10);
}

function mapBotDigestMarketing(
  raw: BotDigestRawInput["marketing"],
): BotDigestMarketing {
  const truth = raw?.truth;
  const trialRaw = truth?.trialDays;
  const trialDays =
    typeof trialRaw === "number" && Number.isFinite(trialRaw) && trialRaw >= 0
      ? Math.min(365, Math.floor(trialRaw))
      : null;

  return {
    truth: truth
      ? {
          subscriptionsEnabled: truth.subscriptionsEnabled === true,
          trialDays,
          liveBankSyncPublic: truth.liveBankSyncPublic === true,
          btcPayPublic: truth.btcPayPublic === true,
          soloDisplayEn: safePublicPrice(truth.soloDisplayEn),
          soloDisplayDe: safePublicPrice(truth.soloDisplayDe),
          familyDisplayEn: safePublicPrice(truth.familyDisplayEn),
          familyDisplayDe: safePublicPrice(truth.familyDisplayDe),
          activeCampaignSlugs: mapActiveCampaignSlugs(
            truth.activeCampaignSlugs,
          ),
        }
      : null,
    attribution28d: {
      bySource: mapMarketingAttributionRows(raw?.attribution28d?.bySource),
      byCampaign: mapMarketingAttributionRows(raw?.attribution28d?.byCampaign),
    },
    topHelpSlugs28d: mapTopHelpSlugs(raw?.topHelpPages28d),
  };
}

export function mapBotDigest(input: BotDigestRawInput): BotDigestV1 {
  const attentionMap = new Map<
    BotDigestAttentionKind,
    { severity: BotDigestSeverity; n: number }
  >();
  const rank = { ok: 0, warn: 1, error: 2 } as const;
  for (const item of input.attention) {
    const kind = attentionKind(item.id);
    const severity = toSeverity(item.severity);
    const prev = attentionMap.get(kind);
    attentionMap.set(kind, {
      severity:
        prev && rank[prev.severity] > rank[severity] ? prev.severity : severity,
      n: (prev?.n ?? 0) + 1,
    });
  }
  const oldest = input.support?.oldestOpenAt ?? null;
  const cost = input.ai?.costEur;
  return {
    version: 1,
    generatedAt: input.now.toISOString(),
    deploy: {
      sha: safeSha(input.deploy.sha),
      env: safeEnv(input.deploy.env),
      release: safeRelease(input.deploy.release),
    },
    platform: {
      status: toStatus(input.platform?.status),
      db: toStatus(input.platform?.db),
      migrationsOk:
        typeof input.platform?.migrationsOk === "boolean"
          ? input.platform.migrationsOk
          : null,
      envOk:
        typeof input.platform?.envOk === "boolean"
          ? input.platform.envOk
          : null,
    },
    attention: [...attentionMap.entries()].map(([kind, v]) => ({
      kind,
      severity: v.severity,
      count: suppressCount(v.n),
    })),
    funnel: {
      cohortDays: input.funnel?.cohortDays ?? 0,
      onboardingRate: input.funnel
        ? suppressedRate(
            input.funnel.onboardingCompleted,
            input.funnel.cohortTotal,
          )
        : null,
      activationRate: input.funnel
        ? suppressedRate(input.funnel.fullyActivated, input.funnel.cohortTotal)
        : null,
      firstNetWorthRate: input.funnel?.firstNetWorth7d
        ? suppressedRate(
            input.funnel.firstNetWorth7d.reached,
            input.funnel.firstNetWorth7d.signUps,
          )
        : null,
      firstSessionRealBookRate: input.funnel?.firstSession7d
        ? suppressedRate(
            input.funnel.firstSession7d.reached,
            input.funnel.firstSession7d.signUps,
          )
        : null,
      // Per-stage steps dropped in v1 (L-61 M4: differencing reveals 1 user).
    },
    activation: {
      d7: input.activation7
        ? suppressedRate(
            input.activation7.fullyActivated,
            input.activation7.cohortTotal,
          )
        : null,
      d30: input.activation30
        ? suppressedRate(
            input.activation30.fullyActivated,
            input.activation30.cohortTotal,
          )
        : null,
    },
    support: {
      contactOpen: suppressCount(input.support?.contactOpen),
      feedbackOpen: suppressCount(input.support?.feedbackOpen),
      oldestOpenHours: oldestOpenBucket(
        input.now,
        oldest,
        (input.support?.contactOpen ?? 0) + (input.support?.feedbackOpen ?? 0),
      ),
      ticketsDue: suppressCount(input.support?.ticketsDue),
      ticketsOpen: suppressCount(input.support?.ticketsOpen),
      ticketsUrgent: suppressCount(input.support?.ticketsUrgent),
      ticketsPrivacy: suppressCount(input.support?.ticketsPrivacy),
      ticketsOldest: oldestOpenBucket(
        input.now,
        input.support?.ticketsOldestAt ?? null,
        input.support?.ticketsOpen ?? 0,
      ),
      contractsPendingReview: knownCount(input.support?.contractsPendingReview),
      contractsSlaOverdue: knownCount(input.support?.contractsSlaOverdue),
      contractsRefundDue: knownCount(input.support?.contractsRefundDue),
    },
    ai: {
      requests7d: suppressCount(input.ai?.messages),
      costEur7d:
        typeof cost === "number" && Number.isFinite(cost)
          ? Math.round(cost * 100) / 100
          : null,
    },
    billing: {
      mode: billingModeFromKey(input.billing.stripeKey),
      activeSubs: suppressCount(input.billing.activeSubs),
    },
    marketing: mapBotDigestMarketing(input.marketing),
  };
}

/** Constant-time check of a bearer token against the stored sha256 hex. */
export function verifyBotDigestToken(
  authorization: string | null,
  expectedSha256Hex: string,
): boolean {
  const match = /^Bearer ([^\s]+)$/.exec(authorization?.trim() ?? "");
  if (!match) return false;
  const expectedHex = expectedSha256Hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expectedHex)) return false;
  const actual = createHash("sha256").update(match[1], "utf8").digest();
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Keyed rate-limit key for a client IP (HMAC-SHA256 with a server secret,
 * L-61 M5). Returns null when the secret is missing/short → caller fails closed.
 */
export function botDigestClientKey(
  ip: string | null,
  secret: string | undefined,
): string | null {
  const key = secret?.trim() ?? "";
  if (key.length < 32) return null;
  return createHmac("sha256", key)
    .update(`bot_digest:${ip ?? "unknown"}`)
    .digest("hex")
    .slice(0, 32);
}

const PRIVACY_KEY =
  /email|name|iban|userid|householdid|body|message|phone|address|token|ip$/i;

/**
 * Runtime leak guard: returns JSON paths of PII-like keys or
 * string values containing "@". Paths only, never the values.
 */
export function findBotDigestPrivacyLeaks(value: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (typeof v === "string") {
      if (v.includes("@")) out.push(path);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, `${path}[${i}]`);
      });
      return;
    }
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        const sub = `${path}.${k}`;
        if (PRIVACY_KEY.test(k)) out.push(sub);
        walk(x, sub);
      }
    }
  };
  walk(value, "$");
  return out;
}
