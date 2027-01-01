/**
 * The Ops pause on a server that has just started: nothing has loaded the
 * settings yet, so each entry point has to ask for them itself.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ops = vi.hoisted(() => ({
  stored: null as boolean | null,
  loaded: false,
  load: vi.fn(),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  peekPlatformRuntimeSettings: () =>
    ops.loaded ? { flags: { mcpConnectorEnabled: ops.stored } } : null,
  withPlatformPolicy: async (fn: () => unknown) => {
    await ops.load();
    ops.loaded = true;
    return fn();
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => null,
  getSession: async () => null,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("page is 404");
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

import * as mcpServer from "@/app/.well-known/mcp-server/route";
import * as authorizationServer from "@/app/.well-known/oauth-authorization-server/route";
import * as protectedResourcePath from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import * as protectedResource from "@/app/.well-known/oauth-protected-resource/route";
import AuthorizePage from "@/app/(captain)/settings/connected-apps/authorize/page";
import ConnectedAppsPage from "@/app/(captain)/settings/connected-apps/page";
import * as grant from "@/app/api/mcp/authorize/grant/route";
import * as authorize from "@/app/api/mcp/authorize/route";
import * as metadata from "@/app/api/mcp/metadata/route";
import * as revoke from "@/app/api/mcp/revoke/route";
import * as mcp from "@/app/api/mcp/route";
import * as token from "@/app/api/mcp/token/route";
import * as connections from "@/app/api/settings/mcp-connections/route";
import * as health from "@/app/health/route";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";

const request = (method: string) =>
  new Request("https://app.example.com/api/mcp", {
    method,
    headers: { "content-type": "application/json" },
    body: method === "GET" ? undefined : "{}",
  });

const ENDPOINTS: [string, () => Promise<Response>][] = [
  ["POST /api/mcp", () => mcp.POST(request("POST"))],
  ["GET /api/mcp", () => mcp.GET(request("GET"))],
  ["token", () => token.POST(request("POST"))],
  ["revoke", () => revoke.POST(request("POST"))],
  ["authorize", () => authorize.GET(request("GET"))],
  ["grant", () => grant.POST(request("POST"))],
  ["metadata", () => metadata.GET()],
  ["mcp-server", () => mcpServer.GET()],
  ["oauth-authorization-server", () => authorizationServer.GET()],
  ["oauth-protected-resource", () => protectedResource.GET()],
  ["oauth-protected-resource/api/mcp", () => protectedResourcePath.GET()],
  ["health", () => health.GET()],
  ["GET connections", () => connections.GET(request("GET"))],
  ["PATCH connections", () => connections.PATCH(request("PATCH"))],
  ["DELETE connections", () => connections.DELETE(request("DELETE"))],
];

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("MCP_CONNECTOR_ENABLED", "true");
  ops.stored = false;
  ops.loaded = false;
  ops.load.mockReset().mockResolvedValue(undefined);
});

describe("the AI connector while Ops has it paused", () => {
  it.each(ENDPOINTS)("%s answers 404", async (_name, call) => {
    expect((await call()).status).toBe(404);
  });

  it("the Settings pages are gone too", async () => {
    await expect(ConnectedAppsPage()).rejects.toThrow("page is 404");
    ops.loaded = false;
    await expect(
      AuthorizePage({ searchParams: Promise.resolve({}) } as never),
    ).rejects.toThrow("page is 404");
  });
});

describe("the state behind it", () => {
  it("is on again once Ops lifts the pause", async () => {
    for (const stored of [true, null]) {
      ops.stored = stored;
      expect(await isMcpConnectorEnabled()).toBe(true);
    }
    expect((await health.GET()).status).toBe(200);
  });

  it("stays off without the server setting, and does not ask the database", async () => {
    ops.stored = true;
    for (const env of ["", "false"]) {
      vi.stubEnv("MCP_CONNECTOR_ENABLED", env);
      expect(await isMcpConnectorEnabled()).toBe(false);
    }
    expect(ops.load).not.toHaveBeenCalled();
  });

  it("does not open while the pause cannot be read", async () => {
    ops.load.mockRejectedValue(new Error("settings unavailable"));
    await expect(isMcpConnectorEnabled()).rejects.toThrow(
      "settings unavailable",
    );
  });
});
