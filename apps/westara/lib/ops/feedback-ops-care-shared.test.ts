import { describe, expect, it } from "vitest";

import { buildErrorFeedbackSubmitBody } from "@/lib/captain/feedback/error-feedback-shared";
import {
  assembleFeedbackReplyBody,
  buildFeedbackClaimNoteLine,
  buildFeedbackReplyAppendix,
  buildFeedbackReplyBody,
  buildFeedbackReplyEmailHtml,
  buildFeedbackReplyMailto,
  buildFeedbackReplyMessage,
  buildFeedbackReplySentNoteLine,
  buildFeedbackReplySubject,
  FEEDBACK_REPLY_COOLDOWN_MS,
  feedbackNoteHasClaim,
  feedbackOpsListPreview,
  feedbackPageAreaLabel,
  feedbackReplyIsInCooldown,
  feedbackReplySendBlocked,
  formatFeedbackListPageCell,
  latestFeedbackReplySentAt,
  mergeFeedbackInternalNote,
  mergeIncomingReplyStamps,
  parseFeedbackBodyForOps,
  pickNextOpenFeedbackId,
  removeExactNoteLine,
  resolveFeedbackPagePath,
} from "@/lib/ops/feedback-ops-care-shared";

describe("parseFeedbackBodyForOps", () => {
  it("round-trips error-path composition", () => {
    const composed = buildErrorFeedbackSubmitBody({
      userBody: "Could not save the budget row.",
      requestId: "req_abc123",
      pageUrl: "/budget?year=2026",
    });
    const parsed = parseFeedbackBodyForOps(composed);
    expect(parsed.supportRequestId).toBe("req_abc123");
    expect(parsed.pageFromBody).toBe("/budget");
    expect(parsed.userMessage).toBe("Could not save the budget row.");
  });

  it("returns plain body when no header", () => {
    const parsed = parseFeedbackBodyForOps("Just a thought about the bridge.");
    expect(parsed.userMessage).toBe("Just a thought about the bridge.");
    expect(parsed.supportRequestId).toBeNull();
    expect(parsed.pageFromBody).toBeNull();
  });

  it("handles support ref only", () => {
    const parsed = parseFeedbackBodyForOps(
      "Support reference: xyz\n\nSomething broke.",
    );
    expect(parsed.supportRequestId).toBe("xyz");
    expect(parsed.userMessage).toBe("Something broke.");
  });
});

describe("resolveFeedbackPagePath / page area", () => {
  it("prefers column over body", () => {
    expect(
      resolveFeedbackPagePath({
        pageUrl: "/fleet",
        pageFromBody: "/budget",
      }),
    ).toBe("/fleet");
  });

  it("labels common product paths", () => {
    expect(feedbackPageAreaLabel("/budget/spend")).toBe("Budget");
    expect(feedbackPageAreaLabel("/fleet?view=cash")).toBe("Holdings");
    expect(feedbackPageAreaLabel("/bridge")).toBe("Overview");
    expect(feedbackPageAreaLabel("/settings/profile")).toBe("Settings");
    expect(feedbackPageAreaLabel("/unknown-route")).toBeNull();
  });

  it("formats list page cell", () => {
    expect(formatFeedbackListPageCell({ pageUrl: "/budget" })).toContain(
      "Budget",
    );
    expect(
      formatFeedbackListPageCell({
        pageUrl: null,
        topicLabelWhenNoPage: "Bug",
      }),
    ).toBe("Bug");
  });
});

