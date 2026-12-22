import "server-only";

import { logger } from "@/lib/logger";
import {
  aggregateUsageTimeSeries,
  deriveXaiBillingHealth,
  maskXaiTeamId,
  normalizePrepaidCreditsCents,
  OPS_XAI_BILLING_CONSOLE_LINKS,
  type OpsXaiBalanceChange,
  type OpsXaiBillingReport,
  type OpsXaiInvoiceSummary,
  type OpsXaiUsageAnalytics,
  parseBalanceChangeOrigin,
  parseInvoiceStatus,
  parseUsdCentsVal,
  postpaidSpendRatio,
  prepaidRemainingFromLedger,
  XAI_USAGE_ANALYTICS_WINDOW_DAYS,
} from "@/lib/ops/xai-billing-shared";

const MANAGEMENT_API_BASE = "https://management-api.x.ai";
const FETCH_TIMEOUT_MS = 10_000;
const MAX_CHANGES = 8;
const MAX_INVOICES = 6;

/** Best-effort in-process cache (per serverless instance). */
const CACHE_TTL_MS = 60_000;
let cachedReport: { at: number; report: OpsXaiBillingReport } | null = null;

function getManagementKey(): string | null {
  const key = process.env.XAI_MANAGEMENT_KEY?.trim();
  return key || null;
}

function getTeamId(): string | null {
  const id = process.env.XAI_TEAM_ID?.trim();
  return id || null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function centsFromField(
  obj: Record<string, unknown> | null,
  key: string,
): number | null {
  if (!obj) return null;
  const raw = obj[key];
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const nested = raw as Record<string, unknown>;
    if ("val" in nested) return parseUsdCentsVal(nested.val as string | number);
  }
  return parseUsdCentsVal(raw as string | number | null | undefined);
}

async function managementRequest(
  path: string,
  managementKey: string,
  init?: { method?: "GET" | "POST"; body?: unknown },
): Promise<unknown> {
  const method = init?.method ?? "GET";
  const res = await fetch(`${MANAGEMENT_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${managementKey}`,
      Accept: "application/json",
      ...(init?.body != null
        ? { "Content-Type": "application/json" }
        : undefined),
    },
    body: init?.body != null ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const snippet = body.slice(0, 200);
    throw new Error(
      `Management API ${path} → ${res.status}${snippet ? `: ${snippet}` : ""}`,
    );
  }

  if (res.status === 204) return null;
  return res.json();
}

async function managementGet(
  path: string,
  managementKey: string,
): Promise<unknown> {
  return managementRequest(path, managementKey);
}

function formatUsageTime(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const h = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  const s = String(d.getUTCSeconds()).padStart(2, "0");
  return `${y}-${m}-${day} ${h}:${min}:${s}`;
}

/** Last N UTC days — Management API expects local-format timestamps + IANA tz. */
function buildUsageAnalyticsBody(windowDays: number): unknown {
  const end = new Date();
  // endTime is exclusive per docs — use tomorrow 00:00 UTC
  const endExclusive = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 1),
  );
  const start = new Date(endExclusive);
  start.setUTCDate(start.getUTCDate() - windowDays);

  return {
    analyticsRequest: {
      timeRange: {
        startTime: formatUsageTime(start),
        endTime: formatUsageTime(endExclusive),
        timezone: "Etc/UTC",
      },
      timeUnit: "TIME_UNIT_DAY",
      values: [{ name: "usd", aggregation: "AGGREGATION_SUM" }],
      groupBy: ["description"],
      filters: [],
    },
  };
}

