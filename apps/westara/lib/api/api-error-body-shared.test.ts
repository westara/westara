import { describe, expect, it } from "vitest";

import {
  isApiErrorBody,
  parseApiErrorBody,
  publicApiErrorMessage,
} from "@/lib/api/api-error-body-shared";

describe("isApiErrorBody / parseApiErrorBody", () => {
  it("rejects non-envelopes", () => {
    expect(isApiErrorBody(null)).toBe(false);
    expect(isApiErrorBody({ message: "x" })).toBe(false);
    expect(parseApiErrorBody("nope")).toBeNull();
  });

  it("parses error + optional code/requestId/feature/quota", () => {
    expect(
      parseApiErrorBody({
        error: "Not allowed",
        code: "FEATURE_LOCKED",
        requestId: "req_1",
        feature: "ai_chat",
      }),
    ).toEqual({
      error: "Not allowed",
      code: "FEATURE_LOCKED",
      requestId: "req_1",
      feature: "ai_chat",
    });
  });

  it("drops non-string optional fields", () => {
    expect(
      parseApiErrorBody({
        error: "x",
        code: 123,
        requestId: null,
      }),
    ).toEqual({ error: "x" });
  });
});

describe("publicApiErrorMessage", () => {
  it("passes through rate-limit messages", () => {
    expect(publicApiErrorMessage(new Error("Rate limit exceeded"))).toBe(
      "Rate limit exceeded",
    );
  });

  it("uses calm fallback for other failures", () => {
    expect(publicApiErrorMessage(new Error("boom"))).toMatch(/Try again/);
    expect(publicApiErrorMessage("x", "Custom")).toBe("Custom");
  });
});