describe("buildFeedbackReplyMailto", () => {
  it("returns null without email", () => {
    expect(
      buildFeedbackReplyMailto({
        userEmail: null,
        userMessage: "Hi",
      }),
    ).toBeNull();
  });

  it("builds DE subject and du-tone body", () => {
    expect(buildFeedbackReplySubject("de")).toContain("Westara-Feedback");
    const text = buildFeedbackReplyBody({
      userMessage: "Der Chart ist leer",
      locale: "de",
      template: "looking_into",
    });
    expect(text).toContain("Guten Tag");
    expect(text).toContain("Mit freundlichen Grüßen");
    expect(text).toContain("> Der Chart ist leer");
  });

  it("builds shipped template in EN", () => {
    const text = buildFeedbackReplyBody({
      userMessage: "Fixed please",
      locale: "en",
      template: "shipped",
    });
    expect(text).toContain("fixed / shipped");
  });

  it("uses natural DE for the shipped template", () => {
    const text = buildFeedbackReplyMessage({
      locale: "de",
      template: "shipped",
    });
    expect(text).toContain("behoben und jetzt live");
    expect(text).not.toMatch(/ausgeliefert|bzw\./);
  });

  it("keeps the editor message free of the quoted original", () => {
    const message = buildFeedbackReplyMessage({
      locale: "en",
      template: "looking_into",
    });
    expect(message).toContain("Hi,");
    expect(message).not.toContain("Your note (for reference)");
    expect(message).not.toContain("Пии");
    const appendix = buildFeedbackReplyAppendix({
      userMessage: "Пии",
      pageUrl: "/help",
      locale: "en",
    });
    expect(appendix).toContain("> Пии");
    expect(appendix).toContain("Page: /help");
    const assembled = assembleFeedbackReplyBody(message, appendix);
    expect(assembled).toContain("Hi,");
    expect(assembled).toContain("> Пии");
    expect(assembleFeedbackReplyBody(assembled, appendix)).toBe(assembled);
  });

  it("builds mailto with subject and quoted body", () => {
    const href = buildFeedbackReplyMailto({
      userEmail: "user@example.com",
      userMessage: "The chart is blank",
      pageUrl: "/bridge",
      supportRequestId: "req_1",
      locale: "en",
    });
    expect(href).toMatch(/^mailto:user@example\.com\?/);
    expect(decodeURIComponent(href ?? "")).toContain("The chart is blank");
    expect(decodeURIComponent(href ?? "")).toContain("Page: /bridge");
  });

  it("puts the edited draft in mailto, not the stock template", () => {
    const href = buildFeedbackReplyMailto({
      userEmail: "user@example.com",
      userMessage: "The chart is blank",
      locale: "en",
      template: "looking_into",
      message: "Custom draft for Nina",
    });
    const decoded = decodeURIComponent(href ?? "");
    expect(decoded).toContain("Custom draft for Nina");
    expect(decoded).not.toContain("we read every note");
    expect(decoded).toContain("> The chart is blank");
  });

  it("drops the appendix when mailto would overflow", () => {
    const href = buildFeedbackReplyMailto({
      userEmail: "user@example.com",
      userMessage: "x".repeat(2500),
      locale: "en",
      message: "Short reply",
    });
    expect(href).toMatch(/^mailto:user@example\.com\?/);
    const decoded = decodeURIComponent(href ?? "");
    expect(decoded).toContain("Short reply");
    expect(decoded).not.toContain("xxxx");
  });
});

describe("pickNextOpenFeedbackId", () => {
  it("picks next new after current", () => {
    const entries = [
      { id: "a", status: "new" as const },
      { id: "b", status: "new" as const },
      { id: "c", status: "resolved" as const },
    ];
    expect(pickNextOpenFeedbackId(entries, "a")).toBe("b");
  });

  it("skips resolved and wraps to earlier open", () => {
    const entries = [
      { id: "a", status: "new" as const },
      { id: "b", status: "resolved" as const },
      { id: "c", status: "triaged" as const },
    ];
    expect(pickNextOpenFeedbackId(entries, "c")).toBe("a");
  });

  it("returns null when no other open items", () => {
    const entries = [
      { id: "a", status: "new" as const },
      { id: "b", status: "resolved" as const },
    ];
    expect(pickNextOpenFeedbackId(entries, "a")).toBeNull();
  });
});

describe("feedbackOpsListPreview", () => {
  it("strips header from list preview", () => {
    const composed = buildErrorFeedbackSubmitBody({
      userBody: "Save failed on actuals",
      requestId: "r1",
      pageUrl: "/budget/spend",
    });
    const preview = feedbackOpsListPreview(composed, 80);
    expect(preview).toContain("Save failed");
    expect(preview).not.toContain("Support reference");
  });
});

