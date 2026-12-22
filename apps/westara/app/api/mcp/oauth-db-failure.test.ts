import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const exchangeMcpAuthorizationCode = vi.fn();
const refreshMcpAccessToken = vi.fn();
const validateMcpAuthorizationRequest = vi.fn();
const grantMcpAuthorization = vi.fn();

vi.mock("@/lib/captain/mcp/mcp-flags", () => ({
  isMcpConnectorEnabled: () => true,
}));
vi.mock("@/lib/captain/mcp/mcp-oauth-server", () => ({
  exchangeMcpAuthorizationCode: (...args: unknown[]) =>
    exchangeMcpAuthorizationCode(...args),
  refreshMcpAccessToken: (...args: unknown[]) => refreshMcpAccessToken(...args),
  validateMcpAuthorizationRequest: (...args: unknown[]) =>
    validateMcpAuthorizationRequest(...args),
  grantMcpAuthorization: (...args: unknown[]) => grantMcpAuthorization(...args),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => Promise.resolve("11111111-1111-4111-8111-111111111111"),
}));

import { POST as grantPost } from "@/app/api/mcp/authorize/grant/route";
import { GET as authorizeGet } from "@/app/api/mcp/authorize/route";
import { POST as tokenPost } from "@/app/api/mcp/token/route";
import {
  MCP_OAUTH_SERVER_ERROR_DESCRIPTION,
  MCP_OAUTH_UNAVAILABLE_DESCRIPTION,
} from "@/lib/captain/mcp/mcp-oauth-http-shared";

function queryError(code: string): Error {
  return Object.assign(
    new Error("Failed query: insert into mcp_oauth_tokens"),
    {
      cause: { code },
    },
  );
}

describe("MCP OAuth routes hide database failures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns server_error JSON when the token insert hits a missing column", async () => {
    exchangeMcpAuthorizationCode.mockRejectedValue(queryError("42703"));
    const response = await tokenPost(
      new Request("http://localhost/api/mcp/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: "cursor",
          code: "code",
          code_verifier: "verifier",
        }),
      }),
    );
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toMatchObject({
      error: "server_error",
      error_description: MCP_OAUTH_SERVER_ERROR_DESCRIPTION,
    });
    expect(JSON.stringify(body)).not.toContain("Failed query");
    expect(JSON.stringify(body)).not.toContain("mcp_oauth_tokens");
  });

  it("returns temporarily_unavailable JSON when the refresh lookup loses the connection", async () => {
    refreshMcpAccessToken.mockRejectedValue(queryError("08006"));
    const response = await tokenPost(
      new Request("http://localhost/api/mcp/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "refresh_token",
          client_id: "cursor",
          refresh_token: "refresh",
        }),
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: "temporarily_unavailable",
      error_description: MCP_OAUTH_UNAVAILABLE_DESCRIPTION,
    });
  });

  it("keeps an invalid_grant as HTTP 400", async () => {
    exchangeMcpAuthorizationCode.mockResolvedValue({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });
    const response = await tokenPost(
      new Request("http://localhost/api/mcp/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: "cursor",
          code: "code",
          code_verifier: "verifier",
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_grant" });
  });

  it("returns server_error JSON when authorize cannot read clients", async () => {
    validateMcpAuthorizationRequest.mockRejectedValue(queryError("42P01"));
    const response = await authorizeGet(
      new Request(
        "http://localhost/api/mcp/authorize?client_id=cursor&redirect_uri=http://localhost/callback&response_type=code&code_challenge=abc&code_challenge_method=S256&scope=budget.summary.read",
      ),
    );
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toBe("server_error");
    expect(response.headers.get("location")).toBeNull();
  });

  it("returns the consent error envelope when the grant write fails", async () => {
    validateMcpAuthorizationRequest.mockResolvedValue({
      kind: "consent",
      clientId: "cursor",
      scopes: ["budget.summary.read"],
      state: null,
      resource: null,
    });
    grantMcpAuthorization.mockRejectedValue(queryError("08006"));
    const response = await grantPost(
      new Request("http://localhost/api/mcp/authorize/grant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId: "cursor",
          redirectUri: "http://localhost:8787/callback",
          scope: "budget.summary.read",
          requestedScope: "budget.summary.read",
          codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
          codeChallengeMethod: "S256",
        }),
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: MCP_OAUTH_UNAVAILABLE_DESCRIPTION,
      code: "TEMPORARILY_UNAVAILABLE",
    });
  });
});
