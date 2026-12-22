import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  addCalendarMonthsUtc,
  FEEDBACK_DUE_SQL,
  isFeedbackDueForPurge,
} from "@/lib/captain/feedback/feedback-retention-shared";

const appRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

describe("feedback retention cutoff", () => {
  it("deletes 12 calendar months after creation and not before", () => {
    const createdAt = new Date("2025-03-15T10:00:00.000Z");
    expect(
      isFeedbackDueForPurge(createdAt, new Date("2026-03-15T09:59:59.999Z")),
    ).toBe(false);
    expect(
      isFeedbackDueForPurge(createdAt, new Date("2026-03-15T10:00:00.000Z")),
    ).toBe(true);
  });

  it("clamps a short month the way Postgres interval does", () => {
    expect(
      addCalendarMonthsUtc(
        new Date("2025-01-31T08:00:00.000Z"),
        1,
      ).toISOString(),
    ).toBe("2025-02-28T08:00:00.000Z");
    const leap = new Date("2024-02-29T12:00:00.000Z");
    expect(addCalendarMonthsUtc(leap, 12).toISOString()).toBe(
      "2025-02-28T12:00:00.000Z",
    );
    expect(
      isFeedbackDueForPurge(leap, new Date("2025-02-28T11:59:59.999Z")),
    ).toBe(false);
    expect(
      isFeedbackDueForPurge(leap, new Date("2025-02-28T12:00:00.000Z")),
    ).toBe(true);
  });

  it("uses a 12 month interval in the purge statement", () => {
    expect(FEEDBACK_DUE_SQL).toContain("interval '12 months'");
    expect(FEEDBACK_DUE_SQL).toContain("$NOW");
  });

  it("records the feedback purge cron the way session cleanup does", () => {
    const vercel = readFileSync(path.join(appRoot, "vercel.json"), "utf8");
    const cronAuth = readFileSync(
      path.join(appRoot, "lib/cron-auth.ts"),
      "utf8",
    );
    const actions = readFileSync(
      path.join(appRoot, "lib/cron/cron-run-audit-shared.ts"),
      "utf8",
    );
    expect(vercel).toContain('"/api/feedback/purge-cron"');
    expect(vercel).toContain('"schedule": "45 4 * * *"');
    expect(cronAuth).toContain('"/api/feedback/purge-cron"');
    expect(actions).toContain(
      '"/api/feedback/purge-cron": "cron.feedback_purge"',
    );
    expect(actions).toContain(
      '"/api/comms/notes-consent-purge-cron": "cron.notes_consent_purge"',
    );
  });
});
