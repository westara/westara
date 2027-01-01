import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { revokeMcpToken } from "@/lib/captain/mcp/mcp-oauth-server";

export const dynamic = "force-dynamic";

/**
 * OAuth 2.0 Token Revocation (RFC 7009).
 *
 * Revoking a token stops it working immediately. Revoking a refresh token
 * does not touch the access token; the captain can revoke the whole
 * connection from Settings → Connected apps.
 */

/** Read a form-encoded or JSON body into a plain record. */
async function readBody(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(json)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  }
  const form = await request.formData();
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export async function POST(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found.", requestId },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  }
  const body = await readBody(request);
  const token = body.token?.trim() ?? "";
  const clientId = body.client_id?.trim() ?? "";

  if (!token) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "token is required.",
        requestId,
      },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  await revokeMcpToken({ token, clientId });

  // RFC 7009: the response is 200 whether or not the token existed.
  return new NextResponse(null, {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}
