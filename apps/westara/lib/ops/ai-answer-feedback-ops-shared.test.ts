import { describe, expect, it } from "vitest";

import {
  aggregateAiFeedbackOpsReport,
  parseAiFeedbackAuditRow,
} from "@/lib/ops/ai-answer-feedback-ops-shared";

const NOW = new Date("2026-10-08T12:00:00.000Z");

function row(
  id: number,
  daysAgo: number,
  meta: Record<string, unknown>,
): { id: number; createdAt: Date; metadata: unknown } {
  const createdAt = new Date(NOW);
  createdAt.setUTCDate(createdAt.getUTCDate() - daysAgo);
  return { id, createdAt, metadata: meta };
}

describe("parseAiFeedbackAuditRow", () => {
  it("accepts valid metadata", () => {
    const parsed = parseAiFeedbackAuditRow(
      row(1, 0, {
        task: "chat",
        rating: "up",
        fingerprintHash: "a1b2c3d4",
      }),
    );
    expect(parsed?.task).toBe("chat");
    expect(parsed?.rating).toBe("up");
    expect(parsed?.fingerprintHash).toBe("a1b2c3d4");
  });

  it("truncates reason text at 80 characters", () => {
    const long = "x".repeat(100);
    const parsed = parseAiFeedbackAuditRow(
      row(20, 0, {
        task: "chat",
        rating: "down",
        fingerprintHash: "a1b2c3d4",
        reasonNote: long,
      }),
    );
    expect(parsed?.reasonNoteTruncated).toHaveLength(81);
    expect(parsed?.reasonNoteTruncated?.endsWith("…")).toBe(true);
  });

  it("rejects forbidden or malformed metadata", () => {
    expect(
      parseAiFeedbackAuditRow(
        row(2, 0, {
          task: "chat",
          rating: "up",
          fingerprintHash: "short",
        }),
      ),
    ).toBeNull();
    expect(
      parseAiFeedbackAuditRow(
        row(3, 0, {
          task: "unknown",
          rating: "up",
          fingerprintHash: "a1b2c3d4",
        }),
      ),
    ).toBeNull();
  });
});

describe("aggregateAiFeedbackOpsReport", () => {
  it("counts per task and down share for 7 and 30 day windows", () => {
    const report = aggregateAiFeedbackOpsReport({
      generatedAt: NOW,
      now: NOW,
      rows: [
        row(10, 2, {
          task: "chat",
          rating: "up",
          fingerprintHash: "11111111",
        }),
        row(11, 3, {
          task: "chat",
          rating: "down",
          fingerprintHash: "22222222",
          reasonCategory: "wrong_number",
        }),
        row(12, 5, {
          task: "overview_insights",
          rating: "down",
          fingerprintHash: "33333333",
        }),
        row(13, 20, {
          task: "insights",
          rating: "up",
          fingerprintHash: "44444444",
        }),
        row(14, 40, {
          task: "explain_kpi",
          rating: "down",
          fingerprintHash: "55555555",
        }),
        row(15, 1, {
          task: "chat",
          rating: "nope",
          fingerprintHash: "66666666",
        }),
      ],
    });

    const w7 = report.windows.find((w) => w.windowDays === 7);
    const w30 = report.windows.find((w) => w.windowDays === 30);
    expect(w7?.totals).toEqual({ up: 1, down: 2, total: 3, downShare: 2 / 3 });
    expect(w30?.totals).toEqual({ up: 2, down: 2, total: 4, downShare: 0.5 });

    const chat7 = w7?.byTask.find((t) => t.task === "chat");
    expect(chat7).toMatchObject({ up: 1, down: 1, total: 2, downShare: 0.5 });

    expect(report.recent).toHaveLength(4);
    expect(report.recent[0]?.id).toBe(10);
    expect(report.skippedInvalidRows).toBe(1);
  });
});
