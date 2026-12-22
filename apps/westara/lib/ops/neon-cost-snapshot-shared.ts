/**
 * Pure Neon usage → billing units + cost estimates.
 * Formulas match Neon “Usage and cost calculations” (Launch / Scale).
 * Rates are constants — re-check https://neon.com/docs/introduction/plans if reconciling invoices.
 */

/** Neon billing month length (31 × 24), independent of calendar month. */
export const NEON_BILLING_HOURS_PER_MONTH = 744;

/** Decimal GB (1e9 bytes), not GiB. */
export const NEON_BYTES_PER_GB = 1_000_000_000;

/** Paid plans: free public egress per project per billing period. */
export const NEON_PUBLIC_TRANSFER_ALLOWANCE_GB = 500;

/** 500 GB × projects (org-wide consumption sums projects; empty list still 500). */
export function neonPublicTransferAllowanceGb(projectCount: number): number {
  const n = Number.isFinite(projectCount)
    ? Math.max(0, Math.floor(projectCount))
    : 0;
  return NEON_PUBLIC_TRANSFER_ALLOWANCE_GB * Math.max(n, 1);
}

export type NeonPlanId = "launch" | "scale" | "agent" | "enterprise";

export type NeonPlanRates = {
  computePerCuHour: number;
  rootStoragePerGbMonth: number;
  childStoragePerGbMonth: number;
  instantRestorePerGbMonth: number;
  snapshotStoragePerGbMonth: number;
  publicTransferPerGb: number;
  privateTransferPerGb: number | null;
  extraBranchPerBranchMonth: number;
  /** Included branches per project (root + children). Free children = this − 1. */
  branchesPerProject: number;
};

/** Approximate list rates from Neon usage-calculations docs (USD). */
export const NEON_PLAN_RATES: Record<NeonPlanId, NeonPlanRates> = {
  launch: {
    computePerCuHour: 0.106,
    rootStoragePerGbMonth: 0.35,
    childStoragePerGbMonth: 0.35,
    instantRestorePerGbMonth: 0.2,
    snapshotStoragePerGbMonth: 0.09,
    publicTransferPerGb: 0.1,
    privateTransferPerGb: null,
    extraBranchPerBranchMonth: 1.5,
    branchesPerProject: 10,
  },
  scale: {
    computePerCuHour: 0.222,
    rootStoragePerGbMonth: 0.35,
    childStoragePerGbMonth: 0.35,
    instantRestorePerGbMonth: 0.2,
    snapshotStoragePerGbMonth: 0.09,
    publicTransferPerGb: 0.1,
    privateTransferPerGb: 0.01,
    extraBranchPerBranchMonth: 1.5,
    branchesPerProject: 25,
  },
  /** Agent: Scale-like storage/transfer; compute at Launch rate. */
  agent: {
    computePerCuHour: 0.106,
    rootStoragePerGbMonth: 0.35,
    childStoragePerGbMonth: 0.35,
    instantRestorePerGbMonth: 0.2,
    snapshotStoragePerGbMonth: 0.09,
    publicTransferPerGb: 0.1,
    privateTransferPerGb: 0.01,
    extraBranchPerBranchMonth: 1.5,
    branchesPerProject: 25,
  },
  /** Enterprise defaults to Scale list rates (custom contracts may differ). */
  enterprise: {
    computePerCuHour: 0.222,
    rootStoragePerGbMonth: 0.35,
    childStoragePerGbMonth: 0.35,
    instantRestorePerGbMonth: 0.2,
    snapshotStoragePerGbMonth: 0.09,
    publicTransferPerGb: 0.1,
    privateTransferPerGb: 0.01,
    extraBranchPerBranchMonth: 1.5,
    branchesPerProject: 25,
  },
};

export const NEON_CONSUMPTION_METRICS = [
  "compute_unit_seconds",
  "root_branch_bytes_month",
  "child_branch_bytes_month",
  "instant_restore_bytes_month",
  "snapshot_storage_bytes_month",
  "extra_branches_month",
  "public_network_transfer_bytes",
  "private_network_transfer_bytes",
] as const;

export type NeonConsumptionMetric = (typeof NEON_CONSUMPTION_METRICS)[number];

