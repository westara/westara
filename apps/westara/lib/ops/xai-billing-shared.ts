/** Client-safe xAI Management API billing types & formatters for Ops. */

import {
  XAI_CONSOLE_API_KEYS_URL,
  XAI_CONSOLE_BILLING_URL,
  XAI_CONSOLE_URL,
} from "@/lib/captain/integrations/xai-integration-shared";

/** Prepaid remaining below this (cents) → low balance. */
export const XAI_BILLING_LOW_BALANCE_CENTS = 2500; // $25
/** Prepaid remaining below this (cents) → critical. */
export const XAI_BILLING_CRITICAL_BALANCE_CENTS = 500; // $5
/** Postpaid spend share of limit → low. */
export const XAI_BILLING_LOW_SPEND_RATIO = 0.7;
/** Postpaid spend share of limit → critical. */
export const XAI_BILLING_CRITICAL_SPEND_RATIO = 0.9;

export type OpsXaiBillingHealth =
  | "not_configured"
  | "healthy"
  | "low_balance"
  | "critical"
  | "error"
  | "partial";

export type OpsXaiConsoleLink = {
  label: string;
  href: string;
};

export type OpsXaiBalanceChangeOrigin =
  | "PURCHASE"
  | "SPEND"
  | "REFUND"
  | "MANUAL"
  | "AUTO_PURCHASE"
  | "INVALID_ORIGIN"
  | "UNKNOWN";

export type OpsXaiBalanceChange = {
  origin: OpsXaiBalanceChangeOrigin;
  /** Signed ledger cents (purchase negative, spend positive per xAI docs). */
  amountCents: number;
  createTime: string | null;
  invoiceNumber: string | null;
  topupStatus: string | null;
};

export type OpsXaiInvoiceStatus =
  | "PAID"
  | "PENDING"
  | "FAILED"
  | "WILL_NEVER_BE_CHARGED"
  | "INVALID"
  | "UNKNOWN";

export type OpsXaiInvoiceSummary = {
  invoiceId: string;
  invoiceNumber: string | null;
  createTime: string | null;
  status: OpsXaiInvoiceStatus;
  /** USD cents total including tax when present. */
  totalCents: number | null;
  billingCycleYear: number | null;
  billingCycleMonth: number | null;
};

export type OpsXaiBillingReport = {
  generatedAt: string;
  config: {
    managementKeyConfigured: boolean;
    teamIdConfigured: boolean;
    teamIdMasked: string | null;
  };
  status: OpsXaiBillingHealth;
  statusMessage: string;
  /** Prepaid remaining as a positive cent amount (0 = empty). */
  prepaidRemainingCents: number | null;
  prepaid: {
    /** Raw signed ledger total from API. */
    ledgerTotalCents: number | null;
    remainingCents: number | null;
    recentChanges: OpsXaiBalanceChange[];
  } | null;
  spendingLimits: {
    softLimitCents: number | null;
    hardLimitCents: number | null;
    effectiveLimitCents: number | null;
  } | null;
  cyclePreview: {
    year: number | null;
    month: number | null;
    amountBeforeVatCents: number | null;
    amountAfterVatCents: number | null;
    /** Prepaid credits on file (positive remaining). */
    prepaidCreditsRemainingCents: number | null;
    prepaidCreditsUsedCents: number | null;
    autoCreditsIssuedCents: number | null;
    defaultCreditsIssuedCents: number | null;
    effectiveSpendingLimitCents: number | null;
    /** Postpaid spend vs effective limit (0–1+), null if no limit. */
    postpaidSpendRatio: number | null;
  } | null;
  invoices: OpsXaiInvoiceSummary[];
  /**
   * Management API usage analytics (USD dollars, not cents).
   * Window is typically the last 7 UTC days.
   */
  usage: OpsXaiUsageAnalytics | null;
  consoleLinks: OpsXaiConsoleLink[];
  /** Non-fatal section failures (partial data). */
  errors: string[];
};

/** Compact slice for platform health and other ops surfaces. */
export type OpsXaiBillingSummary = {
  status: OpsXaiBillingHealth;
  statusMessage: string;
  managementConfigured: boolean;
  teamIdMasked: string | null;
  prepaidRemainingCents: number | null;
  cycleSpendCents: number | null;
  effectiveLimitCents: number | null;
  spend7dUsd: number | null;
};

