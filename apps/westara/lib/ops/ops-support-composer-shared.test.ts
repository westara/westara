import { describe, expect, it } from "vitest";

import {
  buildOpsSupportReplyTemplate,
  OPS_SUPPORT_REPLY_TEMPLATES,
  opsSupportComposerIntent,
  opsSupportReplyPreview,
  resolveOpsSupportReplyLocale,
} from "@/lib/ops/ops-support-composer-shared";

describe("opsSupportComposerIntent", () => {
  it("asks before a reply and saves a note on one click", () => {
    expect(
      opsSupportComposerIntent({
        mode: "reply",
        body: "We are looking at the import.",
        spam: false,
        pending: false,
      }),
    ).toBe("confirm-reply");
    expect(
      opsSupportComposerIntent({
        mode: "note",
        body: "Checked the household file.",
        spam: false,
        pending: false,
      }),
    ).toBe("save-note");
  });

  it("blocks an empty reply, a pending write, and mail on spam", () => {
    expect(
      opsSupportComposerIntent({
        mode: "reply",
        body: "   ",
        spam: false,
        pending: false,
      }),
    ).toBe("blocked");
    expect(
      opsSupportComposerIntent({
        mode: "reply",
        body: "Hello",
        spam: false,
        pending: true,
      }),
    ).toBe("blocked");
    expect(
      opsSupportComposerIntent({
        mode: "reply",
        body: "Hello",
        spam: true,
        pending: false,
      }),
    ).toBe("blocked");
  });
});

describe("opsSupportReplyPreview", () => {
  it("keeps a short body and caps a long one", () => {
    expect(opsSupportReplyPreview("Thanks.\nWe will check.")).toBe(
      "Thanks.\nWe will check.",
    );
    const long = "a".repeat(260);
    expect(opsSupportReplyPreview(long).endsWith("…")).toBe(true);
    expect(opsSupportReplyPreview(long).length).toBeLessThanOrEqual(240);
  });
});

describe("ops support reply templates", () => {
  it("resolves German locale variants to de and defaults everything else to en", () => {
    expect(resolveOpsSupportReplyLocale("de")).toBe("de");
    expect(resolveOpsSupportReplyLocale("de-DE")).toBe("de");
    expect(resolveOpsSupportReplyLocale("DE_AT")).toBe("de");
    expect(resolveOpsSupportReplyLocale("en")).toBe("en");
    expect(resolveOpsSupportReplyLocale("fr")).toBe("en");
    expect(resolveOpsSupportReplyLocale(null)).toBe("en");
    expect(resolveOpsSupportReplyLocale(undefined)).toBe("en");
  });

  it("provides clean EN and DE copy for every template without PII or blocked terms", () => {
    expect(OPS_SUPPORT_REPLY_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const tpl of OPS_SUPPORT_REPLY_TEMPLATES) {
      for (const locale of ["en", "de"] as const) {
        const text = buildOpsSupportReplyTemplate(tpl.id, locale);
        expect(text.trim().length).toBeGreaterThan(30);
        expect(text).not.toMatch(/XBT\*/u);
        expect(text).not.toMatch(/[A-Z]{2}\d{2}\s?[A-Z0-9]{4}/u);
      }
    }
  });
});
