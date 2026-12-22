import { APICallError } from "ai";
import { describe, expect, it } from "vitest";

import { classifyAiStreamError, formatAiStreamError } from "./ai-stream-error";

describe("formatAiStreamError", () => {
  it("maps xAI permission-denied to billing guidance", () => {
    const error = new APICallError({
      message:
        "permission-denied: Your team has used all available credits or reached its monthly spending limit.",
      url: "https://api.x.ai/v1/chat/completions",
      requestBodyValues: {},
      statusCode: 403,
      responseHeaders: {},
      responseBody: JSON.stringify({
        code: "permission-denied",
        error: "Your team has used all available credits.",
      }),
      isRetryable: false,
      data: {
        code: "permission-denied",
        error: "Your team has used all available credits.",
      },
    });

    expect(classifyAiStreamError(error)).toBe("no_credits");
    expect(formatAiStreamError(error)).toContain("console.x.ai");
    expect(formatAiStreamError(error)).toContain("credits");
  });

  it("falls back for unknown errors", () => {
    expect(formatAiStreamError(null)).toContain("Test Connection");
  });
});