export type OpsXaiUsageDay = {
  /** UTC calendar day YYYY-MM-DD */
  day: string;
  /** Spend in USD (API returns dollars). */
  usd: number;
};

export type OpsXaiUsageModelRow = {
  label: string;
  usd: number;
};

export type OpsXaiUsageAnalytics = {
  windowDays: number;
  totalUsd: number;
  daily: OpsXaiUsageDay[];
  byModel: OpsXaiUsageModelRow[];
};

export const XAI_USAGE_ANALYTICS_WINDOW_DAYS = 7;
export const XAI_USAGE_TOP_MODELS = 6;

export const OPS_XAI_BILLING_CONSOLE_LINKS: OpsXaiConsoleLink[] = [
  { label: "Billing", href: XAI_CONSOLE_BILLING_URL },
  { label: "Usage", href: `${XAI_CONSOLE_URL}/team/default/usage` },
  { label: "API keys", href: XAI_CONSOLE_API_KEYS_URL },
  {
    label: "Management keys",
    href: `${XAI_CONSOLE_URL}/team/default/settings`,
  },
];

/** Mask team UUIDs / ids for operator display. */
export function maskXaiTeamId(
  teamId: string | null | undefined,
): string | null {
  const trimmed = teamId?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 12) return trimmed;
  return `${trimmed.slice(0, 8)}…${trimmed.slice(-4)}`;
}

/**
 * Parse USD-cent string/number from Management API.
 * Values may be signed (prepaid ledger: negative = credit).
 */
export function parseUsdCentsVal(
  val: string | number | null | undefined,
): number | null {
  if (val == null || val === "") return null;
  const n = typeof val === "number" ? val : Number(String(val).trim());
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

/**
 * Prepaid ledger totals are signed: negative means credits remaining.
 * Returns a non-negative remaining balance in cents.
 */
export function prepaidRemainingFromLedger(
  signedTotalCents: number | null | undefined,
): number | null {
  if (signedTotalCents == null || !Number.isFinite(signedTotalCents)) {
    return null;
  }
  return Math.max(0, -Math.round(signedTotalCents));
}

/**
 * Some preview fields store prepaid as signed cents (negative = remaining).
 * Normalize to a positive remaining amount.
 */
export function normalizePrepaidCreditsCents(
  signedOrAbsoluteCents: number | null | undefined,
): number | null {
  if (
    signedOrAbsoluteCents == null ||
    !Number.isFinite(signedOrAbsoluteCents)
  ) {
    return null;
  }
  const n = Math.round(signedOrAbsoluteCents);
  return Math.abs(n);
}

export function formatUsdFromCents(
  cents: number,
  options?: { showSign?: boolean; empty?: string },
): string {
  if (!Number.isFinite(cents)) return options?.empty ?? "—";
  const abs = Math.abs(cents) / 100;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);

  if (options?.showSign) {
    if (cents > 0) return `+${formatted}`;
    if (cents < 0) return `−${formatted}`;
  }
  return formatted;
}

export function formatOptionalUsdFromCents(
  cents: number | null | undefined,
  options?: { showSign?: boolean },
): string {
  if (cents == null || !Number.isFinite(cents)) return "—";
  return formatUsdFromCents(cents, options);
}

/** Format USD dollars from Management usage analytics (may be sub-cent). */
export function formatUsdFromDollars(
  usd: number,
  options?: { compact?: boolean },
): string {
  if (!Number.isFinite(usd)) return "—";
  const abs = Math.abs(usd);
  if (options?.compact && abs > 0 && abs < 0.01) {
    return `$${abs.toFixed(4)}`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
    maximumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
  }).format(usd);
}

export function formatOptionalUsdFromDollars(
  usd: number | null | undefined,
  options?: { compact?: boolean },
): string {
  if (usd == null || !Number.isFinite(usd)) return "—";
  return formatUsdFromDollars(usd, options);
}

/**
 * Aggregate Management API usage time series (groupBy description, sum usd).
 * Daily totals sum across models; byModel is total over the window.
 */
