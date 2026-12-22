import { describe, expect, it } from "vitest";

import {
  classifyAiClientError,
  isAiTransportErrorText,
  normalizeAiClientErrorMessage,
  parseAiClientErrorPayload,
} from "@/lib/captain/ai/ai-client-error-shared";

describe("ai-client-error-shared", () => {
  describe("parseAiClientErrorPayload", () => {
    it("parses structured entitlement errors", () => {
      expect(
        parseAiClientErrorPayload(
          '{"error":"Feature not available on your plan: ai_chat","code":"FEATURE_LOCKED","feature":"ai_chat"}',
        ),
      ).toEqual({
        error: "Feature not available on your plan: ai_chat",
        code: "FEATURE_LOCKED",
        feature: "ai_chat",
      });
    });
  });

  describe("normalizeAiClientErrorMessage", () => {
    it("unwraps JSON error bodies", () => {
      expect(
        normalizeAiClientErrorMessage(
          '{"error":"Feature not available on your plan: ai_chat"}',
        ),
      ).toBe("Feature not available on your plan: ai_chat");
    });
  });

  describe("classifyAiClientError", () => {
    it("classifies structured monthly quota errors", () => {
      expect(
        classifyAiClientError(
          '{"error":"Plan limit reached for max_ai_messages_month (200/200)","code":"QUOTA_EXCEEDED","quota":"max_ai_messages_month"}',
        ),
      ).toBe("monthly_cap");
    });

    it("classifies monthly KI limit (Solo vs Family pool) as info kinds", () => {
      expect(
        classifyAiClientError(
          '{"error":"You\'ve used up this month\'s KI credits.","code":"AI_MONTHLY_LIMIT_REACHED","quota":"max_ai_messages_month","scope":"user","resetsAt":"2026-10-01T00:00:00.000Z"}',
        ),
      ).toBe("monthly_limit");
      expect(
        classifyAiClientError(
          '{"error":"Your household has used up this month\'s KI credits.","code":"AI_MONTHLY_LIMIT_REACHED","quota":"max_ai_messages_month","scope":"household"}',
        ),
      ).toBe("monthly_limit_household");
      expect(
        classifyAiClientError(
          "Your household has used up this month's KI credits. They reset on October 1, 2026.",
        ),
      ).toBe("monthly_limit_household");
      // Current English wording; the "KI" cases above stay for older servers.
      expect(
        classifyAiClientError(
          "Your household has used up this month's AI credits. They reset on October 1, 2026.",
        ),
      ).toBe("monthly_limit_household");
      expect(
        classifyAiClientError(
          "You've used up this month's AI credits. They reset on October 1, 2026.",
        ),
      ).toBe("monthly_limit");
    });

    it("classifies household setup from structured payload", () => {
      expect(
        classifyAiClientError(
          '{"error":"Complete household setup to use this feature.","code":"FEATURE_LOCKED","feature":"ai_chat"}',
        ),
      ).toBe("household_required");
    });
  });

  describe("isAiTransportErrorText", () => {
    it("flags classified JSON transport failures", () => {
      expect(
        isAiTransportErrorText(
          '{"error":"Feature not available on your plan: ai_chat","code":"FEATURE_LOCKED","feature":"ai_chat"}',
        ),
      ).toBe(true);
    });

    it("ignores normal assistant prose", () => {
      expect(
        isAiTransportErrorText("Here is a calm summary of your fleet."),
      ).toBe(false);
    });
  });
});
