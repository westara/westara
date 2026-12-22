import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/mcp/mcp-flags", () => ({
  isMcpConnectorEnabled: () => true,
}));

import { GET as wellKnown } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as legacy } from "@/app/api/mcp/metadata/route";

describe("authorization server metadata", () => {
  it.each([
    ["/.well-known/oauth-authorization-server", wellKnown],
    ["/api/mcp/metadata", legacy],
  ])("%s advertises CIMD for public clients and no DCR", async (_path, GET) => {
    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.client_id_metadata_document_supported).toBe(true);
    expect(body.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(body.code_challenge_methods_supported).toEqual(["S256"]);
    expect(body).not.toHaveProperty("registration_endpoint");
  });
});
