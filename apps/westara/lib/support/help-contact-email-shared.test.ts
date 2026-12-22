import { describe, expect, it } from "vitest";
import { opsSupportSearchPattern } from "@/lib/ops/ops-support-queue-shared";
import { buildHelpContactConfirmationEmail } from "@/lib/support/help-contact-email-shared";

describe("help contact confirmation", () => {
  it("promises two working days and names the ref", () => {
    const mail = buildHelpContactConfirmationEmail({
      assetOrigin: "https://westara.io",
      locale: "de",
      ref: "W-20",
      message: "Die Kurve ist leer",
    });
    expect(mail.subject).toBe("Wir haben deine Nachricht erhalten (W-20)");
    expect(mail.text).toContain("zwei Werktagen");
    expect(mail.text).not.toContain("24");
    expect(mail.html).toContain("W-20");
  });
});

describe("ops support search", () => {
  it("ignores a one-character query and strips wildcards", () => {
    expect(opsSupportSearchPattern(" a ")).toBeNull();
    expect(opsSupportSearchPattern("W-12")).toBe("%W-12%");
    expect(opsSupportSearchPattern("100%_done")).toBe("%100done%");
  });
});
