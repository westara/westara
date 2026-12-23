import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { AuthRateLimitError, consumeAuthRateLimit } from "@/lib/auth/throttle";
import { verifyContractObjectionToken } from "@/lib/billing/contract-objection-token";
import { productionContractRequestDeps } from "@/lib/billing/contract-request-adapters";
import { recordContractObjection } from "@/lib/billing/contract-request-execution";
import { isSovereign } from "@/lib/deployment/mode";
import { authSecret } from "@/lib/env";
import { getClientIp } from "@/lib/request-ip";

const bodySchema = z.object({ token: z.string().min(1).max(512) });

/**
 * "Das war ich nicht" (Legal NOTES §9). Public: the signed, expiring token
 * is the credential; single use via `objected_at`. Reverts an ordinary
 * cancellation schedule or blocks ops Execute; always audited.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (isSovereign()) {
    return jsonError("Not found", 404, { requestId, code: "NOT_FOUND" });
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonError("Invalid request", 400, { requestId, code: "INVALID" });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("Invalid request", 400, { requestId, code: "INVALID" });
  }

  try {
    await consumeAuthRateLimit(
      "contract_request_ip",
      getClientIp(request.headers) ?? "unknown",
    );
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      return jsonError("Too many requests", 429, {
        requestId,
        code: "RATE_LIMIT",
      });
    }
    throw error;
  }

  const check = verifyContractObjectionToken(
    parsed.data.token,
    authSecret(),
    new Date(),
  );
  if (!check.ok) {
    return check.reason === "expired"
      ? jsonError("Link expired", 410, { requestId, code: "EXPIRED" })
      : jsonError("Invalid link", 400, { requestId, code: "INVALID" });
  }

  const result = await recordContractObjection(
    check.requestId,
    await productionContractRequestDeps(),
  );
  if (!result.ok) {
    return jsonError("Invalid link", 400, { requestId, code: "INVALID" });
  }
  return jsonOk({ ok: true, outcome: result.outcome }, requestId);
}
