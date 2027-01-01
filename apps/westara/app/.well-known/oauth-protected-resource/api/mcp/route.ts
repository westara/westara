import { NextResponse } from "next/server";

import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  MCP_SCOPES,
  mcpPublicOrigin,
  mcpResourceUri,
} from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * Path-specific OAuth 2.0 Protected Resource Metadata (RFC 9728 §3.1).
 *
 * The metadata for a resource at `/api/mcp` lives at
 * `/.well-known/oauth-protected-resource/api/mcp`. The path is derived from
 * the endpoint path, so the two cannot drift. Clients that only try the
 * root path still work — both documents are identical.
 */
export async function GET(): Promise<Response> {
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found." },
      { status: 404 },
    );
  }
  const origin = mcpPublicOrigin();
  const resource = mcpResourceUri();

  return NextResponse.json(
    {
      resource,
      authorization_servers: [origin],
      scopes_supported: [...MCP_SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "Westara",
    },
    {
      headers: {
        "content-type": "application/json",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}
