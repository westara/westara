import { describe, expect, it } from "vitest";
import { parseAuthDomainBody } from "@/lib/auth/auth-request-body-shared";
import { registerSchema } from "@/lib/validations/captain";

/**
 * Domain schema contract. Wire payloads with turnstileToken are covered in
 * lib/auth/auth-request-body-shared.test.ts (client fixtures).
 */
describe("registerSchema (domain)", () => {
  const valid = {
    email: "captain@example.com",
    password: "password12345",
    displayName: "Captain",
    captainFocus: "household" as const,
  };

  it("accepts a valid domain payload", () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects turnstileToken as an unrecognized key (must strip first)", () => {
    const parsed = registerSchema.safeParse({
      ...valid,
      turnstileToken: "0.fake-turnstile-token",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((i) => i.code === "unrecognized_keys"),
      ).toBe(true);
    }
  });

  it("parseAuthDomainBody accepts the same payload with turnstileToken", () => {
    const result = parseAuthDomainBody(registerSchema, {
      ...valid,
      turnstileToken: "0.fake-turnstile-token",
    });
    expect(result.ok).toBe(true);
  });

  it("accepts optional productNotesConsent and ignores omission", () => {
    expect(
      registerSchema.safeParse({ ...valid, productNotesConsent: true }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({ ...valid, productNotesConsent: false })
        .success,
    ).toBe(true);
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts an ignored notes text key and does not require it", () => {
    expect(
      registerSchema.safeParse({
        ...valid,
        productNotesConsent: true,
        notesConsentTextKey: "notes-v2.checkbox",
        notesConsentText: "client wording that the server must ignore",
      }).success,
    ).toBe(true);
  });

  it("accepts optional marketing attribution", () => {
    expect(
      registerSchema.safeParse({
        ...valid,
        attribution: {
          plan: "solo",
          source: "marketing_site",
          ref: "partner_01",
          code: "save20",
          utm_source: "ad",
        },
      }).success,
    ).toBe(true);
  });
});
