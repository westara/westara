import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { browserAskedForEmailLink, emailLinkBrowserCookie } = await import(
  "@/lib/auth/email-link-browser"
);

function mark(email: string): string {
  const cookie = emailLinkBrowserCookie(email);
  if (!cookie) throw new Error("expected a cookie");
  return cookie.slice(cookie.indexOf("=") + 1, cookie.indexOf(";"));
}

describe("email link browser mark", () => {
  beforeEach(() => {
    vi.stubEnv("NEXTAUTH_SECRET", "vitest-email-link-browser-secret-000000");
    vi.stubEnv("AUTH_SECRET", "vitest-email-link-browser-secret-000000");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("skips the button only for the address this browser asked for", () => {
    const cookieValue = mark("Mia@Example.com");
    expect(
      browserAskedForEmailLink({ cookieValue, email: "mia@example.com" }),
    ).toBe(true);
    // Someone else's link, opened by a person who asked for their own.
    expect(
      browserAskedForEmailLink({ cookieValue, email: "eve@example.com" }),
    ).toBe(false);
  });

  it("says no without a cookie, without an address, and to a guess", () => {
    const email = "mia@example.com";
    for (const cookieValue of [null, undefined, "", "guess", "x".repeat(43)]) {
      expect(browserAskedForEmailLink({ cookieValue, email })).toBe(false);
    }
    expect(
      browserAskedForEmailLink({ cookieValue: mark(email), email: "" }),
    ).toBe(false);
  });

  it("is readable by the confirm page alone, never by scripts", () => {
    const cookie = emailLinkBrowserCookie("mia@example.com") ?? "";
    expect(cookie).toContain("Path=/auth/confirm");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("mia");
  });

  it("sets nothing without an address and never copies input into a header", () => {
    expect(emailLinkBrowserCookie("not an address")).toBeNull();
    expect(emailLinkBrowserCookie("")).toBeNull();
    const cookie = emailLinkBrowserCookie("a@b.c\r\nSet-Cookie: x=1") ?? "";
    expect(cookie).not.toMatch(/[\r\n]|x=1/);
  });
});
