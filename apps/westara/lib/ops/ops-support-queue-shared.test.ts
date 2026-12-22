import { describe, expect, it } from "vitest";

import {
  countOpsSupportQueue,
  type OpsSupportQueueTicket,
  opsSupportBerlinDay,
  opsSupportEmptyCopy,
  opsSupportPreview,
  opsSupportQueueNeighbor,
  opsSupportSeverity,
  opsSupportSlaChip,
  opsSupportStatusAppearance,
  parseOpsSupportQueueView,
  selectOpsSupportQueue,
  sortOpsSupportQueue,
} from "@/lib/ops/ops-support-queue-shared";

function ticket(
  overrides: Partial<OpsSupportQueueTicket> = {},
): OpsSupportQueueTicket {
  return {
    ref: "W-1",
    status: "open",
    severity: null,
    category: "bug",
    subject: "Import",
    email: "lena@example.org",
    name: "Lena B.",
    planHint: "solo",
    createdAt: "2026-10-16T08:00:00.000Z",
    lastActivityAt: "2026-10-18T09:00:00.000Z",
    slaDueAt: "2026-10-20T08:00:00.000Z",
    firstReplyAt: null,
    preview: "Hallo",
    ...overrides,
  };
}

/** Monday 19 Oct 2026, 12:00 in Berlin (CEST). */
const MONDAY = new Date("2026-10-19T10:00:00.000Z");

describe("opsSupportBerlinDay", () => {
  it("uses the Berlin calendar across UTC midnight", () => {
    // 22:30 UTC is 00:30 the next day in Berlin during CEST.
    expect(opsSupportBerlinDay(new Date("2026-10-20T22:30:00.000Z"))).toBe(
      "2026-10-21",
    );
  });
});

describe("opsSupportSlaChip", () => {
  it("names the Berlin day, not the hour", () => {
    expect(
      opsSupportSlaChip(
        ticket({ slaDueAt: "2026-10-19T16:00:00.000Z" }),
        MONDAY,
      ).label,
    ).toBe("Due today");
    expect(
      opsSupportSlaChip(
        ticket({ slaDueAt: "2026-10-20T08:00:00.000Z" }),
        MONDAY,
      ).label,
    ).toBe("Due tomorrow");
    expect(
      opsSupportSlaChip(
        ticket({ slaDueAt: "2026-10-22T08:00:00.000Z" }),
        MONDAY,
      ).label,
    ).toBe("Due Thu, Oct 22");
    expect(
      opsSupportSlaChip(
        ticket({ slaDueAt: "2026-10-18T08:00:00.000Z" }),
        MONDAY,
      ),
    ).toEqual({ label: "Overdue", tone: "overdue" });
  });

  it("treats a Berlin-yesterday due date as overdue after UTC midnight", () => {
    const justAfterMidnight = new Date("2026-10-20T22:30:00.000Z");
    expect(
      opsSupportSlaChip(
        ticket({ slaDueAt: "2026-10-20T21:00:00.000Z" }),
        justAfterMidnight,
      ).label,
    ).toBe("Overdue");
  });

  it("pauses the chip while waiting, and stops it after the first reply", () => {
    expect(
      opsSupportSlaChip(
        ticket({
          status: "waiting",
          slaDueAt: "2026-10-18T08:00:00.000Z",
        }),
        MONDAY,
      ),
    ).toEqual({ label: "Waiting on user", tone: "waiting" });
    expect(
      opsSupportSlaChip(
        ticket({ firstReplyAt: "2026-10-18T09:00:00.000Z" }),
        MONDAY,
      ),
    ).toEqual({ label: "Replied", tone: "replied" });
  });
});

describe("opsSupportStatusAppearance", () => {
  it("gives Waiting its own chip so it does not match Open", () => {
    expect(opsSupportStatusAppearance("open")).toBe("status");
    expect(opsSupportStatusAppearance("waiting")).toBe("accent");
    expect(opsSupportStatusAppearance("closed")).toBe("status");
  });
});

describe("selectOpsSupportQueue", () => {
  const rows = [
    ticket({
      ref: "due",
      slaDueAt: "2026-10-19T16:00:00.000Z",
      severity: "S0",
    }),
    ticket({
      ref: "later",
      slaDueAt: "2026-10-22T08:00:00.000Z",
      severity: "S2",
    }),
    ticket({
      ref: "waiting",
      status: "waiting",
      slaDueAt: "2026-10-18T08:00:00.000Z",
      severity: "S1",
      category: "privacy",
    }),
    ticket({
      ref: "replied",
      firstReplyAt: "2026-10-18T09:00:00.000Z",
      category: "privacy",
    }),
  ];

  it("keeps due today to open tickets with no first reply", () => {
    expect(
      selectOpsSupportQueue(rows, "due", MONDAY).map((row) => row.ref),
    ).toEqual(["due"]);
  });

  it("counts S0–S1, privacy, and every open ticket on their own", () => {
    expect(countOpsSupportQueue(rows, MONDAY)).toEqual({
      due: 1,
      urgent: 2,
      privacy: 2,
      open: 4,
    });
  });

  it("sorts unanswered tickets ahead of a reply with an earlier due date", () => {
    expect(sortOpsSupportQueue(rows).map((row) => row.ref)).toEqual([
      "waiting",
      "due",
      "later",
      "replied",
    ]);
  });
});

describe("queue chrome", () => {
  it("moves one ticket with j and k and stops at the ends", () => {
    expect(opsSupportQueueNeighbor(["W-1", "W-2", "W-3"], "W-2", 1)).toBe(
      "W-3",
    );
    expect(opsSupportQueueNeighbor(["W-1", "W-2", "W-3"], "W-2", -1)).toBe(
      "W-1",
    );
    expect(opsSupportQueueNeighbor(["W-1", "W-2"], "W-2", 1)).toBeNull();
    expect(opsSupportQueueNeighbor(["W-1"], "W-9", 1)).toBeNull();
  });

  it("defaults an unknown view to Due today", () => {
    expect(parseOpsSupportQueueView(null)).toBe("due");
    expect(parseOpsSupportQueueView("channel")).toBe("due");
    expect(parseOpsSupportQueueView("privacy")).toBe("privacy");
  });

  it("ignores a severity that triage has not set", () => {
    expect(opsSupportSeverity(null)).toBeNull();
    expect(opsSupportSeverity("urgent")).toBeNull();
    expect(opsSupportSeverity("S0")).toBe("S0");
  });

  it("collapses the preview to one capped line", () => {
    expect(opsSupportPreview(" Hallo\n\nWelt ")).toBe("Hallo Welt");
    const long = "a".repeat(180);
    expect(opsSupportPreview(long)).toHaveLength(140);
    expect(opsSupportPreview(long).endsWith("…")).toBe(true);
  });

  it("uses the quiet empty state only when nothing is open", () => {
    expect(
      opsSupportEmptyCopy("due", { due: 0, urgent: 0, privacy: 0, open: 0 }),
    ).toEqual({
      title: "No open tickets",
      message: "New tickets from Hilfe & Kontakt land here.",
    });
    expect(
      opsSupportEmptyCopy("due", { due: 0, urgent: 1, privacy: 0, open: 2 }),
    ).toEqual({
      title: "Nothing due today",
      message: "Other open tickets are in All open.",
    });
    expect(
      opsSupportEmptyCopy("open", { due: 1, urgent: 0, privacy: 0, open: 1 }),
    ).toBeNull();
  });
});
