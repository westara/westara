/** Client-safe Ops Cockpit shapes and pure builders — monitoring only. */

import type { OpsImportStatsSnapshot } from "@/lib/ops/import-stats-shared";
import type { OpsLiveConnectEffective } from "@/lib/ops/live-connect-ops-shared";
import {
  buildEarlyAccessAttentionItems,
  type OpsCockpitEarlyAccessPulse,
} from "@/lib/ops/ops-early-access-pulse-shared";
import type {
  OpsHealthStatus,
  OpsPlatformHealthReport,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";
import {
  formatOpenBankingPlatformDetail,
  formatOpsLastSuccessSuffix,
  openBankingPlatformStatus,
} from "@/lib/ops/platform-health-shared";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";
import { xaiBillingToOpsHealthStatus } from "@/lib/ops/xai-billing-shared";

export type { OpsImportStatsSnapshot };

export type OpsCockpitStackTileId =
  | "database"
  | "auth"
  | "prices"
  | "merchant-logos"
  | "jobs"
  | "ai"
  | "banking"
  | "btc-watch"
  | "etoro-connect"
  | "payment-infra"
  | "import"
  | "errors"
  | "billing"
  | "legal";

/** Auth flags — Cockpit kill switches + `/ops/auth` editor. */
export type OpsCockpitAuthControls = {
  turnstile: {
    enforced: boolean;
    configured: boolean;
    envHardOff: boolean;
  };
  registration: {
    open: boolean;
    envHardOff: boolean;
  };
  social: {
    envHardOff: boolean;
    saas: boolean;
    googleEnabled: boolean;
    appleEnabled: boolean;
    googleSecrets: boolean;
    appleSecrets: boolean;
    preview: boolean;
  };
};

export type OpsCockpitStackTile = {
  id: OpsCockpitStackTileId;
  label: string;
  status: OpsHealthStatus;
  detail: string;
  /**
   * Domain page to open. Null = self-contained on Cockpit (not a link).
   */
  href: string | null;
  /** Sidebar count. Present on Merchant marks when the open queue was read. */
  count?: number;
  /** Present on the Auth tile only. */
  auth?: OpsCockpitAuthControls;
};

export type OpsCockpitAttentionItem = {
  id: string;
  severity: OpsHealthStatus;
  title: string;
  detail: string;
  href: string;
  cta: string;
};

export type OpsCockpitTenantPulse = {
  householdCount: number;
  /** Households owned by e2e-/vitest- @example.com fixtures (not real captains). */
  fixtureHouseholdCount: number;
  /** householdCount − fixtureHouseholdCount. */
  realHouseholdCount: number;
  byPlan: { planId: string; count: number }[];
  byBillingMode: { mode: string; count: number }[];
  /**
   * Households whose owner has null onboardingCompletedAt (excludes fixture owners).
   * Same definition as early-access pulse — comparable to realHouseholdCount.
   */
  onboardingIncomplete: number;
};

export type OpsCockpitFeedbackPulse = {
  newCount: number;
  triagedCount: number;
  totalOpen: number;
  /** New rows from the public website contact form. */
  contactNew: number;
};

export type OpsCockpitBillingPulse = {
  stripeConfigured: boolean;
  subscriptionsEnabled: boolean;
  webhookSecretConfigured: boolean;
  lastWebhookProcessedAt: string | null;
  /** BTCPay / Bitcoin rail readiness. */
  btcpayConfigured: boolean;
  btcpayWebhookConfigured: boolean;
  btcpayReady: boolean;
  stripeReady: boolean;
  status: OpsHealthStatus;
  detail: string;
};

export type { OpsCockpitEarlyAccessPulse };

export type OpsCockpitShortcut = {
  href: string;
  label: string;
  description: string;
};

export type OpsCockpitSections = {
  platform: boolean;
  tenants: boolean;
  feedback: boolean;
  billing: boolean;
  ai: boolean;
  audit: boolean;
  staff: boolean;
};

export type OpsCockpitReconciliationSnapshot = {
  lastRunAt: string | null;
  usersScanned: number;
  mismatchesFound: number;
  healed: number;
};

export type OpsCockpitReport = {
  generatedAt: string;
  /** Short git commit of this deploy. */
  version: string | null;
  /** Public product version (`0.9.0-beta.1`). */
  release: string;
  overallStatus: OpsHealthStatus;
  overallLabel: string;
  overallSummary: string;
  sections: OpsCockpitSections;
  stack: OpsCockpitStackTile[] | null;
  jobs: OpsPlatformJobStatus[] | null;
  attention: OpsCockpitAttentionItem[];
  tenants: OpsCockpitTenantPulse | null;
  feedback: OpsCockpitFeedbackPulse | null;
  billing: OpsCockpitBillingPulse | null;
  /** Early-access funnel counts — null when neither tenants nor billing section. */
  earlyAccess: OpsCockpitEarlyAccessPulse | null;
  /**
   * Fleet reconcile last-run — shown under Jobs (not a stack tile).
   * Null without platform:health.
   */
  reconciliation: OpsCockpitReconciliationSnapshot | null;
  /**
   * Portfolio import_jobs + bank file activity (7d).
   * Null without platform:health.
   */
  importHealth: OpsImportStatsSnapshot | null;
  /**
   * Live-connect catalog (AIS + broker). Null without platform:health.
   * Off / not registered stay quiet — radar stays on Open Banking / eToro tiles.
   */
  connectors: OpsLiveConnectEffective[] | null;
};

export function sectionsFromPermissions(
  permissions: Iterable<OpsPermission>,
): OpsCockpitSections {
  const set = new Set(permissions);
  return {
    platform: set.has("platform:health"),
    tenants: set.has("tenant:search"),
    feedback: set.has("feedback:view"),
    billing: set.has("billing:comped"),
    ai: set.has("platform:ai_usage"),
    audit: set.has("audit:view"),
    staff: set.has("staff:manage"),
  };
}

export function overallStatusLabel(status: OpsHealthStatus): string {
  if (status === "ok") return "All systems normal";
  if (status === "warn") return "Attention needed";
  return "Critical";
}

export function overallStatusSummary(input: {
  status: OpsHealthStatus;
  attention: readonly OpsCockpitAttentionItem[];
  hasPlatform: boolean;
}): string {
  if (!input.hasPlatform && input.attention.length === 0) {
    return "Work queues and tenant tools — open a section to act.";
  }
  if (input.status === "ok") {
    return "Stack and jobs are healthy. Drill down only when you need detail.";
  }
  const top = input.attention
    .filter((item) => item.severity !== "ok")
    .slice(0, 2)
    .map((item) => item.title);
  if (top.length === 0) {
    return "Something needs a closer look in the sections below.";
  }
  return top.join(" · ");
}

function worstStatus(statuses: readonly OpsHealthStatus[]): OpsHealthStatus {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("warn")) return "warn";
  return "ok";
}