describe("buildFeedbackReplyEmailHtml", () => {
  it("escapes operator and quoted text and adds the lockup", () => {
    const html = buildFeedbackReplyEmailHtml({
      assetOrigin: "https://app.westara.io",
      bodyText: [
        "Hi,",
        "",
        "Thanks <script>alert(1)</script>",
        "",
        "Your note (for reference):",
        "> The chart is <blank>",
        "",
        "Best regards,",
        "Westara support",
      ].join("\n"),
    });
    expect(html).toContain("westara-mark-128");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;blank&gt;");
    expect(html).toContain("<blockquote");
    expect(html).toContain("Westara support");
  });
});

describe("buildFeedbackReplySentNoteLine", () => {
  it("stamps locale and template without the body", () => {
    const line = buildFeedbackReplySentNoteLine({
      locale: "en",
      template: "looking_into",
      now: new Date("2026-08-13T12:00:00.000Z"),
    });
    expect(line).toBe("Sent EN · looking_into · 2026-08-13T12:00:00.000Z");
    expect(line).not.toContain("Hi,");
    expect(latestFeedbackReplySentAt(line)?.toISOString()).toBe(
      "2026-08-13T12:00:00.000Z",
    );
    expect(
      feedbackReplyIsInCooldown(line, Date.parse("2026-08-13T12:00:30.000Z")),
    ).toBe(true);
    expect(
      feedbackReplyIsInCooldown(
        line,
        Date.parse("2026-08-13T12:00:00.000Z") + FEEDBACK_REPLY_COOLDOWN_MS,
      ),
    ).toBe(false);
  });

  it("unblocks Send after the local cooldown, even if this tab marked sent", () => {
    const sentAt = Date.parse("2026-08-13T12:00:00.000Z");
    expect(
      feedbackReplySendBlocked({
        note: "prior",
        localSentAtMs: sentAt,
        nowMs: sentAt + 30_000,
      }),
    ).toBe(true);
    expect(
      feedbackReplySendBlocked({
        note: "prior",
        localSentAtMs: sentAt,
        nowMs: sentAt + FEEDBACK_REPLY_COOLDOWN_MS,
      }),
    ).toBe(false);
  });
});

describe("claim note helpers", () => {
  it("builds and merges claim lines", () => {
    const line = buildFeedbackClaimNoteLine({
      operatorLabel: "ops@westara.io",
      now: new Date("2026-08-11T12:00:00.000Z"),
    });
    expect(line).toContain("Claimed");
    expect(line).toContain("ops@westara.io");
    expect(mergeFeedbackInternalNote("prior", line)).toBe(`prior\n${line}`);
    expect(mergeFeedbackInternalNote(line, line)).toBe(line);
    expect(feedbackNoteHasClaim(line)).toBe(true);
    expect(feedbackNoteHasClaim(`prior\n${line}`)).toBe(true);
    expect(feedbackNoteHasClaim("no stamp yet")).toBe(false);
  });

  it("keeps a dirty draft and appends new Sent stamps from the server", () => {
    const merged = mergeIncomingReplyStamps(
      "unsaved operator thought",
      "prior\nSent EN · looking_into · Aug 13, 2026, 2:36:41 PM UTC",
    );
    expect(merged).toContain("unsaved operator thought");
    expect(merged).toContain("Sent EN · looking_into");
    expect(mergeIncomingReplyStamps(merged, merged)).toBe(merged);
  });

  it("removes one exact stamp line without touching the rest", () => {
    const stamp = "Sent EN · looking_into · 2026-08-13T12:00:00.000Z";
    expect(removeExactNoteLine(`prior thought\n${stamp}\nkeep me`, stamp)).toBe(
      "prior thought\nkeep me",
    );
    expect(removeExactNoteLine(stamp, stamp)).toBe("");
    expect(removeExactNoteLine("no stamp", stamp)).toBe("no stamp");
  });
});
