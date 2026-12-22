import { describe, expect, it } from "vitest";

import {
  opsSupportSlaChip,
  summarizeOpsSupportDigest,
} from "@/lib/ops/ops-support-queue-shared";
import {
  isOpsSupportRef,
  type OpsSupportTicketMessage,
  opsSupportHistory,
  opsSupportHouseholdPath,
  opsSupportMessageByline,
  opsSupportPrivacyDueDay,
  opsSupportPrivacyNotice,
  opsSupportQueuePath,
  opsSupportThread,
  opsSupportTicketPath,
  opsSupportTriagePlan,
  parseOpsSupportTriage,
} from "@/lib/ops/ops-support-ticket-shared";

const MONDAY = new Date("2026-10-19T10:00:00.000Z");

function message(
  overrides: Partial<OpsSupportTicketMessage> = {},
): OpsSupportTicketMessage {
  return {
    id: "m-1",
    kind: "inbound",
    body: "Hallo",
    createdAt: "2026-10-18T20:00:00.000Z",
    sentAt: null,
    authorName: null,
    ...overrides,
  };
}

describe("support ticket paths", () => {
  it("accepts a W- ref and rejects anything else", () => {
    expect(isOpsSupportRef("W-1234")).toBe(true);
    expect(isOpsSupportRef("w-1")).toBe(false);
    expect(isOpsSupportRef("W-")).toBe(false);
    expect(isOpsSupportRef("../ops")).toBe(false);
  });

  it("keeps Due today free of a query and carries the other views", () => {
    expect(opsSupportQueuePath("due")).toBe("/ops/support");
    expect(opsSupportTicketPath("W-12", "due")).toBe("/ops/support/W-12");
    expect(opsSupportTicketPath("W-12", "privacy")).toBe(
      "/ops/support/W-12?view=privacy",
    );
    expect(opsSupportQueuePath("urgent")).toBe("/ops/support?view=urgent");
  });

  it("links a household to the tenant support tab", () => {
    expect(
      opsSupportHouseholdPath("22222222-2222-4222-8222-222222222222"),
    ).toBe("/ops/search/22222222-2222-4222-8222-222222222222?tab=support");
    expect(
      opsSupportHouseholdPath("22222222-2222-4222-8222-222222222222", "W-12"),
    ).toBe(
      "/ops/search/22222222-2222-4222-8222-222222222222?tab=support&ticket=W-12",
    );
    expect(opsSupportHouseholdPath(null)).toBeNull();
    expect(opsSupportHouseholdPath("not-a-household")).toBeNull();
  });
});

