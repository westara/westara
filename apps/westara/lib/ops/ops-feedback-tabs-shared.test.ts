import { describe, expect, it } from "vitest";

import {
  opsFeedbackHref,
  opsFeedbackInboxHref,
  parseOpsFeedbackPageTab,
  parseOpsFeedbackSource,
} from "./ops-feedback-tabs-shared";

describe("parseOpsFeedbackPageTab", () => {
  it("defaults to inbox", () => {
    expect(parseOpsFeedbackPageTab(null)).toBe("inbox");
    expect(parseOpsFeedbackPageTab("")).toBe("inbox");
    expect(parseOpsFeedbackPageTab("inbox")).toBe("inbox");
    expect(parseOpsFeedbackPageTab("live")).toBe("inbox");
  });

  it("maps help-vote and AI thumb aliases onto votes", () => {
    expect(parseOpsFeedbackPageTab("votes")).toBe("votes");
    expect(parseOpsFeedbackPageTab("help")).toBe("votes");
    expect(parseOpsFeedbackPageTab("guides")).toBe("votes");
    expect(parseOpsFeedbackPageTab("useful")).toBe("votes");
    expect(parseOpsFeedbackPageTab("ai")).toBe("votes");
    expect(parseOpsFeedbackPageTab("thumbs")).toBe("votes");
  });
});

describe("parseOpsFeedbackSource", () => {
  it("defaults to captains and maps website aliases", () => {
    expect(parseOpsFeedbackSource(null)).toBe("captains");
    expect(parseOpsFeedbackSource("")).toBe("captains");
    expect(parseOpsFeedbackSource("captains")).toBe("captains");
    expect(parseOpsFeedbackSource("website")).toBe("website");
    expect(parseOpsFeedbackSource("contact")).toBe("website");
    expect(parseOpsFeedbackSource("web")).toBe("website");
  });
});

describe("opsFeedbackHref", () => {
  it("omits the default tab and the captain source", () => {
    expect(opsFeedbackHref("inbox")).toBe("/ops/feedback");
    expect(opsFeedbackHref()).toBe("/ops/feedback");
    expect(opsFeedbackHref("votes")).toBe("/ops/feedback?tab=votes");
    expect(opsFeedbackInboxHref()).toBe("/ops/feedback");
    expect(opsFeedbackInboxHref("captains")).toBe("/ops/feedback");
    expect(opsFeedbackInboxHref("website")).toBe(
      "/ops/feedback?source=website",
    );
  });
});