export function jobsAggregateStatus(
  jobs: readonly OpsPlatformJobStatus[],
): OpsHealthStatus {
  return worstStatus(jobs.map((job) => job.status));
}

export function jobsAggregateDetail(
  jobs: readonly OpsPlatformJobStatus[],
): string {
  const failed = jobs.filter(
    (job) => job.status === "error" || job.lastRunOutcome === "failure",
  );
  if (failed.length > 0) {
    return `${failed.length} job${failed.length === 1 ? "" : "s"} need attention`;
  }
  const awaiting = jobs.filter((job) => !job.recorded).length;
  if (awaiting > 0) {
    return `${jobs.length - awaiting} recorded · ${awaiting} not recorded`;
  }
  const warn = jobs.filter((job) => job.status === "warn");
  if (warn.length > 0) {
    return `${warn.length} job${warn.length === 1 ? "" : "s"} stale or quiet`;
  }
  const skipped = jobs.filter((job) => job.lastSkipped).length;
  if (skipped > 0) {
    return `${jobs.length} recorded · ${skipped} skipped (healthy)`;
  }
  return `${jobs.length} recorded last succeeded`;
}

export type OpsCockpitSentryTileInput = {
  status: OpsHealthStatus;
  detail: string;
};

/** Logo.dev posture — secret flag and cache counts, no domains. */
export type OpsCockpitMerchantLogoTileInput = {
  status: OpsHealthStatus;
  detail: string;
  /** Open pin-queue names. Null when unread. Does not change tile status. */
  openCount?: number | null;
};

/** Payment / Start9 infra tile input (BTCPay, StartTunnel, Electrs). */
export type OpsCockpitPaymentInfraTileInput = {
  status: OpsHealthStatus;
  detail: string;
};

