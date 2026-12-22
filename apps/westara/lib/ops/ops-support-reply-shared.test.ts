import { describe, expect, it } from "vitest";

import {
  buildOpsSupportReplyEmail,
  opsSupportReplyAddress,
  opsSupportReplyBody,
  opsSupportReplyGate,
  opsSupportReplySubject,
  parseOpsSupportReply,
} from "@/lib/ops/ops-support-reply-shared";

const NOW = new Date("2026-10-24T12:00:00.000Z");

describe("ops support reply", () => {
  it("accepts one trimmed body and rejects an empty one", () => {
    expect(parseOpsSupportReply({ body: "  Hallo Lena  " })).toEqual({
      body: "Hallo Lena",
    });
    expect(parseOpsSupportReply({ body: "   " })).toBeNull();
    expect(opsSupportReplyBody("x".repeat(5001))).toBeNull();
  });

  it("locks a live unsent reply and drops only an abandoned one", () => {
    expect(opsSupportReplyGate(null, NOW)).toBe("clear");
    expect(opsSupportReplyGate("2026-10-24T11:59:30.000Z", NOW)).toBe("locked");
    expect(opsSupportReplyGate("2026-10-24T11:50:00.000Z", NOW)).toBe("locked");
    expect(opsSupportReplyGate("2026-10-24T11:39:00.000Z", NOW)).toBe("stale");
  });

  it("puts the ref on the subject and escapes the body", () => {
    expect(opsSupportReplySubject("CSV-Import schlägt fehl", "W-1234")).toBe(
      "Re: CSV-Import schlägt fehl (W-1234)",
    );
    expect(opsSupportReplyAddress("lena@example.org")).toBe("lena@example.org");
    expect(opsSupportReplyAddress("not an address")).toBeNull();
    const mail = buildOpsSupportReplyEmail({
      assetOrigin: "https://westara.io",
      locale: "de",
      ref: "W-1234",
      subject: "Import",
      reply: "Hallo <Lena>",
      original: "Mein Konto",
    });
    expect(mail.subject).toBe("Re: Import (W-1234)");
    expect(mail.html).toContain("Hallo &lt;Lena&gt;");
    expect(mail.html).not.toContain("Hallo <Lena>");
    expect(mail.text).toContain("Deine Nachricht");
    expect(mail.text).toContain("Westara Support · W-1234");
  });
});
