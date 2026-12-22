import { afterEach, describe, expect, it } from "vitest";

import { GET } from "@/app/.well-known/openai-apps-challenge/route";
import { openAiAppsChallengeToken } from "@/lib/captain/mcp/mcp-shared";

const KEY = "OPENAI_APPS_CHALLENGE_TOKEN";
const previous = process.env[KEY];

afterEach(() => {
  if (previous === undefined) delete process.env[KEY];
  else process.env[KEY] = previous;
});

describe("GET /.well-known/openai-apps-challenge", () => {
  it("returns 404 while the token is unset", async () => {
    delete process.env[KEY];
    const response = GET();
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns exactly the token as plain text", async () => {
    process.env[KEY] = "  synthetic-challenge-token_123  ";
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(await response.text()).toBe("synthetic-challenge-token_123");
  });

  it("refuses a malformed token rather than serving it", async () => {
    process.env[KEY] = "two tokens";
    expect(GET().status).toBe(404);
    process.env[KEY] = '{"token":"x"}\n{"token":"y"}';
    expect(GET().status).toBe(404);
  });
});

describe("openAiAppsChallengeToken", () => {
  it("accepts one printable token up to 512 chars", () => {
    expect(openAiAppsChallengeToken("abc")).toBe("abc");
    expect(openAiAppsChallengeToken("a".repeat(512))).toBe("a".repeat(512));
    expect(openAiAppsChallengeToken("a".repeat(513))).toBeNull();
    expect(openAiAppsChallengeToken("")).toBeNull();
    expect(openAiAppsChallengeToken(undefined)).toBeNull();
    expect(openAiAppsChallengeToken("tab\there")).toBeNull();
    expect(openAiAppsChallengeToken("ümlaut")).toBeNull();
  });
});
