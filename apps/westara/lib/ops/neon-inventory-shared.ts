/**
 * Client-safe Neon project inventory (computes, branches, PITR).
 * Parsed from Management API JSON — no secrets.
 */

import {
  NEON_PLAN_RATES,
  type NeonPlanId,
} from "@/lib/ops/neon-cost-snapshot-shared";

/** Neon default suspend when API reports 0. */
export const NEON_DEFAULT_SUSPEND_SECONDS = 300;

export const NEON_OPS_CU_CHOICES = [0.25, 0.5, 1, 2] as const;

/** Neon autoscaling steps (Launch/Scale). Current endpoint CU may also be kept. */
export const NEON_OPS_CU_STEPS: readonly number[] = [
  0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
];

export type NeonOpsEndpointState = "active" | "idle" | "init" | "unknown";

export type NeonOpsEndpointView = {
  id: string;
  branchId: string;
  branchName: string;
  type: "read_write" | "read_only";
  state: NeonOpsEndpointState;
  minCu: number;
  maxCu: number;
  /** -1 never suspend; 0 = default 5 min. */
  suspendTimeoutSeconds: number;
  lastActiveAt: string | null;
  startedAt: string | null;
  suspendedAt: string | null;
};

export type NeonOpsBranchView = {
  id: string;
  name: string;
  default: boolean;
  protected: boolean;
  parentId: string | null;
  logicalSizeBytes: number | null;
  currentState: string;
  computeTimeSeconds: number | null;
  activeTimeSeconds: number | null;
};

export type NeonOpsInventory = {
  projectId: string;
  name: string;
  regionId: string | null;
  historyRetentionSeconds: number;
  defaultMinCu: number | null;
  defaultMaxCu: number | null;
  defaultSuspendTimeoutSeconds: number | null;
  endpoints: NeonOpsEndpointView[];
  branches: NeonOpsBranchView[];
  includedBranches: number;
  fetchError: string | null;
};

export function neonProjectConsoleUrl(projectId: string): string {
  return `https://console.neon.tech/app/projects/${projectId}`;
}

export function neonEndpointConsoleUrl(
  projectId: string,
  endpointId: string,
): string {
  return `https://console.neon.tech/app/projects/${projectId}/endpoints/${endpointId}`;
}

export function formatNeonSuspendLabel(seconds: number): string {
  if (seconds < 0) return "Always on";
  const n = seconds === 0 ? NEON_DEFAULT_SUSPEND_SECONDS : seconds;
  if (n % 60 === 0) {
    const min = n / 60;
    return min === 1 ? "1 min idle" : `${min} min idle`;
  }
  return `${n}s idle`;
}

export function formatNeonEndpointState(state: NeonOpsEndpointState): string {
  switch (state) {
    case "active":
      return "Active";
    case "idle":
      return "Idle";
    case "init":
      return "Starting";
    default:
      return "Unknown";
  }
}

export function isNeonScaleToZeroEnabled(seconds: number): boolean {
  return seconds >= 0;
}

/** PATCH suspend: keep a custom idle timeout unless switching always-on ↔ scale-to-zero. */
export function neonSuspendTimeoutForApply(
  alwaysOn: boolean,
  currentSeconds: number,
): number {
  if (alwaysOn) return -1;
  if (currentSeconds < 0) return 0;
  return currentSeconds;
}

export function formatNeonCuRange(minCu: number, maxCu: number): string {
  if (minCu === maxCu) return `${trimCu(minCu)} CU`;
  return `${trimCu(minCu)}–${trimCu(maxCu)} CU`;
}

function trimCu(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n);
}

export function formatNeonBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

export function formatNeonHistoryWindow(seconds: number): string {
  if (!(seconds > 0)) return "—";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const hours = seconds / 3600;
  if (hours < 48) return hours === 1 ? "1 hour" : `${trimHours(hours)} hours`;
  const days = hours / 24;
  return days === 1 ? "1 day" : `${trimHours(days)} days`;
}

function trimHours(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function avgCuWhileRunning(
  computeTimeSeconds: number | null,
  activeTimeSeconds: number | null,
): number | null {
  if (
    computeTimeSeconds == null ||
    activeTimeSeconds == null ||
    activeTimeSeconds <= 0
  ) {
    return null;
  }
  return computeTimeSeconds / activeTimeSeconds;
}

export function hoursSinceIso(
  iso: string | null,
  nowMs: number = Date.now(),
): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t) || t > nowMs) return null;
  return (nowMs - t) / 3_600_000;
}

export function primaryReadWriteEndpoint(
  inventory: NeonOpsInventory | null,
): NeonOpsEndpointView | null {
  if (!inventory) return null;
  const defaultBranch = inventory.branches.find((b) => b.default);
  const onDefault = defaultBranch
    ? inventory.endpoints.find(
        (e) => e.branchId === defaultBranch.id && e.type === "read_write",
      )
    : null;
  return (
    onDefault ??
    inventory.endpoints.find((e) => e.type === "read_write") ??
    inventory.endpoints[0] ??
    null
  );
}

/** Ops PATCH target — primary read-write only (not e2e / replicas). */
export function findNeonComputePatchEndpoint(
  inventory: NeonOpsInventory,
  endpointId: string,
): NeonOpsEndpointView | null {
  const primary = primaryReadWriteEndpoint(inventory);
  if (!primary || primary.id !== endpointId || primary.type !== "read_write") {
    return null;
  }
  return primary;
}

