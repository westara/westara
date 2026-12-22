import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { REFERRAL_SETTLE_CRON_MONITOR } from "./sentry-cron-monitors-shared";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const crons: Array<{ path: string; schedule: string }> = JSON.parse(
  readFileSync(path.join(root, "vercel.json"), "utf8"),
).crons;

describe("sentry cron monitors", () => {
  it("pins the referral settle monitor to the vercel.json schedule", () => {
    const entries = crons.filter(
      (c) => c.path === REFERRAL_SETTLE_CRON_MONITOR.cronPath,
    );
    expect(entries).toHaveLength(1);
    expect(REFERRAL_SETTLE_CRON_MONITOR.config.schedule).toEqual({
      type: "crontab",
      value: entries[0]?.schedule,
    });
    expect(REFERRAL_SETTLE_CRON_MONITOR.config.timezone).toBe("UTC");
  });

  it("uses a slug Sentry accepts", () => {
    expect(REFERRAL_SETTLE_CRON_MONITOR.slug).toMatch(/^[a-z0-9-]+$/);
  });
});
