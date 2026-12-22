import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  aiInsightsCardFeedbackFingerprint,
  localeFingerprintTag,
} from "@/lib/captain/ai/ai-insights-fingerprint-shared";

describe("localeFingerprintTag", () => {
  it("keeps captain locale tags", () => {
    expect(localeFingerprintTag("en")).toBe("en");
    expect(localeFingerprintTag("de")).toBe("de");
    expect(localeFingerprintTag("es")).toBe("es");
  });

  it("changes fingerprint when locale changes for same data payload", () => {
    const dataSig = "abc123";
    const hash = (locale: string) =>
      createHash("sha256")
        .update(JSON.stringify({ kind: "budget", locale, dataSig }))
        .digest("hex")
        .slice(0, 24);

    expect(hash(localeFingerprintTag("en"))).not.toBe(
      hash(localeFingerprintTag("de")),
    );
  });
});

describe("aiInsightsCardFeedbackFingerprint", () => {
  it("differs per card id", () => {
    const base = "feed1234";
    expect(aiInsightsCardFeedbackFingerprint(base, "a")).not.toBe(
      aiInsightsCardFeedbackFingerprint(base, "b"),
    );
  });
});
