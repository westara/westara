import { describe, expect, it } from "vitest";

import {
  buildFeedbackMarkedAnsweredLine,
  compareFeedbackReplyQueue,
  countFeedbackReplyStatuses,
  deriveOpsFeedbackReplyStatus,
  FEEDBACK_DELETION_SOON_MONTHS,
  feedbackMatchesReplyFilters,
  feedbackNoteLooksAnswered,
  isFeedbackDeletionSoon,
  parseFeedbackAnswerProof,
} from "@/lib/ops/feedback-reply-queue-shared";

const NOW = new Date("2026-10-04T12:00:00.000Z");

describe("deriveOpsFeedbackReplyStatus", () => {
  it("is offen when a reply is wanted and nobody has answered", () => {
    expect(
      deriveOpsFeedbackReplyStatus({
        replyRequested: true,
        answeredAt: null,
      }),
    ).toBe("offen");
  });

  it("is beantwortet once an answer stamp exists", () => {
    expect(
      deriveOpsFeedbackReplyStatus({
        replyRequested: true,
        answeredAt: "2026-10-01T00:00:00.000Z",
      }),
    ).toBe("beantwortet");
  });

  it("is keine Antwort gewünscht when no reply was asked and none was sent", () => {
    expect(
      deriveOpsFeedbackReplyStatus({
        replyRequested: false,
        answeredAt: null,
      }),
    ).toBe("keine");
  });
});

describe("parseFeedbackAnswerProof", () => {
  it("reads who and when from a mark line and a mail stamp", () => {
    const note = [
      "Team context",
      buildFeedbackMarkedAnsweredLine({
        actorUserId: "11111111-1111-4111-8111-111111111111",
        now: new Date("2026-09-01T08:00:00.000Z"),
      }),
      "Sent DE · looking_into · 2026-09-02T09:00:00.000Z · 22222222-2222-4222-8222-222222222222",
    ].join("\n");
    expect(feedbackNoteLooksAnswered(note)).toBe(true);
    expect(parseFeedbackAnswerProof(note)).toEqual({
      answeredAt: "2026-09-02T09:00:00.000Z",
      answeredByUserId: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("keeps the marker when the later mail stamp has no actor", () => {
    const note = [
      "Marked answered · 11111111-1111-4111-8111-111111111111 · 2026-09-01T08:00:00.000Z",
      "Sent EN · shipped · 2026-09-03T09:00:00.000Z",
    ].join("\n");
    expect(parseFeedbackAnswerProof(note).answeredByUserId).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(parseFeedbackAnswerProof(note).answeredAt).toBe(
      "2026-09-03T09:00:00.000Z",
    );
  });
});

describe("isFeedbackDeletionSoon", () => {
  it(`flags rows strictly older than ${FEEDBACK_DELETION_SOON_MONTHS} months`, () => {
    expect(isFeedbackDeletionSoon("2025-11-04T12:00:00.000Z", NOW)).toBe(false);
    expect(isFeedbackDeletionSoon("2025-11-03T12:00:00.000Z", NOW)).toBe(true);
    expect(isFeedbackDeletionSoon("2024-10-04T12:00:00.000Z", NOW)).toBe(true);
    expect(isFeedbackDeletionSoon("2026-09-01T12:00:00.000Z", NOW)).toBe(false);
  });
});

describe("feedback reply filters", () => {
  const rows = [
    {
      body: "Der Chart ist leer",
      createdAt: "2026-08-01T00:00:00.000Z",
      replyRequested: true,
      internalNote: null,
      planId: "saas_pro",
      pageUrl: "/accounts/:id/tx",
    },
    {
      body: "Nur eine Notiz",
      createdAt: "2026-09-01T00:00:00.000Z",
      replyRequested: false,
      internalNote:
        "Marked answered · 11111111-1111-4111-8111-111111111111 · 2026-09-02T00:00:00.000Z",
      planId: "saas_family",
      pageUrl: "/bridge",
    },
  ];

  it("matches reply wish, status, plan, path, text, and dates", () => {
    const openRow = rows[0];
    const answeredRow = rows[1];
    if (!openRow || !answeredRow) throw new Error("missing fixture");
    expect(
      feedbackMatchesReplyFilters(openRow, {
        q: "chart",
        replyWish: "yes",
        replyStatus: "offen",
        plan: "saas_pro",
        pagePath: "/accounts/:id",
        from: "2026-07-01",
        to: "2026-08-31",
      }),
    ).toBe(true);
    expect(
      feedbackMatchesReplyFilters(openRow, {
        q: "erika@example.com",
        replyWish: "",
        replyStatus: "",
        plan: "",
        pagePath: "",
        from: "",
        to: "",
      }),
    ).toBe(false);
    expect(
      feedbackMatchesReplyFilters(answeredRow, {
        q: "",
        replyWish: "no",
        replyStatus: "beantwortet",
        plan: "saas_family",
        pagePath: "/bridge",
        from: "",
        to: "",
      }),
    ).toBe(true);
  });
});

describe("compareFeedbackReplyQueue", () => {
  it("sorts offen oldest first and the rest newest first", () => {
    const sorted = [
      {
        id: "new-open",
        replyStatus: "offen" as const,
        createdAt: "2026-09-02T00:00:00.000Z",
      },
      {
        id: "old-open",
        replyStatus: "offen" as const,
        createdAt: "2026-08-01T00:00:00.000Z",
      },
      {
        id: "answered",
        replyStatus: "beantwortet" as const,
        createdAt: "2026-09-10T00:00:00.000Z",
      },
      {
        id: "none",
        replyStatus: "keine" as const,
        createdAt: "2026-07-01T00:00:00.000Z",
      },
    ].sort(compareFeedbackReplyQueue);
    expect(sorted.map((row) => row.id)).toEqual([
      "old-open",
      "new-open",
      "answered",
      "none",
    ]);
    expect(countFeedbackReplyStatuses(sorted)).toEqual({
      offen: 2,
      beantwortet: 1,
      keine: 1,
    });
  });
});
