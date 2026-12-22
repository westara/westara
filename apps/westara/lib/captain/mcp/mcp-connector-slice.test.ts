import { afterEach, describe, expect, it } from "vitest";

import {
  MCP_INSPECTOR_CLI_REDIRECT_URI,
  MCP_INSPECTOR_WEB_REDIRECT_URI,
  matchMcpRedirectUri,
  normalizeMcpRedirectUris,
} from "@/lib/captain/mcp/mcp-redirect-shared";
import {
  buildMcpHealthBody,
  buildMcpServerDiscovery,
  intersectGrantedMcpScopes,
  mcpAudienceMatches,
  mcpAuthorizationIssuer,
  mcpAuthorizationRedirect,
  mcpResourceUri,
} from "@/lib/captain/mcp/mcp-shared";
import {
  buildMcpStaticBearerPrincipal,
  describeMcpStaticBearer,
  mcpStaticBearerMatches,
  mcpStaticBearerTokenId,
  resolveMcpStaticBearer,
} from "@/lib/captain/mcp/mcp-static-bearer-shared";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "static-bearer-token-value-with-32-characters";

describe("MCP redirect URIs", () => {
  it("treats an empty list as deny-all", () => {
    expect(normalizeMcpRedirectUris([])).toEqual({ ok: true, uris: [] });
    expect(normalizeMcpRedirectUris(["", "  "])).toEqual({
      ok: true,
      uris: [],
    });
  });

  it("keeps exact https, loopback http, and the Cursor private scheme", () => {
    const result = normalizeMcpRedirectUris([
      " https://grok.com/connectors-oauth-exchange-code/ ",
      "http://localhost:8787/callback",
      "http://127.0.0.1:6274/oauth/callback",
      "cursor://anysphere.cursor-mcp/oauth/callback",
      "https://www.cursor.com/agents/mcp/oauth/callback",
    ]);
    expect(result).toEqual({
      ok: true,
      uris: [
        "https://grok.com/connectors-oauth-exchange-code/",
        "http://localhost:8787/callback",
        "http://127.0.0.1:6274/oauth/callback",
        "cursor://anysphere.cursor-mcp/oauth/callback",
        "https://www.cursor.com/agents/mcp/oauth/callback",
      ],
    });
  });

  it("rejects open-redirect shapes", () => {
    expect(normalizeMcpRedirectUris(["http://evil.test/callback"]).ok).toBe(
      false,
    );
    expect(normalizeMcpRedirectUris(["javascript:alert(1)"]).ok).toBe(false);
    expect(
      normalizeMcpRedirectUris(["https://example.com/cb#fragment"]).ok,
    ).toBe(false);
    expect(normalizeMcpRedirectUris(["https://*.example.com/cb"]).ok).toBe(
      false,
    );
    expect(
      normalizeMcpRedirectUris(["https://user:pass@example.com/cb"]).ok,
    ).toBe(false);
    expect(normalizeMcpRedirectUris(["/relative"]).ok).toBe(false);
  });

  it("keeps the four production callbacks unchanged and matches them exactly", () => {
    const uris = [
      "https://grok.com/connectors-oauth-exchange-code/",
      "https://www.cursor.com/agents/mcp/oauth/callback",
      "cursor://anysphere.cursor-mcp/oauth/callback",
      "http://localhost:8787/callback",
    ];
    expect(normalizeMcpRedirectUris(uris)).toEqual({ ok: true, uris });
    for (const uri of uris) {
      expect(matchMcpRedirectUri(uris, uri)).toEqual({ ok: true });
    }
    for (const denied of [
      "http://localhost:8787/callback/",
      "http://127.0.0.1:8787/callback",
      "https://cursor.com/agents/mcp/oauth/callback",
    ]) {
      expect(matchMcpRedirectUri(uris, denied).ok).toBe(false);
    }
  });

  it("drops duplicate exact strings", () => {
    expect(
      normalizeMcpRedirectUris([
        "https://example.com/cb",
        "https://example.com/cb",
      ]),
    ).toEqual({ ok: true, uris: ["https://example.com/cb"] });
  });

  it("allows an exact redirect and denies an empty list or a mismatch", () => {
    expect(
      matchMcpRedirectUri(
        [MCP_INSPECTOR_WEB_REDIRECT_URI],
        MCP_INSPECTOR_WEB_REDIRECT_URI,
      ),
    ).toEqual({ ok: true });
    expect(
      matchMcpRedirectUri(
        [MCP_INSPECTOR_WEB_REDIRECT_URI, MCP_INSPECTOR_CLI_REDIRECT_URI],
        ` ${MCP_INSPECTOR_CLI_REDIRECT_URI} `,
      ),
    ).toEqual({ ok: true });

    const empty = matchMcpRedirectUri(
      [],
      "http://127.0.0.1:6274/oauth/callback",
    );
    expect(empty).toEqual({
      ok: false,
      error: "invalid_request",
      description: "This client has no registered redirect URI.",
    });

    const mismatch = matchMcpRedirectUri(
      [MCP_INSPECTOR_WEB_REDIRECT_URI],
      "http://localhost:6274/oauth/callback",
    );
    expect(mismatch).toEqual({
      ok: false,
      error: "invalid_request",
      description: "redirect_uri does not match a registered value.",
    });

    const missing = matchMcpRedirectUri([MCP_INSPECTOR_WEB_REDIRECT_URI], "  ");
    expect(missing).toEqual({
      ok: false,
      error: "invalid_request",
      description: "redirect_uri is required.",
    });

    for (const denied of [empty, mismatch, missing]) {
      if (denied.ok) continue;
      expect(denied.description).not.toContain("6274");
      expect(denied.description).not.toContain("localhost");
      expect(denied.description).not.toContain("http");
    }
  });
});

