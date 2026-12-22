import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildOpsFeedbackListPath,
  computeFeedbackSlaFromItems,
  feedbackAgeHours,
  feedbackLateLabel,
  OPS_FEEDBACK_DEFAULT_FILTERS,
  OPS_FEEDBACK_STATUS_HINTS,
  parseOpsFeedbackFiltersFromSearchParams,
  serializeOpsFeedbackFiltersToSearchParams,
  staffFeedbackReplyRecipient,
  staffMayReplyToFeedback,
} from "@/lib/ops/feedback-inbox-shared";

const appRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function readAppFile(relative: string): string {
  return readFileSync(path.join(appRoot, relative), "utf8");
}

describe("staffMayReplyToFeedback", () => {
  it("allows a reply only when the captain asked", () => {
    expect(staffMayReplyToFeedback(true)).toBe(true);
    expect(staffMayReplyToFeedback(false)).toBe(false);
    expect(staffMayReplyToFeedback(null)).toBe(false);
    expect(staffMayReplyToFeedback(undefined)).toBe(false);
  });
});

describe("staffFeedbackReplyRecipient", () => {
  it("returns the account email only when a reply was requested", () => {
    expect(
      staffFeedbackReplyRecipient({
        replyRequested: true,
        userEmail: "  erika@example.com ",
      }),
    ).toBe("erika@example.com");
    expect(
      staffFeedbackReplyRecipient({
        replyRequested: false,
        userEmail: "erika@example.com",
      }),
    ).toBeNull();
    expect(
      staffFeedbackReplyRecipient({
        replyRequested: null,
        userEmail: "erika@example.com",
      }),
    ).toBeNull();
    expect(
      staffFeedbackReplyRecipient({
        replyRequested: true,
        userEmail: "not-an-email",
      }),
    ).toBeNull();
    expect(
      staffFeedbackReplyRecipient({
        replyRequested: true,
        userEmail: null,
      }),
    ).toBeNull();
  });

  it("keeps the detail sheet and care actions on that same recipient", () => {
    const sheet = readAppFile(
      "components/ops/feedback/feedback-detail-sheet.tsx",
    );
    const care = readAppFile(
      "components/ops/feedback/feedback-care-actions.tsx",
    );
    const reply = readAppFile("lib/ops/feedback-reply.ts");
    expect(sheet).toContain("staffFeedbackReplyRecipient");
    expect(sheet).not.toMatch(/mailto:\$\{detail\.userEmail\}/);
    expect(care).toContain("staffFeedbackReplyRecipient");
    expect(reply).toContain("staffFeedbackReplyRecipient");
  });
});

describe("computeFeedbackSlaFromItems", () => {
  const now = new Date("2026-07-27T12:00:00.000Z");

  it("counts stale new and open rows", () => {
    const summary = computeFeedbackSlaFromItems(
      [
        {
          createdAt: "2026-07-20T12:00:00.000Z",
          status: "new",
        },
        {
          createdAt: "2026-07-27T10:00:00.000Z",
          status: "new",
        },
        {
          createdAt: "2026-07-01T12:00:00.000Z",
          status: "triaged",
        },
        {
          createdAt: "2026-07-26T12:00:00.000Z",
          status: "resolved",
        },
      ],
      now,
    );
    expect(summary.newCount).toBe(2);
    expect(summary.newOlderThan48h).toBe(1);
    expect(summary.openCount).toBe(3);
    expect(summary.openOlderThan7d).toBe(2);
  });

  it("marks the same rows the counters use", () => {
    expect(
      feedbackLateLabel(
        { createdAt: "2026-07-20T12:00:00.000Z", status: "new" },
        now,
      ),
    ).toBe("Open more than 7 days");
    expect(
      feedbackLateLabel(
        { createdAt: "2026-07-24T12:00:00.000Z", status: "new" },
        now,
      ),
    ).toBe("New more than 2 days");
    expect(
      feedbackLateLabel(
        { createdAt: "2026-07-01T12:00:00.000Z", status: "triaged" },
        now,
      ),
    ).toBe("Open more than 7 days");
    expect(
      feedbackLateLabel(
        { createdAt: "2026-07-01T12:00:00.000Z", status: "wont_fix" },
        now,
      ),
    ).toBeNull();
    expect(
      feedbackLateLabel(
        { createdAt: "2026-07-27T10:00:00.000Z", status: "new" },
        now,
      ),
    ).toBeNull();
  });
});

describe("OPS_FEEDBACK_STATUS_HINTS", () => {
  it("explains triaged without renaming the label", () => {
    expect(OPS_FEEDBACK_STATUS_HINTS.triaged).toMatch(/still open/i);
    expect(OPS_FEEDBACK_STATUS_HINTS.triaged).not.toMatch(/\.$/);
  });
});

describe("feedbackAgeHours", () => {
  it("returns non-negative hours", () => {
    const now = new Date("2026-07-27T12:00:00.000Z");
    expect(feedbackAgeHours("2026-07-27T10:00:00.000Z", now)).toBe(2);
  });
});

describe("ops feedback filter URL sync", () => {
  it("defaults omitted status to all", () => {
    const filters = parseOpsFeedbackFiltersFromSearchParams(
      new URLSearchParams(),
    );
    expect(filters).toEqual(OPS_FEEDBACK_DEFAULT_FILTERS);
    expect(filters.status).toBe("");
  });

  it("parses status=all as empty status", () => {
    const filters = parseOpsFeedbackFiltersFromSearchParams(
      new URLSearchParams("status=all&negativeOnly=1"),
    );
    expect(filters.status).toBe("");
    expect(filters.negativeOnly).toBe(true);
  });

  it("omits default all status from serialization", () => {
    const params = serializeOpsFeedbackFiltersToSearchParams(
      OPS_FEEDBACK_DEFAULT_FILTERS,
    );
    expect(params.toString()).toBe("");
  });

  it("serializes new status and detail id", () => {
    const path = buildOpsFeedbackListPath(
      { ...OPS_FEEDBACK_DEFAULT_FILTERS, status: "new", q: "a@b.c" },
      { id: "fb-1" },
    );
    expect(path).toContain("status=new");
    expect(path).toContain("q=a%40b.c");
    expect(path).toContain("id=fb-1");
  });

  it("round-trips non-default filters", () => {
    const original = {
      ...OPS_FEEDBACK_DEFAULT_FILTERS,
      status: "triaged",
      topic: "bug",
      hasScreenshot: true,
      from: "2026-07-01",
    };
    const params = serializeOpsFeedbackFiltersToSearchParams(original);
    expect(parseOpsFeedbackFiltersFromSearchParams(params)).toEqual(original);
  });

  it("drops invalid status/topic/date so list API never sticky-400s", () => {
    const filters = parseOpsFeedbackFiltersFromSearchParams(
      new URLSearchParams("status=nope&topic=zzz&from=yesterday&sentiment=😀"),
    );
    expect(filters.status).toBe("");
    expect(filters.topic).toBe("");
    expect(filters.from).toBe("");
    expect(filters.sentiment).toBe("");
  });
});