function parseBalanceChanges(raw: unknown): {
  ledgerTotalCents: number | null;
  remainingCents: number | null;
  recentChanges: OpsXaiBalanceChange[];
} {
  const root = asRecord(raw);
  const totalCents = centsFromField(root, "total");
  const changesRaw = Array.isArray(root?.changes) ? root.changes : [];

  const recentChanges: OpsXaiBalanceChange[] = [];
  for (const item of changesRaw.slice(0, MAX_CHANGES)) {
    const row = asRecord(item);
    if (!row) continue;
    const amountCents = centsFromField(row, "amount");
    if (amountCents == null) continue;
    recentChanges.push({
      origin: parseBalanceChangeOrigin(
        typeof row.changeOrigin === "string" ? row.changeOrigin : null,
      ),
      amountCents,
      createTime:
        typeof row.createTime === "string"
          ? row.createTime
          : typeof row.createTs === "string"
            ? row.createTs
            : null,
      invoiceNumber:
        typeof row.invoiceNumber === "string" ? row.invoiceNumber : null,
      topupStatus: typeof row.topupStatus === "string" ? row.topupStatus : null,
    });
  }

  return {
    ledgerTotalCents: totalCents,
    remainingCents: prepaidRemainingFromLedger(totalCents),
    recentChanges,
  };
}

function parseSpendingLimits(
  raw: unknown,
): OpsXaiBillingReport["spendingLimits"] {
  const root = asRecord(raw);
  const limits = asRecord(root?.spendingLimits);
  if (!limits) {
    return {
      softLimitCents: null,
      hardLimitCents: null,
      effectiveLimitCents: null,
    };
  }

  return {
    softLimitCents: centsFromField(limits, "softSl"),
    hardLimitCents:
      centsFromField(limits, "effectiveHardSl") ??
      centsFromField(limits, "hardSlAuto") ??
      centsFromField(limits, "hardSlOverride"),
    effectiveLimitCents:
      centsFromField(limits, "effectiveSl") ?? centsFromField(limits, "softSl"),
  };
}

function parseCyclePreview(raw: unknown): OpsXaiBillingReport["cyclePreview"] {
  const root = asRecord(raw);
  const core = asRecord(root?.coreInvoice);
  const cycle = asRecord(root?.billingCycle);

  const amountBeforeVatCents = parseUsdCentsVal(
    core?.amountBeforeVat as string | number | undefined,
  );
  const amountAfterVatCents = parseUsdCentsVal(
    core?.amountAfterVat as string | number | undefined,
  );
  const prepaidCreditsRemainingCents = normalizePrepaidCreditsCents(
    centsFromField(core, "prepaidCredits") ??
      parseUsdCentsVal(core?.prepaidCredits as string | number | undefined),
  );
  const prepaidCreditsUsedCents = normalizePrepaidCreditsCents(
    centsFromField(core, "prepaidCreditsUsed") ??
      parseUsdCentsVal(core?.prepaidCreditsUsed as string | number | undefined),
  );
  const autoCreditsIssuedCents = parseUsdCentsVal(
    core?.autoCreditsIssued as string | number | undefined,
  );
  const defaultCreditsIssuedCents = parseUsdCentsVal(
    core?.defaultCreditsIssued as string | number | undefined,
  );
  const effectiveSpendingLimitCents = parseUsdCentsVal(
    root?.effectiveSpendingLimit as string | number | undefined,
  );

  const year =
    typeof cycle?.year === "number" && Number.isFinite(cycle.year)
      ? cycle.year
      : null;
  const month =
    typeof cycle?.month === "number" && Number.isFinite(cycle.month)
      ? cycle.month
      : null;

  return {
    year,
    month,
    amountBeforeVatCents,
    amountAfterVatCents,
    prepaidCreditsRemainingCents,
    prepaidCreditsUsedCents,
    autoCreditsIssuedCents,
    defaultCreditsIssuedCents,
    effectiveSpendingLimitCents,
    postpaidSpendRatio: postpaidSpendRatio(
      amountAfterVatCents,
      effectiveSpendingLimitCents,
    ),
  };
}