export function buildStackTiles(input: {
  report: OpsPlatformHealthReport;
  billing?: OpsCockpitBillingPulse | null;
  /** Sentry posture from env (+ optional Issues API). Defaults to warn when omitted. */
  sentry?: OpsCockpitSentryTileInput | null;
  /** Portfolio + bank file import health (7d). */
  importHealth?: OpsImportStatsSnapshot | null;
  /** Live payment infra probes (BTCPay / StartTunnel / Electrs). */
  paymentInfra?: OpsCockpitPaymentInfraTileInput | null;
  /** Logo.dev secret + merchant-mark cache. Defaults to warn when omitted. */
  merchantLogos?: OpsCockpitMerchantLogoTileInput | null;
}): OpsCockpitStackTile[] {
  const { report, billing } = input;
  const jobsStatus = jobsAggregateStatus(report.jobs);
  const aiStatus = report.xaiBilling
    ? xaiBillingToOpsHealthStatus(report.xaiBilling.status)
    : report.xai.xaiApiKeyConfigured
      ? "ok"
      : "warn";
  const bankingStatus = report.openBanking
    ? openBankingPlatformStatus(report.openBanking)
    : "warn";
  const sentryTile: OpsCockpitSentryTileInput = input.sentry ?? {
    status: "warn",
    detail: "Sentry posture not loaded",
  };
  const logoTile: OpsCockpitMerchantLogoTileInput = input.merchantLogos ?? {
    status: "warn",
    detail: "Logo.dev posture not loaded",
  };
  const importTile = input.importHealth
    ? {
        status: input.importHealth.status,
        detail: input.importHealth.detail,
      }
    : {
        status: "ok" as const,
        detail: "Import health not loaded",
      };

  const tiles: OpsCockpitStackTile[] = [
    {
      id: "database",
      label: "Database",
      status: databaseTileStatus(report),
      detail: formatDatabaseTileDetail(report),
      href: "/ops/neon",
    },
    {
      id: "auth",
      label: "Auth",
      status: report.auth.status,
      detail: report.auth.detail,
      href: "/ops/auth",
      auth: {
        turnstile: {
          enforced: report.auth.turnstileEnforced,
          configured: report.auth.turnstileConfigured,
          envHardOff: report.auth.turnstileEnvHardOff,
        },
        registration: {
          open: report.auth.registrationOpen,
          envHardOff: report.auth.registrationEnvHardOff,
        },
        social: {
          envHardOff: report.auth.socialEnvHardOff,
          saas: report.auth.socialSaas,
          googleEnabled: report.auth.googleEnabled,
          appleEnabled: report.auth.appleEnabled,
          googleSecrets: report.auth.googleSecretsPresent,
          appleSecrets: report.auth.appleSecretsPresent,
          preview: report.auth.vercelPreview,
        },
      },
    },
    {
      id: "prices",
      label: "Market data",
      status: marketDataTileStatus(report),
      detail: formatMarketDataTileDetail(report),
      href: "/ops/market-data",
    },
    {
      id: "merchant-logos",
      label: "Merchant marks",
      status: logoTile.status,
      detail: logoTile.detail,
      href: "/ops/logos",
      ...(typeof logoTile.openCount === "number"
        ? { count: logoTile.openCount }
        : {}),
    },
    {
      id: "jobs",
      label: "Jobs",
      status: jobsStatus,
      detail: jobsAggregateDetail(report.jobs),
      href: "/ops#jobs",
    },
    {
      id: "import",
      label: "Import",
      status: importTile.status,
      detail: importTile.detail,
      href: "/ops#import",
    },
    {
      id: "ai",
      label: "AI / xAI",
      status: aiStatus,
      detail: formatAiTileDetail(report),
      href: "/ops/ai",
    },
    {
      id: "banking",
      label: "Open Banking",
      status: bankingStatus,
      detail: report.openBanking
        ? formatOpenBankingPlatformDetail(report.openBanking)
        : "Not reported",
      href: "/ops/connect",
    },
    {
      id: "btc-watch",
      label: "BTC Indexer",
      status: report.btcWatch?.status ?? "ok",
      detail: formatBtcWatchStackDetail(report.btcWatch),
      href: "/ops/btc",
    },
    {
      id: "etoro-connect",
      label: "eToro",
      status: report.etoroConnect?.status ?? "ok",
      detail: formatEtoroConnectStackDetail(report.etoroConnect),
      href: "/ops/connect?tab=brokers",
    },
    {
      id: "errors",
      label: "Sentry",
      status: sentryTile.status,
      detail: sentryTile.detail,
      href: "/ops/sentry",
    },
    {
      id: "legal",
      label: "Legal",
      status: report.legal.status,
      detail: report.legal.detail,
      href: "/ops/legal",
    },
  ];

  // Stripe/BTCPay config readiness folds into Payment infra (one tile).
  if (input.paymentInfra || billing) {
    const probeStatus = input.paymentInfra?.status ?? "ok";
    const probeDetail = input.paymentInfra?.detail ?? "Probes not loaded";
    const railsStatus = billing?.status ?? "ok";
    const railsDetail = billing?.detail ?? null;
    const status = worstStatus([probeStatus, railsStatus]);
    let detail = probeDetail;
    if (billing && railsStatus !== "ok") {
      detail =
        input.paymentInfra && probeStatus !== "ok"
          ? `${probeDetail} · ${railsDetail}`
          : (railsDetail ?? probeDetail);
    } else if (
      billing &&
      railsStatus === "ok" &&
      input.paymentInfra &&
      probeStatus === "ok" &&
      railsDetail &&
      railsDetail !== "Rails ready"
    ) {
      // Standby / partial readiness still useful when hosts are up.
      detail = `${probeDetail} · ${railsDetail}`;
    } else if (!input.paymentInfra && railsDetail) {
      detail = railsDetail;
    }
    tiles.push({
      id: "payment-infra",
      label: "Payment infra",
      status,
      detail,
      href: resolvePaymentInfraTileHref({
        hasProbes: Boolean(input.paymentInfra),
        probeStatus,
        hasRails: Boolean(billing),
        railsStatus,
      }),
    });
  }

  return tiles;
}

