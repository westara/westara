import { describe, expect, it } from "vitest";

import {
  avgCuWhileRunning,
  findNeonComputePatchEndpoint,
  formatNeonBytes,
  formatNeonCuRange,
  formatNeonEndpointState,
  formatNeonHistoryWindow,
  formatNeonSuspendLabel,
  isAllowedNeonOpsCu,
  isNeonScaleToZeroEnabled,
  neonCuSelectOptions,
  neonSuspendTimeoutForApply,
  parseNeonInventory,
  primaryReadWriteEndpoint,
} from "./neon-inventory-shared";

const projectBody = {
  project: {
    id: "quiet-meadow-12345678",
    name: "Westara",
    region_id: "aws-eu-central-1",
    history_retention_seconds: 21600,
    default_endpoint_settings: {
      autoscaling_limit_min_cu: 0.25,
      autoscaling_limit_max_cu: 1,
      suspend_timeout_seconds: 0,
    },
  },
};

const branchesBody = {
  branches: [
    {
      id: "br-prod",
      name: "production",
      default: true,
      protected: true,
      logical_size: 78_217_216,
      current_state: "ready",
      compute_time_seconds: 858763,
      active_time_seconds: 1143984,
    },
    {
      id: "br-e2e",
      name: "e2e",
      default: false,
      protected: false,
      parent_id: "br-prod",
      logical_size: 65_576_960,
      current_state: "archived",
      cpu_used_sec: 2944,
      active_time_seconds: 11640,
    },
  ],
};

const endpointsBody = {
  endpoints: [
    {
      id: "ep-prod",
      branch_id: "br-prod",
      type: "read_write",
      current_state: "active",
      autoscaling_limit_min_cu: 0.25,
      autoscaling_limit_max_cu: 1,
      suspend_timeout_seconds: 0,
      last_active: "2026-09-14T07:57:22Z",
      started_at: "2026-09-14T07:59:25Z",
      group: {
        computes: [{ started_at: "2026-09-14T07:59:25Z" }],
      },
    },
    {
      id: "ep-e2e",
      branch_id: "br-e2e",
      type: "read_write",
      current_state: "idle",
      autoscaling_limit_min_cu: 0.25,
      autoscaling_limit_max_cu: 0.25,
      suspend_timeout_seconds: 0,
      last_active: "2026-09-08T10:08:37Z",
      suspended_at: "2026-09-08T10:17:47Z",
    },
  ],
};

describe("parseNeonInventory", () => {
  it("maps production compute, e2e idle, and PITR hours", () => {
    const inv = parseNeonInventory({
      projectId: "quiet-meadow-12345678",
      plan: "launch",
      projectBody,
      endpointsBody,
      branchesBody,
    });
    expect(inv.name).toBe("Westara");
    expect(inv.historyRetentionSeconds).toBe(21600);
    expect(inv.includedBranches).toBe(10);
    expect(inv.branches.map((b) => b.name)).toEqual(["production", "e2e"]);
    const primary = primaryReadWriteEndpoint(inv);
    expect(primary?.id).toBe("ep-prod");
    expect(primary?.branchName).toBe("production");
    expect(primary?.minCu).toBe(0.25);
    expect(primary?.maxCu).toBe(1);
    expect(primary?.state).toBe("active");
    expect(primary?.startedAt).toBe("2026-09-14T07:59:25Z");
  });
});

describe("formatters", () => {
  it("labels suspend and CU range", () => {
    expect(formatNeonSuspendLabel(0)).toBe("5 min idle");
    expect(formatNeonSuspendLabel(-1)).toBe("Always on");
    expect(isNeonScaleToZeroEnabled(-1)).toBe(false);
    expect(isNeonScaleToZeroEnabled(0)).toBe(true);
    expect(formatNeonCuRange(0.25, 1)).toBe("0.25–1 CU");
    expect(formatNeonHistoryWindow(21600)).toBe("6 hours");
    expect(formatNeonBytes(78_217_216)).toBe("78.2 MB");
  });

  it("computes CU while running and select options", () => {
    expect(avgCuWhileRunning(75, 100)).toBe(0.75);
    expect(avgCuWhileRunning(10, 0)).toBeNull();
    expect(neonCuSelectOptions(0.25, 8)).toEqual([0.25, 0.5, 1, 2, 8]);
  });

  it("labels endpoint state without collapsing init to Idle", () => {
    expect(formatNeonEndpointState("active")).toBe("Active");
    expect(formatNeonEndpointState("idle")).toBe("Idle");
    expect(formatNeonEndpointState("init")).toBe("Starting");
    expect(formatNeonEndpointState("unknown")).toBe("Unknown");
  });

  it("keeps a custom suspend timeout unless flipping always-on", () => {
    expect(neonSuspendTimeoutForApply(true, 0)).toBe(-1);
    expect(neonSuspendTimeoutForApply(true, 600)).toBe(-1);
    expect(neonSuspendTimeoutForApply(false, -1)).toBe(0);
    expect(neonSuspendTimeoutForApply(false, 0)).toBe(0);
    expect(neonSuspendTimeoutForApply(false, 600)).toBe(600);
  });

  it("allows discrete CU plus the current endpoint values", () => {
    expect(isAllowedNeonOpsCu(0.25)).toBe(true);
    expect(isAllowedNeonOpsCu(3)).toBe(true);
    expect(isAllowedNeonOpsCu(0.75)).toBe(false);
    expect(isAllowedNeonOpsCu(0.75, 0.75, 2)).toBe(true);
    expect(isAllowedNeonOpsCu(17)).toBe(false);
  });
});

describe("compute patch target", () => {
  it("only accepts the primary read-write endpoint", () => {
    const inv = parseNeonInventory({
      projectId: "quiet-meadow-12345678",
      plan: "launch",
      projectBody,
      endpointsBody,
      branchesBody,
    });
    expect(findNeonComputePatchEndpoint(inv, "ep-prod")?.id).toBe("ep-prod");
    expect(findNeonComputePatchEndpoint(inv, "ep-e2e")).toBeNull();
    expect(findNeonComputePatchEndpoint(inv, "ep-other")).toBeNull();
  });
});
