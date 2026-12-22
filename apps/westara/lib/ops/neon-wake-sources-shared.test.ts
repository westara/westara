import { describe, expect, it } from "vitest";

import {
  defaultUptimeRobotMonitorUrl,
  NEON_WAKE_CRONS,
  uptimeRobotHitsLiveProbe,
} from "./neon-wake-sources-shared";

describe("neon wake sources", () => {
  it("treats /api/health/live as the no-DB probe", () => {
    expect(
      uptimeRobotHitsLiveProbe("https://app.westara.io/api/health/live"),
    ).toBe(true);
    expect(uptimeRobotHitsLiveProbe("https://app.westara.io/api/health")).toBe(
      false,
    );
    expect(defaultUptimeRobotMonitorUrl()).toContain("/api/health/live");
  });

  it("lists price refresh as a 30-minute day / 3-hour night wake", () => {
    const prices = NEON_WAKE_CRONS.find(
      (c) => c.path === "/api/prices/refresh",
    );
    expect(prices?.schedule).toMatch(/:00\/:30/);
    expect(prices?.schedule).toMatch(/22:00 \+ 01:00/);
  });

  it("includes BTCPay lifecycle and signup-trial expire", () => {
    expect(
      NEON_WAKE_CRONS.some(
        (c) => c.path === "/api/billing/btcpay/lifecycle-cron",
      ),
    ).toBe(true);
    expect(
      NEON_WAKE_CRONS.some(
        (c) => c.path === "/api/billing/signup-trial/expire-cron",
      ),
    ).toBe(true);
    expect(
      NEON_WAKE_CRONS.some((c) => c.path === "/api/referral/settle-cron"),
    ).toBe(true);
  });
});