describe("MCP granted scopes", () => {
  it("persists only the intersection of requested and ticked scopes", () => {
    expect(
      intersectGrantedMcpScopes(
        "budget.summary.read budget.transactions.read budget.rules.read",
        "budget.transactions.read",
      ),
    ).toEqual(["budget.transactions.read"]);
  });

  it("does not grant a scope the client did not request", () => {
    expect(
      intersectGrantedMcpScopes(
        "budget.summary.read",
        "budget.summary.read budget.contracts.read",
      ),
    ).toEqual(["budget.summary.read"]);
  });

  it("drops unknown scopes and an empty tick list", () => {
    expect(
      intersectGrantedMcpScopes(
        "budget.summary.read not-a-scope",
        "not-a-scope",
      ),
    ).toEqual([]);
    expect(intersectGrantedMcpScopes("budget.summary.read", "")).toEqual([]);
  });
});

describe("MCP static bearer", () => {
  it("is off unless the flag is explicitly on", () => {
    expect(
      resolveMcpStaticBearer({
        MCP_CONNECTOR_STATIC_BEARER_TOKEN: TOKEN,
        MCP_CONNECTOR_STATIC_BEARER_USER_ID: USER_ID,
        MCP_CONNECTOR_STATIC_BEARER_SCOPES: "budget.summary.read",
      }),
    ).toEqual({ config: null, misconfigured: false });
    expect(describeMcpStaticBearer({})).toEqual({
      state: "off",
      clientId: null,
      scopeCount: 0,
    });
  });

  it("fails closed when the flag is on but the config is incomplete", () => {
    expect(
      resolveMcpStaticBearer({
        MCP_CONNECTOR_STATIC_BEARER_ENABLED: "true",
        MCP_CONNECTOR_STATIC_BEARER_TOKEN: "too-short",
        MCP_CONNECTOR_STATIC_BEARER_USER_ID: USER_ID,
        MCP_CONNECTOR_STATIC_BEARER_SCOPES: "budget.summary.read",
      }).misconfigured,
    ).toBe(true);
    expect(
      resolveMcpStaticBearer({
        MCP_CONNECTOR_STATIC_BEARER_ENABLED: "true",
        MCP_CONNECTOR_STATIC_BEARER_TOKEN: TOKEN,
        MCP_CONNECTOR_STATIC_BEARER_USER_ID: "not-a-uuid",
        MCP_CONNECTOR_STATIC_BEARER_SCOPES: "budget.summary.read",
      }).config,
    ).toBeNull();
    expect(
      resolveMcpStaticBearer({
        MCP_CONNECTOR_STATIC_BEARER_ENABLED: "true",
        MCP_CONNECTOR_STATIC_BEARER_TOKEN: TOKEN,
        MCP_CONNECTOR_STATIC_BEARER_USER_ID: USER_ID,
        MCP_CONNECTOR_STATIC_BEARER_SCOPES: "admin.write",
      }).misconfigured,
    ).toBe(true);
  });

  it("maps a complete config to one user and the listed scopes only", () => {
    const resolved = resolveMcpStaticBearer({
      MCP_CONNECTOR_STATIC_BEARER_ENABLED: "true",
      MCP_CONNECTOR_STATIC_BEARER_TOKEN: TOKEN,
      MCP_CONNECTOR_STATIC_BEARER_USER_ID: USER_ID,
      MCP_CONNECTOR_STATIC_BEARER_SCOPES:
        "budget.summary.read budget.contracts.read not-a-scope",
    });
    expect(resolved.config).toMatchObject({
      userId: USER_ID,
      clientId: "grok-bot",
      scopes: ["budget.summary.read", "budget.contracts.read"],
    });
    if (!resolved.config) {
      throw new Error("expected a static bearer config");
    }
    const principal = buildMcpStaticBearerPrincipal(
      resolved.config,
      "https://mcp.westara.io/api/mcp",
    );
    expect(principal.includeArt9).toBe(false);
    expect(principal.audience).toBe("https://mcp.westara.io/api/mcp");
    expect(principal.scopes).toEqual([
      "budget.summary.read",
      "budget.contracts.read",
    ]);
    expect(principal.id).not.toContain(TOKEN);
    expect(mcpStaticBearerTokenId(TOKEN)).toBe(principal.id);
    expect(
      describeMcpStaticBearer({
        MCP_CONNECTOR_STATIC_BEARER_ENABLED: "true",
        MCP_CONNECTOR_STATIC_BEARER_TOKEN: TOKEN,
        MCP_CONNECTOR_STATIC_BEARER_USER_ID: USER_ID,
        MCP_CONNECTOR_STATIC_BEARER_SCOPES: "budget.summary.read",
      }),
    ).toEqual({ state: "on", clientId: "grok-bot", scopeCount: 1 });
  });

  it("matches the token without accepting a different secret", () => {
    expect(mcpStaticBearerMatches(TOKEN, TOKEN)).toBe(true);
    expect(mcpStaticBearerMatches(`${TOKEN}x`, TOKEN)).toBe(false);
    expect(mcpStaticBearerMatches("short", TOKEN)).toBe(false);
  });
});