export type NeonMetricBucket = {
  timeframeStart: string;
  timeframeEnd: string;
  /** Raw API values for metrics present in this bucket. */
  metrics: Partial<Record<NeonConsumptionMetric, number>>;
};

export type NeonProjectConsumption = {
  projectId: string;
  periodPlan: string | null;
  buckets: NeonMetricBucket[];
};

export function normalizeNeonPlanId(
  raw: string | null | undefined,
): NeonPlanId {
  const p = (raw ?? "launch").trim().toLowerCase();
  if (p === "scale") return "scale";
  if (p === "agent") return "agent";
  if (p === "enterprise") return "enterprise";
  return "launch";
}

export function freeChildBranchAllowance(
  plan: NeonPlanId,
  hoursInBucket: number,
): number {
  const rates = NEON_PLAN_RATES[plan];
  const freeChildren = Math.max(0, rates.branchesPerProject - 1);
  return freeChildren * hoursInBucket;
}

/** Wall-clock hours between ISO timestamps (UTC). Clamped ≥ 0. */
export function hoursBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return (b - a) / 3_600_000;
}

export function cuSecondsToCuHours(cuSeconds: number): number {
  return cuSeconds / 3600;
}

export function byteHoursToGbMonths(byteHours: number): number {
  return byteHours / NEON_BILLING_HOURS_PER_MONTH / NEON_BYTES_PER_GB;
}

/** Average GB over a period (what Console often shows). */
export function byteHoursToAverageGb(
  byteHours: number,
  hoursInPeriod: number,
): number {
  if (hoursInPeriod <= 0) return 0;
  return byteHours / hoursInPeriod / NEON_BYTES_PER_GB;
}

export function bytesToGb(bytes: number): number {
  return bytes / NEON_BYTES_PER_GB;
}

export function branchHoursToBranchMonths(branchHours: number): number {
  return branchHours / NEON_BILLING_HOURS_PER_MONTH;
}

export type NeonProjectCostLines = {
  projectId: string;
  plan: NeonPlanId;
  periodPlanRaw: string | null;
  /** Sum of raw API metrics over the query window. */
  raw: {
    computeUnitSeconds: number;
    rootBranchBytesMonth: number;
    childBranchBytesMonth: number;
    instantRestoreBytesMonth: number;
    snapshotStorageBytesMonth: number;
    /** All child branch-hours (before allowance). */
    extraBranchesMonth: number;
    publicNetworkTransferBytes: number;
    privateNetworkTransferBytes: number;
  };
  units: {
    cuHours: number;
    rootGbMonths: number;
    childGbMonths: number;
    instantRestoreGbMonths: number;
    snapshotGbMonths: number;
    /** After plan allowance. */
    billableBranchMonths: number;
    publicTransferGb: number;
    billablePublicTransferGb: number;
    privateTransferGb: number;
  };
  costUsd: {
    compute: number;
    rootStorage: number;
    childStorage: number;
    instantRestore: number;
    snapshots: number;
    publicTransfer: number;
    privateTransfer: number;
    extraBranches: number;
    total: number;
  };
  /** Billable child branch-hours after free allowance (pre /744). */
  billableBranchHours: number;
};

export type NeonCostSnapshotReport = {
  measuredAt: string;
  from: string;
  to: string;
  granularity: "hourly" | "daily" | "monthly";
  source: "consumption_v2" | "project_detail";
  planDefault: NeonPlanId;
  projects: NeonProjectCostLines[];
  totals: {
    cuHours: number;
    publicTransferGb: number;
    billablePublicTransferGb: number;
    costUsd: number;
  };
  notes: string[];
};

function sumMetric(
  buckets: NeonMetricBucket[],
  name: NeonConsumptionMetric,
): number {
  let total = 0;
  for (const b of buckets) {
    const v = b.metrics[name];
    if (typeof v === "number" && Number.isFinite(v)) total += v;
  }
  return total;
}

/**
 * Branch allowance is per bucket (hour/day). Sum max(0, reported − free) per bucket.
 * Coarser granularity can slightly under-count vs invoice (Neon notes this).
 */
