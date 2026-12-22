import { describe, expect, it } from "vitest";

import {
  assertNotesDraftSendReady,
  escapeNotesDraftHtml,
  isEligibleNotesRecipient,
  notesDraftBodyToHtml,
  notesDraftLooksLikeAmounts,
  parseNotesDraftInput,
} from "./email-notes-send-shared";

const VALID = {
  subject: "A note on family wealth",
  body: "We shipped a quieter Overview this week. Open Westara when you have a moment.",
};

describe("parseNotesDraftInput", () => {
  it("accepts a plain education draft", () => {
    const parsed = parseNotesDraftInput(VALID);
    expect(parsed).toEqual({ ok: true, ...VALID });
  });

  it("rejects empty or short copy", () => {
    expect(parseNotesDraftInput({ subject: "Hi", body: VALID.body }).ok).toBe(
      false,
    );
    expect(
      parseNotesDraftInput({ subject: VALID.subject, body: "Too short" }).ok,
    ).toBe(false);
    expect(parseNotesDraftInput({ subject: true, body: VALID.body }).ok).toBe(
      false,
    );
  });

  it("rejects household or portfolio amounts", () => {
    expect(
      parseNotesDraftInput({
        subject: "Your AUM update",
        body: VALID.body,
      }).ok,
    ).toBe(false);
    expect(
      parseNotesDraftInput({
        subject: VALID.subject,
        body: `${VALID.body} Balance is 12.500 EUR this month.`,
      }).ok,
    ).toBe(false);
    expect(
      parseNotesDraftInput({
        subject: VALID.subject,
        body: `${VALID.body} Cash is €1.234,56.`,
      }).ok,
    ).toBe(false);
    expect(
      parseNotesDraftInput({
        subject: VALID.subject,
        body: `${VALID.body} Am 13.08.2026 schreiben wir über Overview.`,
      }).ok,
    ).toBe(true);
  });
});

describe("notesDraftLooksLikeAmounts", () => {
  it("allows ordinary education copy and German dates", () => {
    expect(notesDraftLooksLikeAmounts(VALID.body)).toBe(false);
    expect(notesDraftLooksLikeAmounts("Notes from Westara — July 2026")).toBe(
      false,
    );
    expect(
      notesDraftLooksLikeAmounts("Am 13.08.2026 schreiben wir über Overview"),
    ).toBe(false);
    expect(notesDraftLooksLikeAmounts("See section 1.20 of the guide")).toBe(
      false,
    );
  });

  it("still flags currency and grouped thousands", () => {
    expect(notesDraftLooksLikeAmounts("Cash is €1.234,56")).toBe(true);
    expect(notesDraftLooksLikeAmounts("Balance is 12.500 EUR")).toBe(true);
    expect(notesDraftLooksLikeAmounts("AUM update")).toBe(true);
  });
});

describe("isEligibleNotesRecipient", () => {
  it("requires confirmed + verified matching email", () => {
    expect(
      isEligibleNotesRecipient({
        status: "confirmed",
        email: "ada@example.com",
        emailVerified: true,
        emailAtConsent: "ada@example.com",
      }),
    ).toBe(true);
    expect(
      isEligibleNotesRecipient({
        status: "pending",
        email: "ada@example.com",
        emailVerified: true,
        emailAtConsent: "ada@example.com",
      }),
    ).toBe(false);
    expect(
      isEligibleNotesRecipient({
        status: "confirmed",
        email: "new@example.com",
        emailVerified: true,
        emailAtConsent: "old@example.com",
      }),
    ).toBe(false);
    expect(
      isEligibleNotesRecipient({
        status: "confirmed",
        email: "ada@example.com",
        emailVerified: false,
        emailAtConsent: "ada@example.com",
      }),
    ).toBe(false);
  });
});

describe("assertNotesDraftSendReady", () => {
  it("requires a matching preview count under the cap", () => {
    expect(
      assertNotesDraftSendReady({ eligibleCount: 3, confirmCount: 3 }),
    ).toEqual({ ok: true });
    expect(
      assertNotesDraftSendReady({ eligibleCount: 0, confirmCount: 0 }).ok,
    ).toBe(false);
    expect(
      assertNotesDraftSendReady({ eligibleCount: 3, confirmCount: 2 }).ok,
    ).toBe(false);
    expect(
      assertNotesDraftSendReady({ eligibleCount: 3, confirmCount: null }).ok,
    ).toBe(false);
    expect(
      assertNotesDraftSendReady({
        eligibleCount: 80,
        confirmCount: 80,
        cap: 50,
      }).ok,
    ).toBe(false);
  });
});

describe("notes draft HTML", () => {
  it("escapes operator HTML and keeps paragraphs", () => {
    expect(escapeNotesDraftHtml(`<b>x</b> & "y"`)).toBe(
      "&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;",
    );
    const html = notesDraftBodyToHtml("Hello\nthere\n\nSecond");
    expect(html).toContain("Hello<br />there");
    expect(html).toContain("Second");
    expect(html).not.toContain("<script");
  });
});
