import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  isSignupAttributionDueForPurge,
  SIGNUP_ATTRIBUTION_DUE_SQL,
  SIGNUP_ATTRIBUTION_RETENTION_MONTHS,
} from "@/lib/captain/auth/signup-attribution-retention-shared";

const appRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const read = (rel: string) => readFileSync(path.join(appRoot, rel), "utf8");

describe("signup attribution retention cutoff", () => {
  it("purges 7 days before 12 calendar months so a weekly run never exceeds them", () => {
    expect(SIGNUP_ATTRIBUTION_RETENTION_MONTHS).toBe(12);
    const createdAt = new Date("2025-10-11T09:30:00.000Z");
    expect(
      isSignupAttributionDueForPurge(
        createdAt,
        new Date("2026-10-04T09:29:59.999Z"),
      ),
    ).toBe(false);
    expect(
      isSignupAttributionDueForPurge(
        createdAt,
        new Date("2026-10-04T09:30:00.000Z"),
      ),
    ).toBe(true);
    expect(
      isSignupAttributionDueForPurge(
        createdAt,
        new Date("2026-03-01T00:00:00.000Z"),
      ),
    ).toBe(false);
  });

  it("clamps a leap day the way Postgres interval does", () => {
    const leap = new Date("2024-02-29T12:00:00.000Z");
    expect(
      isSignupAttributionDueForPurge(
        leap,
        new Date("2025-02-21T11:59:59.999Z"),
      ),
    ).toBe(false);
    expect(
      isSignupAttributionDueForPurge(
        leap,
        new Date("2025-02-21T12:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("never purges on an invalid date", () => {
    expect(isSignupAttributionDueForPurge(new Date("nope"), new Date())).toBe(
      false,
    );
    expect(isSignupAttributionDueForPurge(new Date(0), new Date("nope"))).toBe(
      false,
    );
  });

  it("purges by created_at with a 12 month interval minus 7 days", () => {
    expect(SIGNUP_ATTRIBUTION_DUE_SQL).toBe(
      "created_at + interval '12 months' - interval '7 days' <= $NOW",
    );
  });

  it("logs and audits a deleted count only, never row contents", () => {
    const route = read("app/api/auth/signup-attribution-purge-cron/route.ts");
    const purge = read("lib/captain/auth/signup-attribution-retention.ts");
    expect(route).toContain("isCronAuthorized(request)");
    expect(route).toContain("deleted: result.deleted");
    for (const field of ["ref:", "utm", "userId"]) {
      expect(route).not.toContain(field);
    }
    expect(purge).not.toContain("logger");
    expect(purge).toContain(
      ".returning({ userId: signupAttributions.userId })",
    );
  });

  it("registers the cron path, audit action, and weekly Monday schedule", () => {
    expect(read("vercel.json")).toContain(
      '"/api/auth/signup-attribution-purge-cron"',
    );
    expect(read("vercel.json")).toContain('"schedule": "50 4 * * 1"');
    expect(read("lib/cron-auth.ts")).toContain(
      '"/api/auth/signup-attribution-purge-cron"',
    );
    expect(read("lib/cron/cron-run-audit-shared.ts")).toContain(
      '"/api/auth/signup-attribution-purge-cron": "cron.signup_attribution_purge"',
    );
  });
});
