import { describe, expect, it } from "vitest";

import {
  buildMarketingUtmUrl,
  MARKETING_UTM_PILLARS,
  normalizeUtmSegment,
} from "@/lib/ops/marketing-utm-shared";

describe("marketing-utm-shared", () => {
  it("normalizes segments and drops email-like strings", () => {
    expect(normalizeUtmSegment("  W51 Short! ")).toBe("w51-short");
    expect(normalizeUtmSegment("not_a_bank")).toBe("not_a_bank");
    expect(normalizeUtmSegment("anna@example.com")).toBe("");
    expect(normalizeUtmSegment(null)).toBe("");
  });

  it("builds canonical social and email URLs with expected mediums", () => {
    expect(
      buildMarketingUtmUrl({
        destination: "www",
        channel: "x",
        pillar: "morning",
      }),
    ).toBe(
      "https://www.westara.io/?utm_source=x&utm_medium=social&utm_campaign=morning",
    );

    expect(
      buildMarketingUtmUrl({
        destination: "plans",
        channel: "notes",
        pillar: "family",
        content: "2026-w51-release",
        promoCode: "LAUNCH20",
      }),
    ).toBe(
      "https://www.westara.io/plans?utm_source=notes&utm_medium=email&utm_campaign=family&utm_content=2026-w51-release&promo=LAUNCH20",
    );
  });

  it("appends sanitized help slug and optional ref code", () => {
    expect(
      buildMarketingUtmUrl({
        destination: "help",
        helpSlug: "Start Self Host!!",
        channel: "youtube",
        pillar: "privacy",
        refCode: "creator_1",
      }),
    ).toBe(
      "https://www.westara.io/help/start-self-host?utm_source=youtube&utm_medium=social&utm_campaign=privacy&ref=creator_1",
    );

    expect(
      buildMarketingUtmUrl({
        destination: "help",
        helpSlug: "leak@example.com",
        channel: "linkedin",
        pillar: "not_a_bank",
        content: "bad@example.com",
        refCode: "user@test.de",
      }),
    ).toBe(
      "https://www.westara.io/help?utm_source=linkedin&utm_medium=social&utm_campaign=not_a_bank",
    );
  });

  it("uses colon separators in pillar labels without em-dashes or held claims", () => {
    for (const pillar of MARKETING_UTM_PILLARS) {
      const [head, ...rest] = pillar.label.split(": ");
      expect(head).toBe(pillar.id);
      expect(rest.join(": ").length).toBeGreaterThan(0);
      expect(pillar.label).not.toContain("—");
      expect(pillar.label).not.toContain("Encrypted");
    }
  });
});