export function billableBranchHoursFromBuckets(
  buckets: NeonMetricBucket[],
  plan: NeonPlanId,
): number {
  let billable = 0;
  for (const b of buckets) {
    const reported = b.metrics.extra_branches_month ?? 0;
    const hours = hoursBetweenIso(b.timeframeStart, b.timeframeEnd);
    // Daily buckets are usually 24h; if API omits end, fall back to 24 for daily-ish
    const hoursInBucket =
      hours > 0
        ? hours
        : // monthly ~744, hourly 1 — unknown → 24 (daily default)
          24;
    const free = freeChildBranchAllowance(plan, hoursInBucket);
    billable += Math.max(0, reported - free);
  }
  return billable;
}

export function estimateProjectCost(input: {
  projectId: string;
  periodPlanRaw: string | null;
  planOverride?: NeonPlanId;
  buckets: NeonMetricBucket[];
}): NeonProjectCostLines {
  const plan = input.planOverride ?? normalizeNeonPlanId(input.periodPlanRaw);
  const rates = NEON_PLAN_RATES[plan];
  const buckets = input.buckets;

  const raw = {
    computeUnitSeconds: sumMetric(buckets, "compute_unit_seconds"),
    rootBranchBytesMonth: sumMetric(buckets, "root_branch_bytes_month"),
    childBranchBytesMonth: sumMetric(buckets, "child_branch_bytes_month"),
    instantRestoreBytesMonth: sumMetric(buckets, "instant_restore_bytes_month"),
    snapshotStorageBytesMonth: sumMetric(
      buckets,
      "snapshot_storage_bytes_month",
    ),
    extraBranchesMonth: sumMetric(buckets, "extra_branches_month"),
    publicNetworkTransferBytes: sumMetric(
      buckets,
      "public_network_transfer_bytes",
    ),
    privateNetworkTransferBytes: sumMetric(
      buckets,
      "private_network_transfer_bytes",
    ),
  };

  const cuHours = cuSecondsToCuHours(raw.computeUnitSeconds);
  const rootGbMonths = byteHoursToGbMonths(raw.rootBranchBytesMonth);
  const childGbMonths = byteHoursToGbMonths(raw.childBranchBytesMonth);
  const instantRestoreGbMonths = byteHoursToGbMonths(
    raw.instantRestoreBytesMonth,
  );
  const snapshotGbMonths = byteHoursToGbMonths(raw.snapshotStorageBytesMonth);
  const billableBranchHours = billableBranchHoursFromBuckets(buckets, plan);
  const billableBranchMonths = branchHoursToBranchMonths(billableBranchHours);
  const publicTransferGb = bytesToGb(raw.publicNetworkTransferBytes);
  const billablePublicTransferGb = Math.max(
    0,
    publicTransferGb - NEON_PUBLIC_TRANSFER_ALLOWANCE_GB,
  );
  const privateTransferGb = bytesToGb(raw.privateNetworkTransferBytes);

  const costUsd = {
    compute: cuHours * rates.computePerCuHour,
    rootStorage: rootGbMonths * rates.rootStoragePerGbMonth,
    childStorage: childGbMonths * rates.childStoragePerGbMonth,
    instantRestore: instantRestoreGbMonths * rates.instantRestorePerGbMonth,
    snapshots: snapshotGbMonths * rates.snapshotStoragePerGbMonth,
    publicTransfer: billablePublicTransferGb * rates.publicTransferPerGb,
    privateTransfer:
      rates.privateTransferPerGb != null
        ? privateTransferGb * rates.privateTransferPerGb
        : 0,
    extraBranches: billableBranchMonths * rates.extraBranchPerBranchMonth,
    total: 0,
  };
  costUsd.total =
    costUsd.compute +
    costUsd.rootStorage +
    costUsd.childStorage +
    costUsd.instantRestore +
    costUsd.snapshots +
    costUsd.publicTransfer +
    costUsd.privateTransfer +
    costUsd.extraBranches;

  return {
    projectId: input.projectId,
    plan,
    periodPlanRaw: input.periodPlanRaw,
    raw,
    units: {
      cuHours,
      rootGbMonths,
      childGbMonths,
      instantRestoreGbMonths,
      snapshotGbMonths,
      billableBranchMonths,
      publicTransferGb,
      billablePublicTransferGb,
      privateTransferGb,
    },
    costUsd,
    billableBranchHours,
  };
}

