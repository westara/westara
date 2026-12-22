import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getClientIp } from "./request-ip";

describe("getClientIp", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null when there are no headers", () => {
    expect(getClientIp(undefined)).toBeNull();
    expect(getClientIp(null)).toBeNull();
  });

  it("prefers x-vercel-forwarded-for over spoofable XFF", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.7, 70.41.3.18",
      "x-vercel-forwarded-for": "198.51.100.9",
    });
    expect(getClientIp(headers)).toBe("198.51.100.9");
  });

  it("uses the last x-forwarded-for hop when Vercel header is absent", () => {
    expect(getClientIp({ "x-forwarded-for": "203.0.113.7, 70.41.3.18" })).toBe(
      "70.41.3.18",
    );
  });

  it("handles array header values", () => {
    expect(getClientIp({ "x-vercel-forwarded-for": ["198.51.100.9"] })).toBe(
      "198.51.100.9",
    );
  });

  it("falls back to x-real-ip when forwarded headers are absent", () => {
    expect(getClientIp({ "x-real-ip": "192.0.2.44" })).toBe("192.0.2.44");
  });

  it("returns null when no forwarded headers exist", () => {
    expect(getClientIp({ "user-agent": "test" })).toBeNull();
  });

  it("ignores x-vercel-forwarded-for when not running on Vercel", () => {
    vi.stubEnv("VERCEL", "");
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.7, 70.41.3.18",
      "x-vercel-forwarded-for": "198.51.100.9",
    });
    expect(getClientIp(headers)).toBe("70.41.3.18");
    expect(
      getClientIp({ "x-vercel-forwarded-for": "198.51.100.9" }),
    ).toBeNull();
  });
});
