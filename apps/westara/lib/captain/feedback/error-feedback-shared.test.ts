import { describe, expect, it } from "vitest";

import {
  buildErrorFeedbackSubmitBody,
  shouldOfferErrorFeedbackAction,
} from "./error-feedback-shared";

describe("buildErrorFeedbackSubmitBody", () => {
  it("prepends reference and page", () => {
    expect(
      buildErrorFeedbackSubmitBody({
        userBody: "It failed when saving",
        requestId: "req_abc",
        pageUrl: "/fleet",
      }),
    ).toBe("Support reference: req_abc\nPage: /fleet\n\nIt failed when saving");
  });

  it("works with only reference", () => {
    expect(
      buildErrorFeedbackSubmitBody({
        userBody: "  hello  ",
        requestId: "x",
      }),
    ).toBe("Support reference: x\n\nhello");
  });

  it("stores a clean page line without query, hash, or ids", () => {
    expect(
      buildErrorFeedbackSubmitBody({
        userBody: "It failed",
        pageUrl: "/accounts/3f2a1c4e-8b0d-4e2a-9c11-abcdef012345/tx?x=1#y",
      }),
    ).toBe("Page: /accounts/:id/tx\n\nIt failed");
  });

  it("returns user body when no meta", () => {
    expect(buildErrorFeedbackSubmitBody({ userBody: "just text" })).toBe(
      "just text",
    );
  });
});

describe("shouldOfferErrorFeedbackAction", () => {
  it("only for server errors with requestId", () => {
    expect(
      shouldOfferErrorFeedbackAction({
        isServerError: true,
        requestId: "abc",
      }),
    ).toBe(true);
    expect(
      shouldOfferErrorFeedbackAction({
        isServerError: false,
        requestId: "abc",
      }),
    ).toBe(false);
    expect(
      shouldOfferErrorFeedbackAction({
        isServerError: true,
        requestId: null,
      }),
    ).toBe(false);
  });
});
