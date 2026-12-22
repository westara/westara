import { describe, expect, it } from "vitest";

import type { OpsPlatformJobStatus } from "@/lib/ops/platform-health-shared";

import {
  buildOpsJobsDecisionSummary,
  buildOpsJobsTips,
  formatOpsJobLastOutcome,
  OPS_JOB_CATALOG,
  opsJobCatalogByPath,
  pickOpsJobsNextAction,
} from "./ops-jobs-catalog-shared";

function job(
  overrides: Partial<OpsPlatformJobStatus> &
    Pick<OpsPlatformJobStatus, "jobId" | "label" | "cronPath">,
): OpsPlatformJobStatus {
  return {
    lastRunAt: "2026-09-14T10:00:00.000Z",
    status: "ok",
    detail: "OK",
    recorded: true,
    lastRunOutcome: "success",
    recentRuns: [],
    ...overrides,
  };
}

describe("OPS_JOB_CATALOG", () => {
  it("lists scheduled jobs including lifecycle and signup-trial, not renewal", () => {
    const paths = OPS_JOB_CATALOG.map((row) => row.cronPath);
    expect(paths).toContain("/api/prices/refresh");
    expect(paths).toContain("/api/billing/btcpay/lifecycle-cron");
    expect(paths).toContain("/api/billing/signup-trial/expire-cron");
    expect(paths).toContain("/api/referral/settle-cron");
    expect(opsJobCatalogByPath("/api/referral/settle-cron")).toMatchObject({
      label: "Referral reward settle",
      schedule: "08:20 UTC daily",
      wakesNeon: true,
      staleMinutes: 24 * 60,
    });
    expect(paths).toContain("/api/feedback/purge-cron");
    expect(paths).toContain("/api/ops/support/waiting-close-cron");
    expect(paths).toContain("/api/ops/support/purge-cron");
    expect(paths).toContain("/api/comms/notes-consent-purge-cron");
    expect(paths).toContain("/api/auth/signup-attribution-purge-cron");
    expect(paths).not.toContain("/api/billing/btcpay/renewal-cron");
  });

  it("marks price refresh as a Neon wake", () => {
    expect(opsJobCatalogByPath("/api/prices/refresh")?.wakesNeon).toBe(true);
    expect(opsJobCatalogByPath("/api/prices/refresh")?.href).toBe(
      "/ops/market-data",
    );
  });
});

describe("buildOpsJobsTips", () => {
  it("fires cron-failed and picks it as next action", () => {
    const tips = buildOpsJobsTips({
      jobs: [
        job({
          jobId: "price",
          label: "Price refresh",
          cronPath: "/api/prices/refresh",
          lastRunOutcome: "failure",
          status: "error",
          detail: "Failed — timeout",
        }),
      ],
    });
    expect(tips[0]?.id).toBe("cron-failed:price");
    expect(pickOpsJobsNextAction(tips)?.severity).toBe("action");
  });

  it("fires unrecorded for scheduled jobs with no audit row", () => {
    const tips = buildOpsJobsTips({
      jobs: [
        job({
          jobId: "trial",
          label: "Signup trial → Free",
          cronPath: "/api/billing/signup-trial/expire-cron",
          recorded: false,
          lastRunAt: null,
          lastRunOutcome: "unknown",
          status: "warn",
          detail: "No cron run recorded yet",
        }),
      ],
    });
    expect(tips.some((t) => t.id === "cron-unrecorded:trial")).toBe(true);
  });

  it("treats AIS not_configured skip as info, not failure", () => {
    const tips = buildOpsJobsTips({
      jobs: [
        job({
          jobId: "ais",
          label: "Open Banking AIS sync",
          cronPath: "/api/bank-ais/cron-sync",
          lastSkipped: true,
          lastSkipReason: "not_configured",
          detail: "Skipped — not configured",
        }),
      ],
    });
    expect(tips.some((t) => t.id === "ais-skip-unconfigured")).toBe(true);
    expect(pickOpsJobsNextAction(tips)).toBeNull();
  });

  it("does not treat BTCPay lifecycle pass errors as tenant failures", () => {
    const tips = buildOpsJobsTips({
      jobs: [
        job({
          jobId: "lifecycle",
          label: "BTCPay renew + expire",
          cronPath: "/api/billing/btcpay/lifecycle-cron",
          partialFailureCount: 0,
          detail: "4 scanned · 2 errors",
        }),
      ],
    });
    expect(tips.some((t) => t.id.startsWith("cron-users-failed:"))).toBe(false);
  });

  it("surfaces tenant failures on an otherwise ok job", () => {
    const tips = buildOpsJobsTips({
      jobs: [
        job({
          jobId: "reconcile",
          label: "Fleet reconcile",
          cronPath: "/api/fleet/reconcile",
          partialFailureCount: 2,
          detail: "4 users · 2 users failed",
        }),
      ],
    });
    expect(tips.some((t) => t.id === "cron-users-failed:reconcile")).toBe(true);
    expect(pickOpsJobsNextAction(tips)?.severity).toBe("warn");
  });
});

describe("decision summary + last outcome", () => {
  it("summarizes recorded success", () => {
    const jobs = [
      job({
        jobId: "a",
        label: "Alerts",
        cronPath: "/api/alerts/check",
      }),
    ];
    const summary = buildOpsJobsDecisionSummary(jobs);
    expect(summary.status).toBe("ok");
    expect(summary.headline).toMatch(/recorded last succeeded/);
    const first = jobs[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(formatOpsJobLastOutcome(first)).toBe("Ran");
  });

  it("labels a healthy skip", () => {
    expect(
      formatOpsJobLastOutcome(
        job({
          jobId: "p",
          label: "Price refresh",
          cronPath: "/api/prices/refresh",
          lastSkipped: true,
          lastSkipReason: "off_hours_fresh",
        }),
      ),
    ).toBe("Skipped");
  });
});
