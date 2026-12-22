import { describe, expect, it } from "vitest";

import {
  helpContactIdempotencySeed,
  helpContactInputSchema,
  helpContactSlaDueAt,
  isContractRelevantCategory,
} from "@/lib/support/help-contact-shared";

describe("helpContactInputSchema", () => {
  it("accepts a valid ticket and trims", () => {
    const r = helpContactInputSchema.parse({
      category: "bug",
      subject: "  Chart leer ",
      message: "Die Vermögenskurve ist leer.",
    });
    expect(r.subject).toBe("Chart leer");
  });

  it("rejects unknown category and short message", () => {
    expect(
      helpContactInputSchema.safeParse({
        category: "press",
        subject: "Hallo",
        message: "1234567890",
      }).success,
    ).toBe(false);
    expect(
      helpContactInputSchema.safeParse({
        category: "question",
        subject: "Hallo",
        message: "kurz",
      }).success,
    ).toBe(false);
  });
});

describe("helpContactSlaDueAt", () => {
  it("skips the weekend", () => {
    // Friday 10:00 UTC → Tuesday 10:00 UTC
    const due = helpContactSlaDueAt(new Date("2026-10-16T10:00:00Z"));
    expect(due.toISOString()).toBe("2026-10-20T10:00:00.000Z");
  });

  it("Monday → Wednesday", () => {
    const due = helpContactSlaDueAt(new Date("2026-10-12T08:00:00Z"));
    expect(due.toISOString()).toBe("2026-10-14T08:00:00.000Z");
  });
});

describe("helpers", () => {
  it("flags billing and privacy as contract relevant", () => {
    expect(isContractRelevantCategory("billing")).toBe(true);
    expect(isContractRelevantCategory("privacy")).toBe(true);
    expect(isContractRelevantCategory("bug")).toBe(false);
  });

  it("idempotency seed is stable within a day", () => {
    const input = {
      category: "question" as const,
      subject: "Frage",
      message: "Wie importiere ich?",
    };
    const a = helpContactIdempotencySeed(
      "u1",
      input,
      new Date("2026-10-16T08:00:00Z"),
    );
    const b = helpContactIdempotencySeed(
      "u1",
      input,
      new Date("2026-10-16T20:00:00Z"),
    );
    expect(a).toBe(b);
  });
});
