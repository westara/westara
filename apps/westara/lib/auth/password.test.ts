import { describe, expect, it } from "vitest";

import {
  evaluatePasswordRequirements,
  getPasswordPolicyError,
  hashPassword,
  isPasswordStrongEnough,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  passwordRequirementsAllMet,
  verifyPassword,
  verifyPasswordSafe,
} from "./password";

describe("getPasswordPolicyError", () => {
  it("accepts a strong password", () => {
    expect(getPasswordPolicyError("h0rizon-Wave!9")).toBeNull();
  });

  it("rejects passwords below the minimum length", () => {
    expect(getPasswordPolicyError("short1")).toContain(
      `${MIN_PASSWORD_LENGTH}`,
    );
  });

  it("rejects passwords above the maximum length", () => {
    const tooLong = "a1B".repeat(MAX_PASSWORD_LENGTH);
    expect(getPasswordPolicyError(tooLong)).toContain(`${MAX_PASSWORD_LENGTH}`);
  });

  it("rejects known-common passwords case-insensitively", () => {
    expect(getPasswordPolicyError("Password123")).toMatch(/too common/i);
  });

  it("rejects a single repeated character", () => {
    expect(getPasswordPolicyError("aaaaaaaaaaaa")).toMatch(/repeated/i);
  });

  it("rejects passwords containing the email local part", () => {
    expect(
      getPasswordPolicyError("captainSecret99", {
        email: "captain@example.com",
      }),
    ).toMatch(/email name/i);
  });

  it("ignores email local parts shorter than 3 characters", () => {
    expect(
      getPasswordPolicyError("ab-Strong-42x", { email: "ab@x.io" }),
    ).toBeNull();
  });
});

describe("isPasswordStrongEnough", () => {
  it("mirrors getPasswordPolicyError", () => {
    expect(isPasswordStrongEnough("h0rizon-Wave!9")).toBe(true);
    expect(isPasswordStrongEnough("short")).toBe(false);
  });
});

describe("evaluatePasswordRequirements", () => {
  it("marks min length when long enough", () => {
    const short = evaluatePasswordRequirements("short");
    expect(short.find((r) => r.id === "minLength")?.met).toBe(false);
    const long = evaluatePasswordRequirements("long-enough-1");
    expect(long.find((r) => r.id === "minLength")?.met).toBe(true);
  });

  it("flags common passwords", () => {
    const rows = evaluatePasswordRequirements("password123");
    expect(rows.find((r) => r.id === "notCommon")?.met).toBe(false);
  });

  it("includes email rule when local part is long enough", () => {
    const rows = evaluatePasswordRequirements("max-secret-99", {
      email: "max@example.com",
    });
    expect(rows.some((r) => r.id === "notEmailLocal")).toBe(true);
    expect(rows.find((r) => r.id === "notEmailLocal")?.met).toBe(false);
  });

  it("allMet when policy would accept", () => {
    expect(passwordRequirementsAllMet("h0rizon-Wave!9")).toBe(true);
    expect(passwordRequirementsAllMet("short")).toBe(false);
  });

  it("allMet is false when over max length even if checklist rows look fine", () => {
    const tooLong = `${"a1B!".repeat(40)}extra`; // > 128
    expect(tooLong.length).toBeGreaterThan(MAX_PASSWORD_LENGTH);
    expect(passwordRequirementsAllMet(tooLong)).toBe(false);
  });
});

describe("verifyPasswordSafe", () => {
  it("returns true for a matching hash", async () => {
    const hash = await hashPassword("h0rizon-Wave!9");
    // Vitest cost is 4 so the suite is not CPU-bound. Production stays at 12.
    expect(hash.startsWith("$2b$04$")).toBe(true);
    expect(await verifyPasswordSafe("h0rizon-Wave!9", hash)).toBe(true);
  });

  it("returns false for a wrong password", async () => {
    const hash = await hashPassword("h0rizon-Wave!9");
    expect(await verifyPasswordSafe("nope-nope-nope", hash)).toBe(false);
  });

  it("returns false (without throwing) when no hash is stored", async () => {
    expect(await verifyPasswordSafe("anything-here", null)).toBe(false);
    expect(await verifyPasswordSafe("anything-here", undefined)).toBe(false);
  });
});

describe("hashPassword / verifyPassword", () => {
  it("round-trips", async () => {
    const hash = await hashPassword("h0rizon-Wave!9");
    expect(await verifyPassword("h0rizon-Wave!9", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });
});
