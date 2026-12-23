import { after } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { splitAuthRequestBody } from "@/lib/auth/auth-request-body-shared";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  consumeAuthRateLimit,
} from "@/lib/auth/throttle";
import { assertTurnstileToken, TurnstileError } from "@/lib/auth/turnstile";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { productionContractRequestDeps } from "@/lib/billing/contract-request-adapters";
import {
  clipUserAgent,
  hashContractRequestIp,
  processContractRequest,
  submitContractRequest,
} from "@/lib/billing/contract-request-service";
import { contractRequestInputSchema } from "@/lib/billing/contract-request-shared";
import { isSovereign } from "@/lib/deployment/mode";
import { authSecret } from "@/lib/env";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

/**
 * Public § 312k cancellation / § 356a withdrawal declaration. No login.
 *
 * The response never depends on whether the e-mail has an account: matching,
 * Stripe, and e-mails run in `after()` so body and timing stay uniform.
 * `after()` only schedules reversible Stripe changes (ordinary cancellation);
 * extraordinary cancellations / withdrawals wait for ops Execute.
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
    return jsonError("Invalid request", 400, { requestId });
  }

  // Transport keys (turnstileToken) never reach the domain schema.
  const split = splitAuthRequestBody(json);
  if (!split.ok) return jsonError("Invalid request", 400, { requestId });
  const parsed = contractRequestInputSchema.safeParse(split.domain);
  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? ""))),
    ].filter(Boolean);
    return jsonError("Invalid input", 400, {
      requestId,
      code: `INVALID:${fields.join(",")}`,
    });
  }
  const input = parsed.data;
  // § 312k cancellations run on the /kuendigen stack (contract_cancellations,
  // /api/billing/cancellations). This endpoint only takes § 356a withdrawals.
  if (input.type !== "withdraw") {
    return jsonError("Use /api/billing/cancellations", 400, {
      requestId,
      code: "use_cancellations",
    });
  }
  const ip = getClientIp(request.headers);
  // The confirmation address gets a (neutral) mail too, so it shares the
  // per-address budget — no mail cannon towards arbitrary inboxes.
  const confirmationTarget =
    input.confirmationEmail !== input.email ? input.confirmationEmail : null;
  const tooMany = () =>
    jsonError("Too many requests", 429, { requestId, code: "RATE_LIMIT" });

  try {
    await assertWithinAuthRateLimit("contract_request_ip", ip ?? "unknown");
    await assertWithinAuthRateLimit("contract_request_email", input.email);
    if (confirmationTarget) {
      await assertWithinAuthRateLimit(
        "contract_request_email",
        confirmationTarget,
      );
    }
  } catch (error) {
    if (error instanceof AuthRateLimitError) return tooMany();
    throw error;
  }

  try {
    await assertTurnstileToken({
      token: split.turnstileToken,
      action: TURNSTILE_ACTIONS.contractRequest,
      remoteip: ip,
    });
  } catch (error) {
    if (error instanceof TurnstileError) {
      return jsonError("Verification failed", 403, {
        requestId,
        code: "TURNSTILE",
      });
    }
    throw error;
  }

  // Atomic check + record (advisory lock) — the pre-check above only saves
  // a Turnstile round trip.
  try {
    await consumeAuthRateLimit("contract_request_ip", ip ?? "unknown");
    await consumeAuthRateLimit("contract_request_email", input.email);
    if (confirmationTarget) {
      await consumeAuthRateLimit("contract_request_email", confirmationTarget);
    }
  } catch (error) {
    if (error instanceof AuthRateLimitError) return tooMany();
    throw error;
  }

  const locale = toCaptainUiLocale(
    input.locale?.trim() || (await resolveRequestLocale()),
  );
  const deps = await productionContractRequestDeps();
  const result = await submitContractRequest(
    input,
    {
      ipHash: hashContractRequestIp(ip, authSecret()),
      userAgent: clipUserAgent(request.headers.get("user-agent")),
      locale,
      honeypotTripped: Boolean(input.website?.trim()),
    },
    deps,
  );

  if (result.processId) {
    const id = result.processId;
    after(async () => {
      try {
        await processContractRequest(id, deps);
      } catch (error) {
        // Row stays `received` → visible on the ops queue.
        logger.error("contract_request.after_failed", {
          id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    });
  }

  return jsonOk({ ok: true, receipt: result.receipt }, requestId);
}