/**
 * Deep-link Payment infra tile to the tab that needs attention.
 * Probes bad + rails ok → Bitcoin; rails bad + probes ok → Stripe; else default.
 */
export function resolvePaymentInfraTileHref(input: {
  hasProbes: boolean;
  probeStatus: OpsHealthStatus;
  hasRails: boolean;
  railsStatus: OpsHealthStatus;
}): string {
  const probesBad = input.hasProbes && input.probeStatus !== "ok";
  const railsBad = input.hasRails && input.railsStatus !== "ok";
  if (probesBad && !railsBad) return "/ops/infra?tab=bitcoin";
  if (railsBad && !probesBad) return "/ops/infra";
  return "/ops/infra";
}

/** DB + migrations/schema/env — cache staleness stays on Market data tile. */
export function databaseTileStatus(
  report: Pick<
    OpsPlatformHealthReport,
    "db" | "migrationsOk" | "schemaOk" | "envOk"
  >,
): OpsHealthStatus {
  return worstStatus([
    report.db,
    report.migrationsOk && report.schemaOk && report.envOk ? "ok" : "error",
  ]);
}

/** Cockpit eToro tile: posture detail + last history sync. */
export function formatEtoroConnectStackDetail(
  etoro:
    | {
        detail: string;
        lastSyncedAt?: string | null;
      }
    | null
    | undefined,
): string {
  if (!etoro) return "Not reported";
  return `${etoro.detail}${formatOpsLastSuccessSuffix(etoro.lastSyncedAt ?? null)}`;
}

/** Cockpit BTC tile: posture detail + last full success (field, not duplicated in detail). */
export function formatBtcWatchStackDetail(
  btc:
    | {
        detail: string;
        lastSuccessAt?: string | null;
      }
    | null
    | undefined,
): string {
  if (!btc) return "Not reported";
  return `${btc.detail}${formatOpsLastSuccessSuffix(btc.lastSuccessAt ?? null)}`;
}

/** Concise Database stack line (replaces former Infra strip). */
export function formatDatabaseTileDetail(
  report: Pick<
    OpsPlatformHealthReport,
    | "db"
    | "migrationsOk"
    | "schemaOk"
    | "envOk"
    | "databaseRole"
    | "priceCacheAgeMinutes"
    | "priceCacheStale"
  >,
): string {
  const parts: string[] = [
    report.db === "ok" ? "Connected" : "Unreachable",
    report.migrationsOk ? "migrations ok" : "migrations pending",
    report.schemaOk ? "schema ok" : "schema drift",
    report.envOk ? "env ok" : "env issues",
  ];
  if (report.databaseRole) {
    parts.push(`role ${report.databaseRole}`);
  }
  if (report.priceCacheAgeMinutes != null) {
    parts.push(
      report.priceCacheStale
        ? `cache stale ${report.priceCacheAgeMinutes}m`
        : `cache ${report.priceCacheAgeMinutes}m`,
    );
  }
  return parts.join(" · ");
}