export function buildCostSnapshotReport(input: {
  from: string;
  to: string;
  granularity: "hourly" | "daily" | "monthly";
  source: "consumption_v2" | "project_detail";
  planDefault: NeonPlanId;
  projects: NeonProjectConsumption[];
  planOverride?: NeonPlanId;
  notes?: string[];
}): NeonCostSnapshotReport {
  const projects = input.projects.map((p) =>
    estimateProjectCost({
      projectId: p.projectId,
      periodPlanRaw: p.periodPlan,
      planOverride: input.planOverride,
      buckets: p.buckets,
    }),
  );

  const totals = {
    cuHours: projects.reduce((s, p) => s + p.units.cuHours, 0),
    publicTransferGb: projects.reduce(
      (s, p) => s + p.units.publicTransferGb,
      0,
    ),
    billablePublicTransferGb: projects.reduce(
      (s, p) => s + p.units.billablePublicTransferGb,
      0,
    ),
    costUsd: projects.reduce((s, p) => s + p.costUsd.total, 0),
  };

  return {
    measuredAt: new Date().toISOString(),
    from: input.from,
    to: input.to,
    granularity: input.granularity,
    source: input.source,
    planDefault: input.planDefault,
    projects,
    totals,
    notes: input.notes ?? [],
  };
}

/** Free-plan / all-plan project detail fields → pseudo single bucket. */
export function projectDetailToConsumption(input: {
  projectId: string;
  computeTimeSeconds?: number | null;
  dataStorageBytesHour?: number | null;
  dataTransferBytes?: number | null;
  periodStart?: string | null;
  periodEnd?: string | null;
}): NeonProjectConsumption {
  const from =
    input.periodStart?.trim() ||
    new Date(Date.now() - 30 * 86_400_000).toISOString();
  const to = input.periodEnd?.trim() || new Date().toISOString();
  const metrics: NeonMetricBucket["metrics"] = {};
  if (input.computeTimeSeconds != null) {
    metrics.compute_unit_seconds = input.computeTimeSeconds;
  }
  // Combined storage (root+child+restore) — report under root for visibility.
  if (input.dataStorageBytesHour != null) {
    metrics.root_branch_bytes_month = input.dataStorageBytesHour;
  }
  if (input.dataTransferBytes != null) {
    metrics.public_network_transfer_bytes = input.dataTransferBytes;
  }
  return {
    projectId: input.projectId,
    periodPlan: null,
    buckets: [
      {
        timeframeStart: from,
        timeframeEnd: to,
        metrics,
      },
    ],
  };
}

function usd(n: number): string {
  if (!Number.isFinite(n)) return "n/a";
  return `$${n.toFixed(2)}`;
}

function num(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "n/a";
  return n.toFixed(digits);
}