describe("MCP authorization redirect", () => {
  it("returns the code, the state, and the issuer", () => {
    const target = mcpAuthorizationRedirect({
      redirectUri: "http://127.0.0.1:6274/oauth/callback",
      code: "auth-code",
      state: "csrf-state",
      issuer: "http://localhost:3003",
    });
    const url = new URL(target);
    expect(url.origin + url.pathname).toBe(
      "http://127.0.0.1:6274/oauth/callback",
    );
    expect(url.searchParams.get("code")).toBe("auth-code");
    expect(url.searchParams.get("state")).toBe("csrf-state");
    expect(url.searchParams.get("iss")).toBe("http://localhost:3003");
  });

  it("does not write the string undefined when the grant omits the issuer", () => {
    expect(
      mcpAuthorizationIssuer(
        [undefined, "undefined", ""],
        "http://localhost:3003",
      ),
    ).toBe("http://localhost:3003");
    expect(
      mcpAuthorizationIssuer(
        ["http://localhost:3003"],
        "http://127.0.0.1:3003",
      ),
    ).toBe("http://localhost:3003");
  });
});

describe("MCP discovery", () => {
  const previous = process.env.MCP_CONNECTOR_URL;

  afterEach(() => {
    if (previous === undefined) delete process.env.MCP_CONNECTOR_URL;
    else process.env.MCP_CONNECTOR_URL = previous;
  });

  it("advertises the canonical resource and the served paths", () => {
    process.env.MCP_CONNECTOR_URL = "https://mcp.westara.io";
    const card = buildMcpServerDiscovery();
    expect(card.resource).toBe(mcpResourceUri());
    expect(card.resource).toBe("https://mcp.westara.io/api/mcp");
    expect(card.endpoints).toEqual({
      health: "/health",
      mcp: "/api/mcp",
      oauth_protected_resource: "/.well-known/oauth-protected-resource/api/mcp",
      oauth_authorization_server: "/.well-known/oauth-authorization-server",
    });
    expect(card.capabilities.tools).toBe(true);
    expect(card.capabilities.resources).toBe(false);
    expect(buildMcpHealthBody(new Date("2026-10-20T12:00:00.000Z"))).toEqual({
      status: "ok",
      timestamp: "2026-10-20T12:00:00.000Z",
      resource: "https://mcp.westara.io/api/mcp",
    });
    expect(mcpAudienceMatches("https://mcp.westara.io/api/mcp")).toBe(true);
    expect(mcpAudienceMatches("https://mcp.westara.io/mcp")).toBe(false);
    expect(mcpAudienceMatches(null)).toBe(true);
  });
});