function marketDataTileStatus(
  report: OpsPlatformHealthReport,
): OpsHealthStatus {
  if (report.marketData.readiness === "not_provisioned") return "error";
  if (report.marketData.readiness === "partial") return "warn";
  if (report.priceCacheStale || report.priceCacheAgeMinutes == null) {
    return "warn";
  }
  // Yahoo free path is OK, but surface amber when no paid equity key in SaaS prod.
  if (!report.marketData.paidEquityConfigured) return "warn";
  return "ok";
}

function formatMarketDataTileDetail(report: OpsPlatformHealthReport): string {
  const md = report.marketData;
  const ready =
    md.readiness === "live"
      ? md.paidEquityConfigured
        ? "Providers live"
        : "Yahoo free path"
      : md.readiness === "partial"
        ? "Partial providers"
        : "No equity provider";
  const fundamentals = md.fundamentalsReady
    ? md.roicConfigured
      ? "fundamentals (ROIC)"
      : "fundamentals (Finnhub)"
    : "fundamentals off";
  const sources = md.cacheSourcesSummary ? ` · ${md.cacheSourcesSummary}` : "";
  if (report.priceCacheAgeMinutes != null) {
    const age = report.priceCacheStale
      ? `cache stale ${report.priceCacheAgeMinutes}m`
      : `cache ${report.priceCacheAgeMinutes}m`;
    return `${ready} · ${age} · ${fundamentals}${sources}`;
  }
  return `${ready} · no cache yet · ${fundamentals}${sources}`;
}

function formatAiTileDetail(report: OpsPlatformHealthReport): string {
  const billing = report.xaiBilling;
  const routingTag = report.xai.modelRoutingHasOverrides
    ? " · Ops routing"
    : "";
  if (billing?.statusMessage) {
    const short =
      billing.statusMessage.length > 64
        ? `${billing.statusMessage.slice(0, 61)}…`
        : billing.statusMessage;
    return `${short}${routingTag}`;
  }
  if (report.xai.platformReadiness === "live_included") {
    return `Included live · ${report.xai.xaiModelDefault}${routingTag}`;
  }
  if (report.xai.platformReadiness === "misconfigured") {
    return "Flag on · inference key missing";
  }
  if (report.xai.platformReadiness === "byok_only") {
    return `BYOK-only · ${report.xai.xaiModelDefault}${routingTag}`;
  }
  if (!report.xai.xaiApiKeyConfigured) return "Inference key missing";
  return `Grok flag ${report.xai.platformGrokEnabled ? "on" : "off"} · ${report.xai.xaiModelDefault}${routingTag}`;
}

export function buildBillingPulse(input: {
  stripeConfigured: boolean;
  subscriptionsEnabled: boolean;
  webhookSecretConfigured: boolean;
  lastWebhookProcessedAt: string | null;
  btcpayConfigured?: boolean;
  btcpayWebhookConfigured?: boolean;
  btcpayAmountsConfigured?: boolean;
  lastBtcpayWebhookProcessedAt?: string | null;
}): OpsCockpitBillingPulse {
  const btcpayConfigured = input.btcpayConfigured ?? false;
  const btcpayWebhookConfigured = input.btcpayWebhookConfigured ?? false;
  const btcpayAmountsConfigured = input.btcpayAmountsConfigured ?? false;
  const stripeReady = input.stripeConfigured && input.webhookSecretConfigured;
  const btcpayReady =
    btcpayConfigured && btcpayWebhookConfigured && btcpayAmountsConfigured;

  let status: OpsHealthStatus = "ok";
  let detail = "Rails ready";

  if (!input.subscriptionsEnabled) {
    status = "ok";
    if (stripeReady || btcpayReady) {
      const rails = [
        stripeReady ? "Card" : null,
        btcpayReady ? "Bitcoin" : null,
      ]
        .filter(Boolean)
        .join(" + ");
      detail = `${rails || "Rails"} set · subscriptions standby`;
    } else {
      detail = "Subscriptions standby";
    }
  } else if (!stripeReady && !btcpayReady) {
    status = "warn";
    detail = "No payment rail ready";
  } else {
    const rails = [stripeReady ? "Card" : null, btcpayReady ? "Bitcoin" : null]
      .filter(Boolean)
      .join(" + ");
    const anyWebhook =
      Boolean(input.lastWebhookProcessedAt) ||
      Boolean(input.lastBtcpayWebhookProcessedAt);
    detail = anyWebhook
      ? `${rails} ready · webhooks flowing`
      : `${rails} ready · no webhook yet`;
    // Partial: only one rail when both partially configured is still ok.
    if (
      (input.stripeConfigured && !input.webhookSecretConfigured) ||
      (btcpayConfigured && !btcpayWebhookConfigured)
    ) {
      status = "warn";
      detail = `${rails} · webhook secret incomplete`;
    }
  }

  return {
    stripeConfigured: input.stripeConfigured,
    subscriptionsEnabled: input.subscriptionsEnabled,
    webhookSecretConfigured: input.webhookSecretConfigured,
    lastWebhookProcessedAt: input.lastWebhookProcessedAt,
    btcpayConfigured,
    btcpayWebhookConfigured,
    btcpayReady,
    stripeReady,
    status,
    detail,
  };
}

