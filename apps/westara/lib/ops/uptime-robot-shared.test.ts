import { describe, expect, it } from "vitest";

import {
  UPTIMEROBOT_DASHBOARD_LABEL,
  UPTIMEROBOT_DASHBOARD_URL,
  uptimeRobotDashboardLinkAriaLabel,
  WESTARA_PRODUCTION_HEALTH_URL,
} from "@/lib/ops/uptime-robot-shared";

describe("uptime-robot-shared", () => {
  it("uses https dashboard and production health URLs", () => {
    expect(UPTIMEROBOT_DASHBOARD_URL).toMatch(
      /^https:\/\/dashboard\.uptimerobot\.com\/?$/,
    );
    expect(WESTARA_PRODUCTION_HEALTH_URL).toBe(
      "https://app.westara.io/api/health/live",
    );
    expect(UPTIMEROBOT_DASHBOARD_LABEL).toBe("UptimeRobot");
  });

  it("labels the deep link for assistive tech", () => {
    expect(uptimeRobotDashboardLinkAriaLabel()).toMatch(/UptimeRobot/i);
    expect(uptimeRobotDashboardLinkAriaLabel()).toMatch(/external/i);
  });
});