export function isAllowedNeonOpsCu(
  value: number,
  currentMin?: number,
  currentMax?: number,
): boolean {
  if (!Number.isFinite(value) || value < 0.25 || value > 16) return false;
  if (NEON_OPS_CU_STEPS.includes(value)) return true;
  if (currentMin != null && value === currentMin) return true;
  if (currentMax != null && value === currentMax) return true;
  return false;
}

export function neonCuSelectOptions(
  currentMin: number,
  currentMax: number,
): number[] {
  const set = new Set<number>([...NEON_OPS_CU_CHOICES, currentMin, currentMax]);
  return [...set].filter((n) => n >= 0.25 && n <= 16).sort((a, b) => a - b);
}

export function includedBranchesForPlan(plan: NeonPlanId): number {
  return NEON_PLAN_RATES[plan].branchesPerProject;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asBool(value: unknown): boolean {
  return value === true;
}

function mapEndpointState(raw: string | null): NeonOpsEndpointState {
  if (raw === "active" || raw === "idle" || raw === "init") return raw;
  return "unknown";
}

export function parseNeonEndpoint(
  raw: unknown,
  branchNameById: Map<string, string>,
): NeonOpsEndpointView | null {
  const e = asRecord(raw);
  if (!e) return null;
  const id = asString(e.id);
  const branchId = asString(e.branch_id);
  if (!id || !branchId) return null;
  const type = e.type === "read_only" ? "read_only" : "read_write";
  const minCu = asNumber(e.autoscaling_limit_min_cu) ?? 0.25;
  const maxCu = asNumber(e.autoscaling_limit_max_cu) ?? minCu;
  const suspend = asNumber(e.suspend_timeout_seconds) ?? 0;
  const group = asRecord(e.group);
  const computes = Array.isArray(group?.computes) ? group.computes : [];
  const compute0 = computes.length > 0 ? asRecord(computes[0]) : null;
  const startedAt =
    asString(compute0?.started_at) ?? asString(e.started_at) ?? null;
  return {
    id,
    branchId,
    branchName: branchNameById.get(branchId) ?? branchId,
    type,
    state: mapEndpointState(asString(e.current_state)),
    minCu,
    maxCu: Math.max(maxCu, minCu),
    suspendTimeoutSeconds: suspend,
    lastActiveAt: asString(e.last_active),
    startedAt,
    suspendedAt: asString(e.suspended_at) ?? asString(compute0?.suspended_at),
  };
}

export function parseNeonBranch(raw: unknown): NeonOpsBranchView | null {
  const b = asRecord(raw);
  if (!b) return null;
  const id = asString(b.id);
  const name = asString(b.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    default: asBool(b.default) || asBool(b.primary),
    protected: asBool(b.protected),
    parentId: asString(b.parent_id),
    logicalSizeBytes: asNumber(b.logical_size),
    currentState: asString(b.current_state) ?? "unknown",
    computeTimeSeconds:
      asNumber(b.compute_time_seconds) ?? asNumber(b.cpu_used_sec),
    activeTimeSeconds: asNumber(b.active_time_seconds),
  };
}

export function parseNeonInventory(input: {
  projectId: string;
  plan: NeonPlanId;
  projectBody: unknown;
  endpointsBody: unknown;
  branchesBody: unknown;
  fetchError?: string | null;
}): NeonOpsInventory {
  const root = asRecord(input.projectBody);
  const project = asRecord(root?.project) ?? root;
  const name = asString(project?.name) ?? input.projectId;
  const regionId = asString(project?.region_id);
  const historyRetentionSeconds =
    asNumber(project?.history_retention_seconds) ?? 0;
  const defaults = asRecord(project?.default_endpoint_settings);
  const endpointsRoot = asRecord(input.endpointsBody);
  const endpointsRaw = Array.isArray(input.endpointsBody)
    ? input.endpointsBody
    : Array.isArray(endpointsRoot?.endpoints)
      ? endpointsRoot.endpoints
      : [];
  const branchesRoot = asRecord(input.branchesBody);
  const branchesRaw = Array.isArray(input.branchesBody)
    ? input.branchesBody
    : Array.isArray(branchesRoot?.branches)
      ? branchesRoot.branches
      : [];
  const branches = branchesRaw
    .map((row) => parseNeonBranch(row))
    .filter((row): row is NeonOpsBranchView => row != null);
  const nameById = new Map(branches.map((b) => [b.id, b.name]));
  const endpoints = endpointsRaw
    .map((row) => parseNeonEndpoint(row, nameById))
    .filter((row): row is NeonOpsEndpointView => row != null);

  return {
    projectId: input.projectId,
    name,
    regionId,
    historyRetentionSeconds,
    defaultMinCu: asNumber(defaults?.autoscaling_limit_min_cu),
    defaultMaxCu: asNumber(defaults?.autoscaling_limit_max_cu),
    defaultSuspendTimeoutSeconds: asNumber(defaults?.suspend_timeout_seconds),
    endpoints,
    branches,
    includedBranches: includedBranchesForPlan(input.plan),
    fetchError: input.fetchError ?? null,
  };
}
