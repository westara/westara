import { NextResponse } from "next/server";

import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { buildMcpHealthBody } from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * Connector liveness.
 *
 * This is the `/health` path advertised by `/.well-known/mcp-server`. It is
 * not the product deep probe at `/api/health`. Answers 404 while the
 * connector is off so a disabled deploy does not look healthy to an MCP
 * client.
 */

export async function GET(): Promise<Response> {
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found." },
      { status: 404 },
    );
  }

  return NextResponse.json(buildMcpHealthBody(), {
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}