function attentionCtaForTile(
  id: OpsCockpitStackTileId,
  href: string | null,
): string {
  switch (id) {
    case "ai":
      return "Open AI";
    case "billing":
      // Legacy tile id (folded into payment-infra); keep for attention history.
      return "Open payment infra";
    case "prices":
      return "Open market data";
    case "merchant-logos":
      return "Open Merchant marks";
    case "btc-watch":
      return "Open BTC Indexer";
    case "etoro-connect":
      return "Open Brokers";
    case "payment-infra":
      return "Open payment infra";
    case "legal":
      return "Open legal";
    case "errors":
      return "Open Sentry";
    case "jobs":
      return "View jobs";
    case "import":
      return "View import";
    case "database":
      return "Open Database";
    case "auth":
      return href ? "Open" : "See stack";
    case "banking":
      return "Open Banks";
    default:
      return href ? "Open" : "See stack";
  }
}

export function buildAttentionItems(input: {
  stack: readonly OpsCockpitStackTile[] | null;
  jobs: readonly OpsPlatformJobStatus[] | null;
  feedback: OpsCockpitFeedbackPulse | null;
  earlyAccess?: OpsCockpitEarlyAccessPulse | null;
}): OpsCockpitAttentionItem[] {
  const items: OpsCockpitAttentionItem[] = [];

  if (input.stack) {
    for (const tile of input.stack) {
      if (tile.status === "ok") continue;
      // Jobs expanded separately below for specificity.
      if (tile.id === "jobs") continue;
      items.push({
        id: `tile-${tile.id}`,
        severity: tile.status,
        title: tile.label,
        detail: tile.detail,
        href: tile.href ?? "/ops",
        cta: attentionCtaForTile(tile.id, tile.href),
      });
    }
  }

  if (input.jobs) {
    for (const job of input.jobs) {
      if (job.status === "ok" && job.lastRunOutcome !== "failure") continue;
      items.push({
        id: `job-${job.jobId}`,
        severity: job.lastRunOutcome === "failure" ? "error" : job.status,
        title: job.label,
        detail: job.detail || "Needs review",
        href: "/ops#jobs",
        cta: "View jobs",
      });
    }
  }

  if (input.feedback && input.feedback.newCount > 0) {
    items.push({
      id: "feedback-new",
      severity: "warn",
      title: "Feedback inbox",
      detail: `${input.feedback.newCount} new · ${input.feedback.totalOpen} open`,
      href: "/ops/feedback?status=new",
      cta: "Open inbox",
    });
  }

  if (input.feedback && input.feedback.contactNew > 0) {
    items.push({
      id: "contact-new",
      severity: "warn",
      title: "Website contact",
      detail: `${input.feedback.contactNew} new`,
      href: "/ops/feedback?source=website",
      cta: "Open contact",
    });
  }

  if (input.earlyAccess) {
    items.push(...buildEarlyAccessAttentionItems(input.earlyAccess));
  }

  const rank = (s: OpsHealthStatus) =>
    s === "error" ? 0 : s === "warn" ? 1 : 2;
  items.sort((a, b) => rank(a.severity) - rank(b.severity));

  // Prefer error/warn; allow more room so job fires don't hide stack issues.
  return items.slice(0, 12);
}

