import { describe, expect, it } from "vitest";

import {
  aiFeedbackRequestBody,
  askReplyFeedbackTask,
  hashAiFeedbackFingerprint,
  sanitizeAiFeedbackPayload,
} from "@/lib/captain/ai/ai-answer-feedback-shared";
import { aiAnswerFeedbackBodySchema } from "@/lib/validations/ai-feedback";

describe("askReplyFeedbackTask", () => {
  it("marks only the explain reply", () => {
    const explain = new Set(["a"]);
    expect(askReplyFeedbackTask("a", explain)).toBe("explain_kpi");
    expect(askReplyFeedbackTask("b", explain)).toBe("chat");
  });
});

describe("sanitizeAiFeedbackPayload", () => {
  it("keeps task, tools, fingerprint hash, and rating", () => {
    const payload = sanitizeAiFeedbackPayload({
      task: "explain_kpi",
      rating: "up",
      fingerprintHash: hashAiFeedbackFingerprint(
        "explain:month-wealth:2026-08",
      ),
      toolNames: ["explain_kpi", "explain_kpi", "bad name"],
    });
    expect(payload).toEqual({
      task: "explain_kpi",
      rating: "up",
      fingerprintHash: hashAiFeedbackFingerprint(
        "explain:month-wealth:2026-08",
      ),
      toolNames: ["explain_kpi"],
      reasonCategory: null,
    });
    expect(JSON.stringify(payload)).not.toMatch(/prompt|payee|iban/i);
  });

  it("rejects prompt, payee, amount, or IBAN-bearing fields", () => {
    expect(
      sanitizeAiFeedbackPayload({
        task: "chat",
        rating: "down",
        fingerprintHash: "abcd1234",
        prompt: "What did we spend at Rewe?",
      }),
    ).toBeNull();
    expect(
      sanitizeAiFeedbackPayload({
        task: "chat",
        rating: "down",
        fingerprintHash: "abcd1234",
        payee: "REWE",
      }),
    ).toBeNull();
    expect(
      sanitizeAiFeedbackPayload({
        task: "chat",
        rating: "down",
        fingerprintHash: "abcd1234",
        amount: 42,
      }),
    ).toBeNull();

    const compactIban = "DE89" + "3704" + "0044" + "0532" + "0130" + "00";
    expect(
      sanitizeAiFeedbackPayload({
        task: "chat",
        rating: "down",
        fingerprintHash: "abcd1234",
        reasonNote: `Wrong merchant ${compactIban}`,
      }),
    ).toBeNull();
  });

  it("maps a short reason note to a category and never stores the note", () => {
    const payload = sanitizeAiFeedbackPayload({
      task: "chat",
      rating: "down",
      fingerprintHash: "ffeeddcc",
      toolNames: ["query_actuals"],
      reasonNote: "Wrong category",
    });
    expect(payload?.reasonCategory).toBe("other");
    expect(JSON.stringify(payload)).not.toContain("Wrong category");
  });
});

describe("aiFeedbackRequestBody", () => {
  it("omits a null reason and empty tools, and still accepts the old null JSON", () => {
    const record = sanitizeAiFeedbackPayload({
      task: "overview_insights",
      rating: "up",
      fingerprintHash: hashAiFeedbackFingerprint("abcd1234"),
    });
    expect(record).not.toBeNull();
    if (!record) return;

    const body = aiFeedbackRequestBody(record);
    expect(body).toEqual({
      task: "overview_insights",
      rating: "up",
      fingerprintHash: record.fingerprintHash,
    });
    expect(JSON.stringify(body)).not.toContain("null");
    expect(aiAnswerFeedbackBodySchema.safeParse(body).success).toBe(true);

    const legacy = {
      ...body,
      toolNames: [] as string[],
      reasonCategory: null,
    };
    const parsed = aiAnswerFeedbackBodySchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
  });
});
