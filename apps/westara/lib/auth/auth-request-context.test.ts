import { describe, expect, it } from "vitest";

import {
  applyAuthFlowErrorToJsonResponse,
  markTurnstilePassConsumed,
  peekAuthFlowError,
  peekAuthTurnstilePass,
  peekTurnstilePassConsumed,
  runAuthRequestContext,
  setAuthFlowError,
} from "./auth-request-context";
import { overlayAuthFlowErrorOnRedirectUrl } from "./auth-signin-result-shared";

describe("auth request context", () => {
  it("exposes the Turnstile pass inside the run callback", async () => {
    await runAuthRequestContext("payload.sig", async () => {
      expect(peekAuthTurnstilePass()).toBe("payload.sig");
      setAuthFlowError("RATE_LIMITED");
      expect(peekAuthFlowError()).toBe("RATE_LIMITED");
    });
    expect(peekAuthTurnstilePass()).toBeUndefined();
    expect(peekAuthFlowError()).toBeUndefined();
  });

  it("keeps context across await in the same run", async () => {
    await runAuthRequestContext("pass.token", async () => {
      await Promise.resolve();
      expect(peekAuthTurnstilePass()).toBe("pass.token");
    });
  });

  it("records consume so the route can expire the pass cookie", async () => {
    await runAuthRequestContext("payload.sig", async () => {
      expect(peekTurnstilePassConsumed()).toBe(false);
      markTurnstilePassConsumed();
      expect(peekTurnstilePassConsumed()).toBe(true);
    });
    expect(peekTurnstilePassConsumed()).toBe(false);
  });
});

describe("applyAuthFlowErrorToJsonResponse", () => {
  it("drops content-length when overlaying a longer error code", async () => {
    await runAuthRequestContext(undefined, async () => {
      setAuthFlowError("TURNSTILE_FAILED");
      const body = JSON.stringify({
        url: "http://localhost:3003/api/auth/error?error=EmailSignin",
      });
      const res = new Response(body, {
        status: 200,
        headers: {
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(body)),
        },
      });
      const next = await applyAuthFlowErrorToJsonResponse(
        res,
        "http://localhost:3003",
      );
      expect(next.headers.get("content-length")).toBeNull();
      const data = (await next.json()) as { url?: string };
      expect(data.url).toContain("error=TURNSTILE_FAILED");
    });
  });
});

describe("overlayAuthFlowErrorOnRedirectUrl (response rewrite)", () => {
  it("is a no-op when the code is already on the URL", () => {
    const url = "http://localhost:3003/login?error=RATE_LIMITED";
    expect(overlayAuthFlowErrorOnRedirectUrl(url, "RATE_LIMITED")).toBe(url);
  });
});
