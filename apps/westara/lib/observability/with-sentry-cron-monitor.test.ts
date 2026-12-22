import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const captureCheckIn = vi.hoisted(() => vi.fn(() => "check-in-1"));
const flush = vi.hoisted(() => vi.fn(async () => true));

vi.mock("@sentry/nextjs", () => ({ captureCheckIn, flush }));

import { REFERRAL_SETTLE_CRON_MONITOR } from "@/lib/observability/sentry-cron-monitors-shared";
import { withSentryCronMonitor } from "@/lib/observability/with-sentry-cron-monitor";

describe("withSentryCronMonitor", () => {
  afterEach(() => {
    captureCheckIn.mockClear();
    flush.mockClear();
    vi.unstubAllEnvs();
  });

  it("runs the job without check-ins when the DSN is unset", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    await expect(
      withSentryCronMonitor(REFERRAL_SETTLE_CRON_MONITOR, async () => 7),
    ).resolves.toBe(7);
    expect(captureCheckIn).not.toHaveBeenCalled();
  });

  it("sends in_progress with the monitor config, then ok, and flushes", async () => {
    vi.stubEnv("SENTRY_DSN", "https://public@sentry.test/1");
    const result = await withSentryCronMonitor(
      REFERRAL_SETTLE_CRON_MONITOR,
      async () => ({ errors: 0 }),
      { isFailure: (r) => r.errors > 0 },
    );
    expect(result).toEqual({ errors: 0 });
    expect(captureCheckIn).toHaveBeenNthCalledWith(
      1,
      { monitorSlug: "referral-reward-settle", status: "in_progress" },
      REFERRAL_SETTLE_CRON_MONITOR.config,
    );
    expect(captureCheckIn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        monitorSlug: "referral-reward-settle",
        status: "ok",
        checkInId: "check-in-1",
        duration: expect.any(Number),
      }),
      REFERRAL_SETTLE_CRON_MONITOR.config,
    );
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("marks a handled partial failure as error and still returns the result", async () => {
    vi.stubEnv("SENTRY_DSN", "https://public@sentry.test/1");
    const result = await withSentryCronMonitor(
      REFERRAL_SETTLE_CRON_MONITOR,
      async () => ({ errors: 2 }),
      { isFailure: (r) => r.errors > 0 },
    );
    expect(result).toEqual({ errors: 2 });
    expect(captureCheckIn).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "error", checkInId: "check-in-1" }),
      REFERRAL_SETTLE_CRON_MONITOR.config,
    );
  });

  it("sends error and rethrows when the job throws", async () => {
    vi.stubEnv("SENTRY_DSN", "https://public@sentry.test/1");
    await expect(
      withSentryCronMonitor(REFERRAL_SETTLE_CRON_MONITOR, async () => {
        throw new Error("neon down");
      }),
    ).rejects.toThrow("neon down");
    expect(captureCheckIn).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "error" }),
      REFERRAL_SETTLE_CRON_MONITOR.config,
    );
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("never fails the job when Sentry itself throws", async () => {
    vi.stubEnv("SENTRY_DSN", "https://public@sentry.test/1");
    captureCheckIn.mockImplementationOnce(() => {
      throw new Error("sdk broke");
    });
    await expect(
      withSentryCronMonitor(REFERRAL_SETTLE_CRON_MONITOR, async () => "done"),
    ).resolves.toBe("done");

    flush.mockRejectedValueOnce(new Error("flush broke"));
    await expect(
      withSentryCronMonitor(REFERRAL_SETTLE_CRON_MONITOR, async () => "done"),
    ).resolves.toBe("done");
  });
});
