import { describe, expect, it } from "vitest";

import {
  inferFeedbackTopicFromBody,
  inferFeedbackTopicFromPage,
  resolveFeedbackTopicForSubmit,
} from "@/lib/captain/feedback/feedback-topic-infer-shared";

describe("inferFeedbackTopicFromPage", () => {
  it("maps product routes", () => {
    expect(inferFeedbackTopicFromPage("/budget/spend")).toBe("budget");
    expect(inferFeedbackTopicFromPage("/fleet?view=cash")).toBe("fleet");
    expect(inferFeedbackTopicFromPage("/import")).toBe("import");
    expect(inferFeedbackTopicFromPage("/radar?tab=war-room")).toBe("ai");
    expect(inferFeedbackTopicFromPage("/bridge")).toBe("general");
  });
});

describe("inferFeedbackTopicFromBody", () => {
  it("detects bug and feature keywords", () => {
    expect(inferFeedbackTopicFromBody("This is a crash on save")).toBe("bug");
    expect(inferFeedbackTopicFromBody("Feature request: export PDF")).toBe(
      "feature",
    );
    expect(inferFeedbackTopicFromBody("Budget actuals look wrong")).toBe(
      "budget",
    );
  });
});

describe("resolveFeedbackTopicForSubmit", () => {
  it("keeps explicit bug from error path", () => {
    expect(
      resolveFeedbackTopicForSubmit({
        explicitTopic: "bug",
        pageUrl: "/budget",
        body: "anything",
      }),
    ).toBe("bug");
  });

  it("infers from page when general", () => {
    expect(
      resolveFeedbackTopicForSubmit({
        explicitTopic: "general",
        pageUrl: "/fleet",
        body: "hello",
      }),
    ).toBe("fleet");
  });

  it("falls back to body keywords", () => {
    expect(
      resolveFeedbackTopicForSubmit({
        explicitTopic: "general",
        pageUrl: "/bridge",
        body: "Please improve the CSV import",
      }),
    ).toBe("import");
  });

  it("prefers product area over generic UX wording", () => {
    expect(
      resolveFeedbackTopicForSubmit({
        explicitTopic: "general",
        pageUrl: "/bridge",
        body: "The import wizard is confusing",
      }),
    ).toBe("import");
  });
});
