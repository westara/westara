import { describe, expect, it } from "vitest";
import {
  AUTH_TRANSPORT_BODY_KEYS,
  parseAuthDomainBody,
  splitAuthRequestBody,
  withAuthTransportFields,
} from "@/lib/auth/auth-request-body-shared";
import { registerSchema } from "@/lib/validations/captain";

/**
 * Wire contracts mirrored from production client POST bodies:
 * - components/auth/sign-up-screen.tsx
 * - components/auth/login-screen.tsx (inline register)
 *
 * If a client starts posting a new transport field, add it to
 * AUTH_TRANSPORT_BODY_KEYS and extend these fixtures.
 */
const SIGN_UP_WIRE = {
  email: "captain@example.com",
  password: "password12345",
  displayName: "Captain",
  turnstileToken: "0.fake-turnstile-token-from-production-client",
  captainFocus: "household" as const,
};

const LOGIN_INLINE_REGISTER_WIRE = {
  email: "captain@example.com",
  password: "password12345",
  displayName: "Captain",
  turnstileToken: "0.fake-turnstile-token-from-login-register",
};

describe("splitAuthRequestBody", () => {
  it("strips all AUTH_TRANSPORT_BODY_KEYS from domain", () => {
    const split = splitAuthRequestBody(SIGN_UP_WIRE);
    expect(split.ok).toBe(true);
    if (!split.ok) return;

    for (const key of AUTH_TRANSPORT_BODY_KEYS) {
      expect(split.domain).not.toHaveProperty(key);
    }
    expect(split.turnstileToken).toBe(SIGN_UP_WIRE.turnstileToken);
    expect(split.householdInviteToken).toBeUndefined();
    expect(split.domain).toEqual({
      email: SIGN_UP_WIRE.email,
      password: SIGN_UP_WIRE.password,
      displayName: SIGN_UP_WIRE.displayName,
      captainFocus: SIGN_UP_WIRE.captainFocus,
    });
  });

  it("strips householdInviteToken as transport", () => {
    const split = splitAuthRequestBody({
      ...SIGN_UP_WIRE,
      householdInviteToken: "a".repeat(64),
    });
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    expect(split.householdInviteToken).toBe("a".repeat(64));
    expect(split.domain).not.toHaveProperty("householdInviteToken");
  });

  it("rejects non-objects", () => {
    expect(splitAuthRequestBody(null).ok).toBe(false);
    expect(splitAuthRequestBody([]).ok).toBe(false);
    expect(splitAuthRequestBody("x").ok).toBe(false);
  });
});

describe("parseAuthDomainBody + registerSchema wire contract", () => {
  it("accepts sign-up client payload with turnstileToken (production shape)", () => {
    const result = parseAuthDomainBody(registerSchema, SIGN_UP_WIRE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.turnstileToken).toBe(SIGN_UP_WIRE.turnstileToken);
    expect(result.data.email).toBe(SIGN_UP_WIRE.email);
    expect(result.data.captainFocus).toBe("household");
    // Domain result must never leak transport fields
    expect(result.data).not.toHaveProperty("turnstileToken");
  });

  it("accepts login-screen inline register payload with turnstileToken", () => {
    const result = parseAuthDomainBody(
      registerSchema,
      LOGIN_INLINE_REGISTER_WIRE,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.turnstileToken).toBe(
      LOGIN_INLINE_REGISTER_WIRE.turnstileToken,
    );
  });

  it("accepts payload without turnstile (dev / E2E when Turnstile off)", () => {
    const result = parseAuthDomainBody(registerSchema, {
      email: SIGN_UP_WIRE.email,
      password: SIGN_UP_WIRE.password,
      displayName: SIGN_UP_WIRE.displayName,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.turnstileToken).toBeUndefined();
  });

  it("still rejects unknown domain keys after transport strip (strict)", () => {
    const result = parseAuthDomainBody(registerSchema, {
      ...SIGN_UP_WIRE,
      unexpectedField: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("validation");
  });

  it("documents that raw registerSchema.parse fails on wire payload", () => {
    // Regression: this is the production bug class — never parse wire as domain.
    const raw = registerSchema.safeParse(SIGN_UP_WIRE);
    expect(raw.success).toBe(false);
    if (!raw.success) {
      expect(raw.error.issues.some((i) => i.code === "unrecognized_keys")).toBe(
        true,
      );
    }
  });
});

describe("withAuthTransportFields", () => {
  it("builds a strict wire schema that accepts turnstileToken", () => {
    const wireSchema = withAuthTransportFields(registerSchema);
    const parsed = wireSchema.safeParse(SIGN_UP_WIRE);
    expect(parsed.success).toBe(true);
  });
});
