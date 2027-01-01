import { NextResponse } from "next/server";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  MCP_CODE_CHALLENGE_METHODS,
  MCP_SCOPES,
  mcpPublicOrigin,
} from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * OAuth 2.0 Authorization Server Metadata (RFC 8414).
 *
 * The MCP spec requires the client to discover the authorization server
 * through one of these two documents. It is public.
 */

export async function GET(): Promise<Response> {
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found." },
      { status: 404 },
    );
  }
  const origin = mcpPublicOrigin();

  return NextResponse.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/api/mcp/authorize`,
      token_endpoint: `${origin}/api/mcp/token`,
      revocation_endpoint: `${origin}/api/mcp/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: [...MCP_CODE_CHALLENGE_METHODS],
      token_endpoint_auth_methods_supported: ["none"],
      // CIMD: ChatGPT and Claude send an https client_id (launch host
      // allowlist in mcp-cimd-shared.ts). No registration_endpoint (no DCR).
      client_id_metadata_document_supported: true,
      scopes_supported: [...MCP_SCOPES],
      // RFC 9207 — the client validates the issuer in the redirect.
      authorization_response_iss_parameter_supported: true,
      service_documentation: `${origin}/settings/connected-apps`,
    },
    {
      headers: {
        "content-type": "application/json",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}
