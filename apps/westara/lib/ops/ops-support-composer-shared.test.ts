import { describe, expect, it } from "vitest";

import {
  opsSupportComposerIntent,
  opsSupportReplyPreview,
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