export function formatNeonCostSnapshotReport(
  report: NeonCostSnapshotReport,
): string {
  const lines: string[] = [];
  lines.push("Neon cost snapshot (estimate — rates may change)");
  lines.push(`Measured: ${report.measuredAt}`);
  lines.push(
    `Window: ${report.from} → ${report.to} (${report.granularity}, ${report.source})`,
  );
  lines.push(`Default plan rates: ${report.planDefault}`);
  lines.push("");

  for (const p of report.projects) {
    lines.push(
      `Project ${p.projectId}  plan=${p.plan}${p.periodPlanRaw ? ` (api=${p.periodPlanRaw})` : ""}`,
    );
    lines.push(
      `  Compute:     ${num(p.units.cuHours, 2)} CU-h  → ${usd(p.costUsd.compute)}`,
    );
    lines.push(
      `  Root store:  ${num(p.units.rootGbMonths, 3)} GB-mo → ${usd(p.costUsd.rootStorage)}`,
    );
    lines.push(
      `  Child store: ${num(p.units.childGbMonths, 3)} GB-mo → ${usd(p.costUsd.childStorage)}`,
    );
    lines.push(
      `  Instant restore: ${num(p.units.instantRestoreGbMonths, 3)} GB-mo → ${usd(p.costUsd.instantRestore)}`,
    );
    lines.push(
      `  Snapshots:   ${num(p.units.snapshotGbMonths, 3)} GB-mo → ${usd(p.costUsd.snapshots)}`,
    );
    lines.push(
      `  Public xfer: ${num(p.units.publicTransferGb, 3)} GB (billable ${num(p.units.billablePublicTransferGb, 3)} after ${NEON_PUBLIC_TRANSFER_ALLOWANCE_GB} GB) → ${usd(p.costUsd.publicTransfer)}`,
    );
    if (p.units.privateTransferGb > 0 || p.costUsd.privateTransfer > 0) {
      lines.push(
        `  Private xfer: ${num(p.units.privateTransferGb, 3)} GB → ${usd(p.costUsd.privateTransfer)}`,
      );
    }
    lines.push(
      `  Extra branches: ${num(p.billableBranchHours, 1)} billable branch-h (${num(p.units.billableBranchMonths, 3)} mo) → ${usd(p.costUsd.extraBranches)}`,
    );
    lines.push(`  Project total (est.): ${usd(p.costUsd.total)}`);
    lines.push("");
  }

  lines.push("Totals");
  lines.push(`  CU-hours:           ${num(report.totals.cuHours, 2)}`);
  lines.push(
    `  Public transfer GB: ${num(report.totals.publicTransferGb, 3)} (billable ${num(report.totals.billablePublicTransferGb, 3)})`,
  );
  lines.push(`  Estimated cost:     ${usd(report.totals.costUsd)}`);
  lines.push("");
  lines.push(
    "Notes: Does not wake computes. Branch allowance accuracy best with hourly. Free-plan project-detail mode merges storage into root and skips split metrics.",
  );
  for (const n of report.notes) {
    lines.push(`  • ${n}`);
  }
  lines.push(
    "See: https://neon.com/docs/introduction/usage-calculations · cost optimization doc.",
  );
  return lines.join("\n");
}

/** Default window: calendar month UTC containing `now`, clipped to now. */
export function defaultBillingWindow(now = new Date()): {
  from: string;
  to: string;
} {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const from = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
  return { from: from.toISOString(), to: now.toISOString() };
}

/** Daily lookback for CU sparklines (Consumption v2 daily = 60d max). */
export function consumptionLookbackWindow(
  now = new Date(),
  days = 30,
): { from: string; to: string } {
  const from = new Date(now.getTime() - days * 86_400_000);
  return { from: from.toISOString(), to: now.toISOString() };
}

export function bucketsOverlappingRange(
  buckets: NeonMetricBucket[],
  fromIso: string,
  toIso: string,
): NeonMetricBucket[] {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  return buckets.filter((b) => {
    const start = Date.parse(b.timeframeStart);
    const end = Date.parse(b.timeframeEnd);
    if (!Number.isFinite(start)) return false;
    const close = Number.isFinite(end) ? end : start + 86_400_000;
    return start < to && close > from;
  });
}

export type NeonDailyCuPoint = {
  day: string;
  cuHours: number;
};

/** Sum CU-hours by UTC calendar day from consumption buckets. */
export function dailyCuHoursFromBuckets(
  buckets: NeonMetricBucket[],
): NeonDailyCuPoint[] {
  const byDay = new Map<string, number>();
  for (const b of buckets) {
    const start = Date.parse(b.timeframeStart);
    if (!Number.isFinite(start)) continue;
    const day = new Date(start).toISOString().slice(0, 10);
    const cu = cuSecondsToCuHours(b.metrics.compute_unit_seconds ?? 0);
    byDay.set(day, (byDay.get(day) ?? 0) + cu);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, cuHours]) => ({ day, cuHours }));
}

export function filterDailyCuHours(
  series: readonly NeonDailyCuPoint[],
  fromDayInclusive: string,
): NeonDailyCuPoint[] {
  return series.filter((p) => p.day >= fromDayInclusive);
}

/**
 * Neon-aligned month projection: MTD $ / elapsed hours × 744.
 * Returns 0 when the window is empty.
 */
export function projectNeonMonthUsd(
  mtdUsd: number,
  windowHours: number,
): number {
  if (!(windowHours > 0) || !Number.isFinite(mtdUsd)) return 0;
  return (mtdUsd / windowHours) * NEON_BILLING_HOURS_PER_MONTH;
}