export function deriveCockpitOverallStatus(input: {
  stack: readonly OpsCockpitStackTile[] | null;
  attention: readonly OpsCockpitAttentionItem[];
}): OpsHealthStatus {
  const fromStack = input.stack
    ? worstStatus(input.stack.map((t) => t.status))
    : "ok";
  const fromAttention = worstStatus(
    input.attention.filter((a) => a.severity !== "ok").map((a) => a.severity),
  );
  return worstStatus([fromStack, fromAttention]);
}

export function buildCockpitShortcuts(
  sections: OpsCockpitSections,
): OpsCockpitShortcut[] {
  const shortcuts: OpsCockpitShortcut[] = [];
  if (sections.tenants) {
    shortcuts.push({
      href: "/ops/search",
      label: "Tenants",
      description: "Search households",
    });
  }
  if (sections.feedback) {
    shortcuts.push({
      href: "/ops/feedback",
      label: "Feedback",
      description: "Triage inbox",
    });
  }
  if (sections.billing) {
    shortcuts.push({
      href: "/ops/marketing",
      label: "Live",
      description: "What’s live & GTM",
    });
    shortcuts.push({
      href: "/ops/billing",
      label: "Grants",
      description: "Comped & test tenants",
    });
  }
  if (sections.ai) {
    shortcuts.push({
      href: "/ops/ai?tab=spend",
      label: "AI",
      description: "Spend & credits",
    });
  }
  if (sections.platform) {
    shortcuts.push({
      href: "/ops/auth",
      label: "Auth",
      description: "Registration, Turnstile, Google/Apple",
    });
    shortcuts.push({
      href: "/ops/market-data",
      label: "Market data",
      description: "Quotes & probe",
    });
    shortcuts.push({
      href: "/ops/logos",
      label: "Merchant marks",
      description: "Logo.dev keys and pin queue",
    });
    shortcuts.push({
      href: "/ops/btc",
      label: "BTC Indexer",
      description: "Platform Esplora + watch radar",
    });
    shortcuts.push({
      href: "/ops/connect",
      label: "Banks & brokers",
      description: "Open Banking and broker keys",
    });
    shortcuts.push({
      href: "/ops/infra",
      label: "Payment infra",
      description: "Stripe / Bitcoin rails",
    });
  }
  if (sections.audit) {
    shortcuts.push({
      href: "/ops/audit",
      label: "Audit",
      description: "Operator log",
    });
  }
  if (sections.staff) {
    shortcuts.push({
      href: "/ops/staff",
      label: "Staff",
      description: "Access control",
    });
  }
  return shortcuts;
}

/** True when every job is healthy (no warn/error/failure). */
export function jobsAreQuiet(
  jobs: readonly OpsPlatformJobStatus[] | null | undefined,
): boolean {
  if (!jobs || jobs.length === 0) return true;
  return jobs.every(
    (job) => job.status === "ok" && job.lastRunOutcome !== "failure",
  );
}

/** Sort non-ok stack tiles first so degraded systems read top-left. */
export function sortStackTilesForDisplay(
  tiles: readonly OpsCockpitStackTile[],
): OpsCockpitStackTile[] {
  const rank = (s: OpsHealthStatus) =>
    s === "error" ? 0 : s === "warn" ? 1 : 2;
  return [...tiles].sort((a, b) => {
    const byStatus = rank(a.status) - rank(b.status);
    if (byStatus !== 0) return byStatus;
    return 0;
  });
}

export function buildStackStatusCounts(tiles: readonly OpsCockpitStackTile[]): {
  ok: number;
  warn: number;
  error: number;
  total: number;
} {
  let ok = 0;
  let warn = 0;
  let error = 0;
  for (const tile of tiles) {
    if (tile.status === "ok") ok += 1;
    else if (tile.status === "warn") warn += 1;
    else error += 1;
  }
  return { ok, warn, error, total: tiles.length };
}

/** Freshness band for the cockpit check timestamp. */
export function cockpitFreshness(
  generatedAtIso: string,
  nowMs: number = Date.now(),
): "live" | "recent" | "stale" {
  const ageMs = nowMs - new Date(generatedAtIso).getTime();
  if (!Number.isFinite(ageMs) || ageMs < 0) return "live";
  if (ageMs < 2 * 60_000) return "live";
  if (ageMs < 15 * 60_000) return "recent";
  return "stale";
}