function parseInvoices(raw: unknown): OpsXaiInvoiceSummary[] {
  const root = asRecord(raw);
  const list = Array.isArray(root?.invoices) ? root.invoices : [];
  const out: OpsXaiInvoiceSummary[] = [];

  for (const item of list.slice(0, MAX_INVOICES)) {
    const row = asRecord(item);
    if (!row) continue;
    const monthly = asRecord(row.monthly);
    const cycle = asRecord(monthly?.billingCycle);
    const invoiceId =
      typeof row.invoiceId === "string" && row.invoiceId.trim()
        ? row.invoiceId.trim()
        : typeof row.invoiceNumber === "string"
          ? row.invoiceNumber
          : null;
    if (!invoiceId) continue;

    out.push({
      invoiceId,
      invoiceNumber:
        typeof row.invoiceNumber === "string" ? row.invoiceNumber : null,
      createTime: typeof row.createTime === "string" ? row.createTime : null,
      status: parseInvoiceStatus(
        typeof row.invoiceStatus === "string" ? row.invoiceStatus : null,
      ),
      totalCents: parseUsdCentsVal(row.total as string | number | undefined),
      billingCycleYear:
        typeof cycle?.year === "number" && Number.isFinite(cycle.year)
          ? cycle.year
          : null,
      billingCycleMonth:
        typeof cycle?.month === "number" && Number.isFinite(cycle.month)
          ? cycle.month
          : null,
    });
  }

  return out;
}

function emptyNotConfiguredReport(
  managementKeyConfigured: boolean,
  teamIdConfigured: boolean,
  teamIdMasked: string | null,
): OpsXaiBillingReport {
  const { status, statusMessage } = deriveXaiBillingHealth({
    managementKeyConfigured,
    teamIdConfigured,
    hadFatalError: false,
    partialErrors: [],
    prepaidRemainingCents: null,
    postpaidSpendRatio: null,
  });

  return {
    generatedAt: new Date().toISOString(),
    config: {
      managementKeyConfigured,
      teamIdConfigured,
      teamIdMasked,
    },
    status,
    statusMessage,
    prepaidRemainingCents: null,
    prepaid: null,
    spendingLimits: null,
    cyclePreview: null,
    invoices: [],
    usage: null,
    consoleLinks: OPS_XAI_BILLING_CONSOLE_LINKS,
    errors: [],
  };
}

/**
 * Live platform xAI team billing for Ops — read-only Management API.
 * Requires XAI_MANAGEMENT_KEY + XAI_TEAM_ID (not the inference API key).
 */
