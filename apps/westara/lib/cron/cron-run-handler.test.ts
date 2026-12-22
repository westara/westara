import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cron/cron-run-audit", () => ({
  recordCronRun: vi.fn(),
}));

vi.mock("@/lib/cron/cron-failure-alert", () => ({
  notifyCronFailure: vi.fn(),
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { notifyCronFailure } from "@/lib/cron/cron-failure-alert";
import { recordCronRun } from "@/lib/cron/cron-run-audit";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { reportException } from "@/lib/observability/report-exception";

describe("runCronJob", () => {
  beforeEach(() => {
    vi.mocked(recordCronRun).mockReset();
    vi.mocked(recordCronRun).mockResolvedValue(undefined);
    vi.mocked(notifyCronFailure).mockReset();
    vi.mocked(notifyCronFailure).mockResolvedValue(undefined);
    vi.mocked(reportException).mockReset();
  });

  it("records success metadata", async () => {
    const result = await runCronJob({
      cronPath: "/api/alerts/check",
      handler: async () => ({ checked: 3 }),
      metadata: (value) => ({ checked: value.checked }),
    });

    expect(result).toEqual({ checked: 3 });
    expect(recordCronRun).toHaveBeenCalledWith(
      expect.objectContaining({
        cronPath: "/api/alerts/check",
        metadata: { checked: 3 },
      }),
    );
  });

  it("records failure with sanitized error", async () => {
    await expect(
      runCronJob({
        cronPath: "/api/momentum/compute",
        handler: async () => {
          throw new Error("compute timeout");
        },
        metadata: () => ({}),
      }),
    ).rejects.toThrow("compute timeout");

    expect(recordCronRun).toHaveBeenCalledWith(
      expect.objectContaining({
        cronPath: "/api/momentum/compute",
        ok: false,
        metadata: { error: "compute timeout" },
      }),
    );
    expect(notifyCronFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        cronPath: "/api/momentum/compute",
        error: "compute timeout",
      }),
    );
    expect(reportException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        route: "/api/momentum/compute",
        tags: expect.objectContaining({
          event: "cron.failed",
          cronPath: "/api/momentum/compute",
        }),
      }),
    );
  });

  it("does not record a skipped no-op success", async () => {
    const result = await runCronJob({
      cronPath: "/api/prices/refresh",
      handler: async () => ({ skipped: true, reason: "off_hours_clock" }),
      metadata: (value) => ({
        skipped: value.skipped,
        reason: value.reason,
      }),
    });

    expect(result).toEqual({ skipped: true, reason: "off_hours_clock" });
    expect(recordCronRun).not.toHaveBeenCalled();
  });

  it("does not record a typed skipped outcome", async () => {
    await runCronJob({
      cronPath: "/api/btc-watch/sync-cron",
      handler: async () => ({ outcome: "skipped" as const, due: 0 }),
      metadata: () => ({ due: 0 }),
    });

    expect(recordCronRun).not.toHaveBeenCalled();
  });

  it("still records a failure row when the handler throws", async () => {
    await expect(
      runCronJob({
        cronPath: "/api/alerts/check",
        handler: async () => {
          throw new Error("alerts down");
        },
        metadata: () => ({ skipped: true }),
      }),
    ).rejects.toThrow("alerts down");

    expect(recordCronRun).toHaveBeenCalledWith(
      expect.objectContaining({
        cronPath: "/api/alerts/check",
        ok: false,
      }),
    );
  });
});
