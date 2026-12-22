import { afterEach, describe, expect, it, vi } from "vitest";

import { secureAuthCookiesEnabled } from "@/lib/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("secureAuthCookiesEnabled", () => {
  it("uses secure cookies for https NEXTAUTH_URL", () => {
    vi.stubEnv("NEXTAUTH_URL", "https://app.westara.io");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(secureAuthCookiesEnabled()).toBe(true);
  });

  it("uses secure cookies on Vercel even when env URL is http (prod misconfig)", () => {
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3003");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "production");
    expect(secureAuthCookiesEnabled()).toBe(true);
  });

  it("uses non-secure cookies for local http dev", () => {
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3003");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(secureAuthCookiesEnabled()).toBe(false);
  });

  it("defaults to secure cookies when URL is unset on Vercel", () => {
    vi.stubEnv("NEXTAUTH_URL", "");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "production");
    expect(secureAuthCookiesEnabled()).toBe(true);
  });
});
