import { describe, expect, it } from "vitest";

import {
  isMcpOauthClientReadRetryable,
  MCP_OAUTH_SERVER_ERROR_DESCRIPTION,
  MCP_OAUTH_UNAVAILABLE_DESCRIPTION,
  mcpOauthDbFailure,
} from "@/lib/captain/mcp/mcp-oauth-http-shared";

function wrapped(
  code: string,
  message = "Failed query: select from mcp_oauth_clients",
): Error {
  return Object.assign(new Error(message), { cause: { code } });
}

describe("mcp OAuth database failures", () => {
  it("maps a missing table and a bad uuid to server_error", () => {
    for (const code of ["42P01", "42703", "22P02", "23505"]) {
      const failure = mcpOauthDbFailure(wrapped(code));
      expect(failure).toMatchObject({
        error: "server_error",
        status: 500,
        sqlstate: code,
        description: MCP_OAUTH_SERVER_ERROR_DESCRIPTION,
      });
      expect(failure.description).not.toContain("Failed query");
      expect(failure.description).not.toContain("mcp_oauth");
    }
  });

  it("maps connection loss, lock aborts, and statement timeout to temporarily_unavailable", () => {
    for (const code of [
      "08006",
      "57P01",
      "40001",
      "40P01",
      "57014",
      "ETIMEDOUT",
    ]) {
      const failure = mcpOauthDbFailure(wrapped(code, "connection terminated"));
      expect(failure.error).toBe("temporarily_unavailable");
      expect(failure.status).toBe(503);
      expect(failure.description).toBe(MCP_OAUTH_UNAVAILABLE_DESCRIPTION);
    }
  });

  it("retries a client-list read only for a lock abort or a statement timeout", () => {
    expect(isMcpOauthClientReadRetryable(wrapped("40001"))).toBe(true);
    expect(isMcpOauthClientReadRetryable(wrapped("40P01"))).toBe(true);
    expect(isMcpOauthClientReadRetryable(wrapped("57014"))).toBe(true);
    expect(isMcpOauthClientReadRetryable(wrapped("42P01"))).toBe(false);
    expect(isMcpOauthClientReadRetryable(wrapped("22P02"))).toBe(false);
    expect(isMcpOauthClientReadRetryable(wrapped("08006"))).toBe(false);
    expect(isMcpOauthClientReadRetryable(wrapped("23505"))).toBe(false);
  });
});