export async function buildOpsXaiBillingReport(options?: {
  /** Bypass in-process cache (e.g. explicit refresh). */
  forceRefresh?: boolean;
}): Promise<OpsXaiBillingReport> {
  if (
    !options?.forceRefresh &&
    cachedReport &&
    Date.now() - cachedReport.at < CACHE_TTL_MS
  ) {
    return cachedReport.report;
  }

  const managementKey = getManagementKey();
  const teamId = getTeamId();
  const managementKeyConfigured = Boolean(managementKey);
  const teamIdConfigured = Boolean(teamId);
  const teamIdMasked = maskXaiTeamId(teamId);

  if (!managementKey || !teamId) {
    const report = emptyNotConfiguredReport(
      managementKeyConfigured,
      teamIdConfigured,
      teamIdMasked,
    );
    cachedReport = { at: Date.now(), report };
    return report;
  }

  const errors: string[] = [];
  let prepaid: OpsXaiBillingReport["prepaid"] = null;
  let spendingLimits: OpsXaiBillingReport["spendingLimits"] = null;
  let cyclePreview: OpsXaiBillingReport["cyclePreview"] = null;
  let invoices: OpsXaiInvoiceSummary[] = [];
  let usage: OpsXaiUsageAnalytics | null = null;

  const teamPath = encodeURIComponent(teamId);
  const [
    balanceResult,
    limitsResult,
    previewResult,
    invoicesResult,
    usageResult,
  ] = await Promise.allSettled([
    managementGet(
      `/v1/billing/teams/${teamPath}/prepaid/balance`,
      managementKey,
    ),
    managementGet(
      `/v1/billing/teams/${teamPath}/postpaid/spending-limits`,
      managementKey,
    ),
    managementGet(
      `/v1/billing/teams/${teamPath}/postpaid/invoice/preview`,
      managementKey,
    ),
    managementGet(`/v1/billing/teams/${teamPath}/invoices`, managementKey),
    managementRequest(`/v1/billing/teams/${teamPath}/usage`, managementKey, {
      method: "POST",
      body: buildUsageAnalyticsBody(XAI_USAGE_ANALYTICS_WINDOW_DAYS),
    }),
  ]);

  if (balanceResult.status === "fulfilled") {
    const parsed = parseBalanceChanges(balanceResult.value);
    prepaid = {
      ledgerTotalCents: parsed.ledgerTotalCents,
      remainingCents: parsed.remainingCents,
      recentChanges: parsed.recentChanges,
    };
  } else {
    errors.push("prepaid balance");
    logger.warn("ops.xai_billing.balance_failed", {
      error:
        balanceResult.reason instanceof Error
          ? balanceResult.reason.message
          : String(balanceResult.reason),
    });
  }

  if (limitsResult.status === "fulfilled") {
    spendingLimits = parseSpendingLimits(limitsResult.value);
  } else {
    errors.push("spending limits");
    logger.warn("ops.xai_billing.limits_failed", {
      error:
        limitsResult.reason instanceof Error
          ? limitsResult.reason.message
          : String(limitsResult.reason),
    });
  }

  if (previewResult.status === "fulfilled") {
    cyclePreview = parseCyclePreview(previewResult.value);
  } else {
    errors.push("cycle preview");
    logger.warn("ops.xai_billing.preview_failed", {
      error:
        previewResult.reason instanceof Error
          ? previewResult.reason.message
          : String(previewResult.reason),
    });
  }

  if (invoicesResult.status === "fulfilled") {
    invoices = parseInvoices(invoicesResult.value);
  } else {
    errors.push("invoices");
    logger.warn("ops.xai_billing.invoices_failed", {
      error:
        invoicesResult.reason instanceof Error
          ? invoicesResult.reason.message
          : String(invoicesResult.reason),
    });
  }

  if (usageResult.status === "fulfilled") {
    usage = aggregateUsageTimeSeries(usageResult.value, {
      windowDays: XAI_USAGE_ANALYTICS_WINDOW_DAYS,
    });
  } else {
    errors.push("usage analytics");
    logger.warn("ops.xai_billing.usage_failed", {
      error:
        usageResult.reason instanceof Error
          ? usageResult.reason.message
          : String(usageResult.reason),
    });
  }

  const coreFailed =
    balanceResult.status === "rejected" &&
    limitsResult.status === "rejected" &&
    previewResult.status === "rejected" &&
    invoicesResult.status === "rejected";

  const prepaidRemainingCents =
    prepaid?.remainingCents ??
    cyclePreview?.prepaidCreditsRemainingCents ??
    null;

  const { status, statusMessage } = deriveXaiBillingHealth({
    managementKeyConfigured: true,
    teamIdConfigured: true,
    hadFatalError: coreFailed,
    partialErrors: errors,
    prepaidRemainingCents,
    postpaidSpendRatio: cyclePreview?.postpaidSpendRatio ?? null,
  });

  const report: OpsXaiBillingReport = {
    generatedAt: new Date().toISOString(),
    config: {
      managementKeyConfigured: true,
      teamIdConfigured: true,
      teamIdMasked,
    },
    status,
    statusMessage,
    prepaidRemainingCents,
    prepaid,
    spendingLimits,
    cyclePreview,
    invoices,
    usage,
    consoleLinks: OPS_XAI_BILLING_CONSOLE_LINKS,
    errors,
  };

  cachedReport = { at: Date.now(), report };
  return report;
}
