import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  receivableBalanceWithoutEvent,
  receivableClosingEventId,
} from "@/lib/captain/receivables/receivables-write";

describe("receivable reopen keeps partial marks", () => {
  const events = [
    { id: "payout", kind: "payout", amount: 5000, date: "2026-01-01" },
    { id: "pay", kind: "repayment", amount: 500, date: "2026-02-01" },
    {
      id: "partial",
      kind: "forgiveness",
      amount: 1000,
      date: "2026-03-01",
      createdAt: "2026-03-01T00:00:00.000Z",
    },
    {
      id: "close",
      kind: "forgiveness",
      amount: 3500,
      date: "2026-03-01",
      createdAt: "2026-03-01T00:00:01.000Z",
    },
  ];

  it("drops only the forgiveness that brought the balance to zero", () => {
    const closingId = receivableClosingEventId(events, "forgiveness");
    expect(closingId).toBe("close");
    expect(receivableBalanceWithoutEvent(events, closingId)).toBe(3500);
    expect(receivableBalanceWithoutEvent(events, "partial")).toBe(1000);
  });

  it("drops a single write-off and leaves the repayment", () => {
    const rows = [
      { id: "payout", kind: "payout", amount: 5000, date: "2026-01-01" },
      { id: "pay", kind: "repayment", amount: 1000, date: "2026-02-01" },
      { id: "close", kind: "write_off", amount: 4000, date: "2026-03-01" },
    ];
    expect(receivableClosingEventId(rows, "write_off")).toBe("close");
    expect(receivableBalanceWithoutEvent(rows, "close")).toBe(4000);
  });

  it("falls back to the latest partial when none closed the balance", () => {
    const rows = [
      { id: "payout", kind: "payout", amount: 5000, date: "2026-01-01" },
      { id: "early", kind: "write_off", amount: 100, date: "2026-02-01" },
      { id: "later", kind: "write_off", amount: 200, date: "2026-03-01" },
    ];
    expect(receivableClosingEventId(rows, "write_off")).toBe("later");
  });

  it("deletes that closing event id, not every row of the kind", () => {
    const src = readFileSync(
      path.join(import.meta.dirname, "receivables-write.ts"),
      "utf8",
    );
    const start = src.indexOf("export async function reopenReceivable");
    const body = src.slice(start);
    expect(body).toContain("receivableClosingEventId");
    expect(body).toContain("eq(receivableEvents.id, closingId)");
    expect(body).not.toContain("openBalance: plan.openBalance");
    expect(body).not.toContain("plan.openBalance");
  });
});
