/**
 * The emailed-link parts of the sign-in route: what it takes out of the form,
 * what it remembers, and where an old link leads. NextAuth itself is a stub.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { peekAuthEmailLink } from "@/lib/auth/auth-request-context";
import { EMAIL_LINK_BROWSER_COOKIE } from "@/lib/auth/email-link-browser";
import type { EmailLinkRequest } from "@/lib/auth/email-link-handoff-shared";

const seen = vi.hoisted(() => ({
  body: "",
  link: undefined as unknown,
  answer: null as Response | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next-auth", () => ({
  default: () => async (req: Request) => {
    seen.body = req.method === "POST" ? await req.text() : "";
    seen.link = peekAuthEmailLink();
    return (
      seen.answer ??
      Response.json({ url: "https://app.example.com/login?sent=1" })
    );
  },
}));
vi.mock("@/lib/auth/config", () => ({ getAuthOptions: () => ({}) }));
vi.mock("@/lib/captain/referral/referral", () => ({
  bindReferralOauthTicket: async () => undefined,
}));

const { GET, POST } = await import("./route");

const ORIGIN = "https://app.example.com";
const INVITE = `/invite?token=${"f".repeat(64)}`;
const context = {} as Parameters<typeof GET>[1];

function signIn(provider: string, fields: Record<string, string>) {
  return POST(
    new NextRequest(`${ORIGIN}/api/auth/signin/${provider}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
    context,
  );
}

describe("emailed link through the sign-in route", () => {
  beforeEach(() => {
    seen.body = "";
    seen.link = undefined;
    seen.answer = null;
  });

  it("hands the sign-up facts on and keeps them out of NextAuth", async () => {
    const res = await signIn("email", {
      email: "mia@example.com",
      callbackUrl: `${ORIGIN}${INVITE}`,
      csrfToken: "csrf",
      signup: "source=pricing",
    });
    const link = seen.link as EmailLinkRequest;
    expect(link.callbackPath).toBe(INVITE);
    expect(link.signup?.attribution).toMatchObject({ source: "pricing" });
    const forwarded = new URLSearchParams(seen.body);
    expect(forwarded.get("signup")).toBeNull();
    expect(forwarded.get("email")).toBe("mia@example.com");
    expect(res.headers.get("set-cookie")).toContain(EMAIL_LINK_BROWSER_COOKIE);
  });

  it("marks the browser for emailed links only", async () => {
    const res = await signIn("google", {
      email: "mia@example.com",
      csrfToken: "csrf",
    });
    expect(seen.link).toBeUndefined();
    expect(res.headers.get("set-cookie") ?? "").not.toContain(
      EMAIL_LINK_BROWSER_COOKIE,
    );
  });

  it("reads the invite from the link itself, not from a cookie", async () => {
    await GET(
      new NextRequest(
        `${ORIGIN}/api/auth/callback/email?${new URLSearchParams({
          token: "t",
          email: "mia@example.com",
          callbackUrl: `${ORIGIN}${INVITE}`,
        })}`,
      ),
      context,
    );
    expect((seen.link as EmailLinkRequest).callbackPath).toBe(INVITE);
  });

  it("an old link leads to a login that knows the address and the invite", async () => {
    seen.answer = new Response(null, {
      status: 302,
      headers: { location: `${ORIGIN}/api/auth/error?error=Verification` },
    });
    const res = await GET(
      new NextRequest(
        `${ORIGIN}/api/auth/callback/email?${new URLSearchParams({
          token: "t",
          email: "mia@example.com",
          callbackUrl: `${ORIGIN}${INVITE}`,
        })}`,
      ),
      context,
    );
    const location = new URL(res.headers.get("location") ?? "");
    expect(res.status).toBe(302);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("email")).toBe("mia@example.com");
    expect(location.searchParams.get("callbackUrl")).toBe(INVITE);
  });
});
