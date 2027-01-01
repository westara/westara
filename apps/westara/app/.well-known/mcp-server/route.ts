import { NextResponse } from "next/server";

import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { buildMcpServerDiscovery } from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * MCP server card.
 *
 * Clients that probe `/.well-known/mcp-server` learn the endpoint, the
 * health path, and the OAuth metadata paths before they connect. The
 * `resource` field is the audience every token is bound to. Public.
 * Answers 404 while the connector is off.
 */

export async function GET(): Promise<Response> {
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found." },
      { status: 404 },
    );
  }

  return NextResponse.json(buildMcpServerDiscovery(), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=3600",
    },
  });
}