describe("support ticket thread", () => {
  it("names the requester on inbound and the author on a note", () => {
    expect(opsSupportMessageByline(message(), "Lena B.")).toBe("Lena B.");
    expect(
      opsSupportMessageByline(
        message({ kind: "note", authorName: "Mario" }),
        "Lena B.",
      ),
    ).toBe("Mario");
    expect(
      opsSupportMessageByline(message({ kind: "outbound" }), "Lena B."),
    ).toBe("System");
  });

  it("places the auto-confirmation in time, after a message at the same instant", () => {
    const thread = opsSupportThread({
      confirmationSentAt: "2026-10-18T21:14:00.000Z",
      messages: [
        message({ id: "later", createdAt: "2026-10-19T08:00:00.000Z" }),
        message({
          id: "same",
          createdAt: "2026-10-18T21:14:00.000Z",
        }),
      ],
    });
    expect(
      thread.map((entry) =>
        entry.type === "message" ? entry.message.id : "confirmation",
      ),
    ).toEqual(["same", "confirmation", "later"]);
  });

  it("keeps triage events in the thread and lists History newest first", () => {
    const detail = {
      confirmationSentAt: null,
      messages: [
        message({ id: "in" }),
        message({
          id: "old",
          kind: "event",
          body: "Set status to Waiting.",
          createdAt: "2026-10-19T07:00:00.000Z",
          authorName: "Mario",
        }),
        message({
          id: "new",
          kind: "event",
          body: "Set severity to S1.",
          createdAt: "2026-10-19T08:00:00.000Z",
          authorName: "Mario",
        }),
      ],
    };
    const thread = opsSupportThread(detail);
    expect(
      thread.map((entry) =>
        entry.type === "message" ? entry.message.id : "confirmation",
      ),
    ).toEqual(["in", "old", "new"]);
    expect(opsSupportHistory(detail).map((entry) => entry.id)).toEqual([
      "new",
      "old",
    ]);
  });

  it("plans a status and severity change, and confirms closing", () => {
    expect(
      opsSupportTriagePlan(
        { status: "open", severity: null },
        { status: "waiting", severity: "S1" },
      ),
    ).toEqual({
      changed: true,
      confirm: null,
      eventBody: "Set status to Waiting. Set severity to S1.",
      closedAt: "keep",
    });
    expect(
      opsSupportTriagePlan(
        { status: "open", severity: "S2" },
        { status: "closed", severity: "S2" },
      ).confirm,
    ).toBe("close");
    expect(
      opsSupportTriagePlan(
        { status: "closed", severity: null },
        { status: "open", severity: null },
      ),
    ).toMatchObject({ confirm: "reopen", closedAt: "clear" });
    expect(
      opsSupportTriagePlan(
        { status: "open", severity: "S0" },
        { status: "open", severity: null },
      ).eventBody,
    ).toBe("Cleared severity.");
    expect(
      opsSupportTriagePlan(
        { status: "open", severity: null },
        { status: "open", severity: null },
      ).changed,
    ).toBe(false);
    expect(parseOpsSupportTriage({ status: "spam", severity: null })).toEqual({
      status: "spam",
      severity: null,
    });
    expect(
      parseOpsSupportTriage({ status: "nope", severity: "S0" }),
    ).toBeNull();
  });

  it("counts a privacy resolution as one Berlin calendar month", () => {
    expect(opsSupportPrivacyDueDay("2026-10-14T10:00:00.000Z")).toBe(
      "2026-11-14",
    );
    expect(opsSupportPrivacyDueDay("2026-01-31T11:00:00.000Z")).toBe(
      "2026-02-28",
    );
    expect(opsSupportPrivacyNotice("2026-10-14T10:00:00.000Z")).toBe(
      "Privacy request. Resolution due Sat, Nov 14, 2026 (received Wed, Oct 14, 2026, plus 1 calendar month). Internal only.",
    );
  });

  it("summarizes the queue for the bot without ticket text", () => {
    const summary = summarizeOpsSupportDigest(
      [
        {
          status: "open",
          severity: "S0",
          category: "bug",
          createdAt: "2026-10-18T08:00:00.000Z",
          slaDueAt: "2026-10-19T08:00:00.000Z",
          firstReplyAt: null,
        },
        {
          status: "waiting",
          severity: "S1",
          category: "privacy",
          createdAt: "2026-10-17T08:00:00.000Z",
          slaDueAt: "2026-10-18T08:00:00.000Z",
          firstReplyAt: null,
        },
      ],
      MONDAY,
    );
    expect(summary).toEqual({
      due: 1,
      open: 2,
      urgent: 2,
      privacy: 1,
      oldestUnansweredAt: "2026-10-18T08:00:00.000Z",
    });
  });

  it("stops the SLA chip once the ticket is closed or spam", () => {
    expect(
      opsSupportSlaChip(
        {
          status: "closed",
          slaDueAt: "2026-10-18T08:00:00.000Z",
          firstReplyAt: null,
        },
        MONDAY,
      ),
    ).toEqual({ label: "Closed", tone: "later" });
    expect(
      opsSupportSlaChip(
        {
          status: "spam",
          slaDueAt: "2026-10-18T08:00:00.000Z",
          firstReplyAt: null,
        },
        MONDAY,
      ).label,
    ).toBe("Spam");
  });
});
