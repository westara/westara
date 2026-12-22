import { describe, expect, it } from "vitest";

import {
  CONTACT_TOPICS,
  contactClientIp,
  contactInquirySubmitSchema,
  decideContactIntake,
  isContactHoneypotTripped,
  resolveContactLocale,
  storedContactScreenshot,
} from "./contact-inquiry-shared";

describe("contact inquiry contract", () => {
  it("accepts a question and requires where for a bug", () => {
    expect(CONTACT_TOPICS).not.toContain("press");
    expect(
      contactInquirySubmitSchema.safeParse({
        name: "Ada",
        email: "ada@example.com",
        topic: "question",
        message: "How do I import?",
      }).success,
    ).toBe(true);
    const bug = contactInquirySubmitSchema.safeParse({
      name: "Ada",
      email: "ada@example.com",
      topic: "bug",
      message: "Import stopped.",
    });
    expect(bug.success).toBe(false);
    expect(
      contactInquirySubmitSchema.safeParse({
        name: "Ada\u0000",
        email: "ada@example.com",
        topic: "question",
        message: "Hi",
      }).success,
    ).toBe(false);
  });

  it("treats a filled honeypot as a trip and resolves locale", () => {
    expect(isContactHoneypotTripped({ website: " " })).toBe(false);
    expect(isContactHoneypotTripped({ website: "bot" })).toBe(true);
    expect(resolveContactLocale("DE-AT")).toBe("de");
    expect(resolveContactLocale("ru-RU")).toBe("ru");
    expect(resolveContactLocale("fr")).toBe("en");
  });

  it("lets a duplicate win over the rate caps", () => {
    expect(
      decideContactIntake({
        emailCount: 9,
        ipCount: 9,
        globalCount: 90,
        duplicate: true,
      }),
    ).toBe("duplicate");
    expect(
      decideContactIntake({
        emailCount: 5,
        ipCount: 0,
        globalCount: 0,
        duplicate: false,
      }),
    ).toBe("rate");
    expect(
      decideContactIntake({
        emailCount: 0,
        ipCount: null,
        globalCount: 0,
        duplicate: false,
      }),
    ).toBe("ok");
  });

  it("stores a small png and rejects a bad screenshot", () => {
    expect(storedContactScreenshot(null)).toBeNull();
    expect(storedContactScreenshot("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "iVBORw0KGgo=",
    );
    expect(() =>
      storedContactScreenshot("data:text/plain;base64,YQ=="),
    ).toThrow("SCREENSHOT");
    expect(contactClientIp("203.0.113.8, 10.0.0.1")).toBe("203.0.113.8");
    expect(contactClientIp("not-an-ip")).toBeNull();
  });
});
