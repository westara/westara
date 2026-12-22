import { describe, expect, it } from "vitest";

import { GET, POST } from "./route";

const SESSION_COOKIE_NAMES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
] as const;

function sameOriginHeaders(): HeadersInit {
  return {
    "sec-fetch-site": "same-origin",
    origin: "https://app.westara.io",
    referer: "https://app.westara.io/bridge",
  };
}

describe("GET /auth/clear-stale", () => {
  it("rejects a cross-site GET without clearing cookies", () => {
    const response = GET(
      new Request("https://app.westara.io/auth/clear-stale", {
        headers: { "sec-fetch-site": "cross-site" },
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("returns an auto-POST lander for a same-origin GET", async () => {
    const response = GET(
      new Request("https://app.westara.io/auth/clear-stale", {
        headers: sameOriginHeaders(),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const body = await response.text();
    expect(body).toContain('method="POST"');
    expect(body).toContain('action="/auth/clear-stale"');
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe("POST /auth/clear-stale", () => {
  it("rejects a cross-site POST without clearing cookies", () => {
    const response = POST(
      new Request("https://app.westara.io/auth/clear-stale", {
        method: "POST",
        headers: {
          "sec-fetch-site": "cross-site",
          origin: "https://evil.example",
        },
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("rejects a headerless POST without clearing cookies", () => {
    const response = POST(
      new Request("https://app.westara.io/auth/clear-stale", {
        method: "POST",
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("clears the cookie on a public Host behind the standalone bind", () => {
    const response = POST(
      new Request("http://0.0.0.0:3103/auth/clear-stale", {
        method: "POST",
        headers: {
          host: "app.westara.io",
          origin: "https://app.westara.io",
          "sec-fetch-site": "same-origin",
        },
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://app.westara.io/login",
    );
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("accepts the browser Host when standalone binds to 0.0.0.0", () => {
    const response = POST(
      new Request("http://0.0.0.0:3103/auth/clear-stale", {
        method: "POST",
        headers: {
          host: "localhost:3103",
          origin: "http://localhost:3103",
          referer: "http://localhost:3103/auth/clear-stale",
          "sec-fetch-site": "same-origin",
        },
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3103/login",
    );
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it.each<Record<string, string>>([
    { host: "localhost:3103" },
    { host: "localhost:3103", origin: "https://evil.example" },
    {
      host: "localhost:3103",
      origin: "https://evil.example",
      "x-forwarded-host": "evil.example",
    },
    { host: "localhost:3103", "sec-fetch-site": "cross-site" },
  ])("rejects untrusted standalone POST %#", (headers) => {
    const response = POST(
      new Request("http://0.0.0.0:3103/auth/clear-stale", {
        method: "POST",
        headers,
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("expires the session cookies and redirects to /login", () => {
    const response = POST(
      new Request("https://app.westara.io/auth/clear-stale", {
        method: "POST",
        headers: sameOriginHeaders(),
      }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://app.westara.io/login",
    );
    expect(response.headers.get("cache-control")).toContain("no-store");

    const setCookies = response.headers.getSetCookie();
    for (const name of SESSION_COOKIE_NAMES) {
      const cookieNames = [
        name,
        `${name}.0`,
        `${name}.1`,
        `${name}.2`,
        `${name}.3`,
      ];
      for (const cookieName of cookieNames) {
        const header = setCookies.find((line) =>
          line.startsWith(`${cookieName}=`),
        );
        expect(header, cookieName).toBeTruthy();
        expect(header).toContain("Max-Age=0");
        expect(header).toContain("HttpOnly");
        expect(header).toContain("Path=/");
        expect(header?.toLowerCase()).toContain("samesite=lax");
        if (cookieName.startsWith("__Secure-")) {
          expect(header).toContain("Secure");
        }
      }
    }
  });
});