export function aggregateUsageTimeSeries(
  raw: unknown,
  options?: { windowDays?: number; topModels?: number },
): OpsXaiUsageAnalytics {
  const windowDays = options?.windowDays ?? XAI_USAGE_ANALYTICS_WINDOW_DAYS;
  const topModels = options?.topModels ?? XAI_USAGE_TOP_MODELS;
  const root =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const series = Array.isArray(root?.timeSeries) ? root.timeSeries : [];

  const dailyMap = new Map<string, number>();
  const modelMap = new Map<string, number>();

  for (const item of series) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const labels = Array.isArray(row.groupLabels)
      ? row.groupLabels
      : Array.isArray(row.group)
        ? row.group
        : [];
    const labelRaw =
      typeof labels[0] === "string" && labels[0].trim()
        ? labels[0].trim()
        : "Other";
    const points = Array.isArray(row.dataPoints) ? row.dataPoints : [];
    let modelTotal = 0;

    for (const point of points) {
      if (!point || typeof point !== "object") continue;
      const p = point as Record<string, unknown>;
      const ts = typeof p.timestamp === "string" ? p.timestamp : null;
      const values = Array.isArray(p.values) ? p.values : [];
      const usdRaw = values[0];
      const usd =
        typeof usdRaw === "number"
          ? usdRaw
          : typeof usdRaw === "string"
            ? Number(usdRaw)
            : NaN;
      if (!Number.isFinite(usd) || usd === 0) {
        // still register zero days when timestamp present
        if (ts && Number.isFinite(usd)) {
          const day = ts.slice(0, 10);
          if (!dailyMap.has(day)) dailyMap.set(day, 0);
        }
        continue;
      }
      modelTotal += usd;
      if (ts) {
        const day = ts.slice(0, 10);
        dailyMap.set(day, (dailyMap.get(day) ?? 0) + usd);
      }
    }

    if (modelTotal > 0 || labelRaw !== "Other") {
      modelMap.set(labelRaw, (modelMap.get(labelRaw) ?? 0) + modelTotal);
    }
  }

  const daily = [...dailyMap.entries()]
    .map(([day, usd]) => ({ day, usd }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const byModel = [...modelMap.entries()]
    .map(([label, usd]) => ({ label, usd }))
    .filter((row) => row.usd > 0)
    .sort((a, b) => b.usd - a.usd)
    .slice(0, topModels);

  const totalUsd = daily.reduce((sum, d) => sum + d.usd, 0);

  return {
    windowDays,
    totalUsd,
    daily,
    byModel,
  };
}

/** Compact summary for platform health cards. */
export function toOpsXaiBillingSummary(
  report: OpsXaiBillingReport,
): OpsXaiBillingSummary {
  return {
    status: report.status,
    statusMessage: report.statusMessage,
    managementConfigured:
      report.config.managementKeyConfigured && report.config.teamIdConfigured,
    teamIdMasked: report.config.teamIdMasked,
    prepaidRemainingCents: report.prepaidRemainingCents,
    cycleSpendCents: report.cyclePreview?.amountAfterVatCents ?? null,
    effectiveLimitCents:
      report.cyclePreview?.effectiveSpendingLimitCents ??
      report.spendingLimits?.effectiveLimitCents ??
      null,
    spend7dUsd: report.usage?.totalUsd ?? null,
  };
}

/** Map billing health onto platform health badges. */
export function xaiBillingToOpsHealthStatus(
  status: OpsXaiBillingHealth,
): "ok" | "warn" | "error" {
  switch (status) {
    case "healthy":
      return "ok";
    case "low_balance":
    case "partial":
    case "not_configured":
      return "warn";
    case "critical":
    case "error":
      return "error";
    default:
      return "warn";
  }
}

export function formatBillingCycle(
  year: number | null | undefined,
  month: number | null | undefined,
): string {
  if (year == null || month == null || month < 1 || month > 12) return "—";
  const d = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function formatBalanceChangeOrigin(
  origin: OpsXaiBalanceChangeOrigin,
): string {
  switch (origin) {
    case "PURCHASE":
      return "Purchase";
    case "SPEND":
      return "Spend";
    case "REFUND":
      return "Refund";
    case "MANUAL":
      return "Manual";
    case "AUTO_PURCHASE":
      return "Auto top-up";
    default:
      return "Other";
  }
}

export function formatInvoiceStatus(status: OpsXaiInvoiceStatus): string {
  switch (status) {
    case "PAID":
      return "Paid";
    case "PENDING":
      return "Pending";
    case "FAILED":
      return "Failed";
    case "WILL_NEVER_BE_CHARGED":
      return "No charge";
    case "INVALID":
      return "Invalid";
    default:
      return "Unknown";
  }
}

export function postpaidSpendRatio(
  amountAfterVatCents: number | null,
  effectiveLimitCents: number | null,
): number | null {
  if (
    amountAfterVatCents == null ||
    effectiveLimitCents == null ||
    effectiveLimitCents <= 0
  ) {
    return null;
  }
  return Math.max(0, amountAfterVatCents) / effectiveLimitCents;
}

export type DeriveXaiBillingHealthInput = {
  managementKeyConfigured: boolean;
  teamIdConfigured: boolean;
  hadFatalError: boolean;
  partialErrors: readonly string[];
  prepaidRemainingCents: number | null;
  postpaidSpendRatio: number | null;
};

/**
 * Derive a single operator-facing health status from config + live signals.
 */
export function deriveXaiBillingHealth(input: DeriveXaiBillingHealthInput): {
  status: OpsXaiBillingHealth;
  statusMessage: string;
} {
  if (!input.managementKeyConfigured || !input.teamIdConfigured) {
    const missing: string[] = [];
    if (!input.managementKeyConfigured) missing.push("XAI_MANAGEMENT_KEY");
    if (!input.teamIdConfigured) missing.push("XAI_TEAM_ID");
    return {
      status: "not_configured",
      statusMessage: `Set ${missing.join(" and ")} to load live xAI team billing.`,
    };
  }

  if (input.hadFatalError) {
    return {
      status: "error",
      statusMessage:
        "Could not reach the xAI Management API. Check the management key, team ID, and network.",
    };
  }

  const remaining = input.prepaidRemainingCents;
  const ratio = input.postpaidSpendRatio;

  if (
    (remaining != null && remaining < XAI_BILLING_CRITICAL_BALANCE_CENTS) ||
    (ratio != null && ratio >= XAI_BILLING_CRITICAL_SPEND_RATIO)
  ) {
    if (remaining != null && remaining < XAI_BILLING_CRITICAL_BALANCE_CENTS) {
      return {
        status: "critical",
        statusMessage:
          remaining <= 0
            ? "Prepaid credits are empty — platform Grok may reject requests until you top up."
            : "Prepaid balance is critically low — top up soon to avoid interruption.",
      };
    }
    return {
      status: "critical",
      statusMessage:
        "Postpaid spend is near the monthly limit — raise the limit or add prepaid credits.",
    };
  }

  if (
    (remaining != null && remaining < XAI_BILLING_LOW_BALANCE_CENTS) ||
    (ratio != null && ratio >= XAI_BILLING_LOW_SPEND_RATIO)
  ) {
    if (remaining != null && remaining < XAI_BILLING_LOW_BALANCE_CENTS) {
      return {
        status: "low_balance",
        statusMessage:
          "Prepaid balance is running low — consider topping up at console.x.ai.",
      };
    }
    return {
      status: "low_balance",
      statusMessage:
        "Postpaid spend is elevated this cycle — keep an eye on the limit.",
    };
  }

  if (input.partialErrors.length > 0) {
    return {
      status: "partial",
      statusMessage:
        "Some billing sections failed to load — figures below may be incomplete.",
    };
  }

  if (remaining == null && ratio == null) {
    return {
      status: "partial",
      statusMessage: "Connected, but no balance or cycle preview was returned.",
    };
  }

  return {
    status: "healthy",
    statusMessage:
      "Platform xAI billing looks healthy. Top up and limits stay in the xAI console.",
  };
}

export function parseBalanceChangeOrigin(
  raw: string | null | undefined,
): OpsXaiBalanceChangeOrigin {
  switch (raw) {
    case "PURCHASE":
    case "SPEND":
    case "REFUND":
    case "MANUAL":
    case "AUTO_PURCHASE":
    case "INVALID_ORIGIN":
      return raw;
    default:
      return "UNKNOWN";
  }
}

export function parseInvoiceStatus(
  raw: string | null | undefined,
): OpsXaiInvoiceStatus {
  switch (raw) {
    case "PAID":
    case "PENDING":
    case "FAILED":
    case "WILL_NEVER_BE_CHARGED":
    case "INVALID":
      return raw;
    default:
      return "UNKNOWN";
  }
}
