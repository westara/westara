import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { consumeAuthAttemptBudget } from "@/lib/auth/throttle";
import {
  aggregationVendorCallbackBodySchema,
  vendorCallbackStatusFromPayload,
  vendorSessionIdFromCallback,
} from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { isBanksapiBaReentryFailure } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { BANK_AIS_CALLBACK_SIGNATURE_PARAM } from "@/lib/captain/bank-ais/bank-ais-callback-guard";
import {
  completeBankAisRequisition,
  handleBankAisVendorCallback,
  listBankAisConnections,
} from "@/lib/captain/bank-ais/bank-ais-service";
import { bankAisNeedsCallbackComplete } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisReturnOutcome,
  bankAisLandingPath,
  isBankAisReturnTo,
  parseBankAisRequisitionRef,
  parseBankAisReturnTo,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

function landingUrl(
  base: string,
  returnTo: ReturnType<typeof parseBankAisReturnTo>,
  flags: {
    bankais: BankAisReturnOutcome;
    connectionId?: string | null;
    accounts?: number;
    synced?: number;
  },
): URL {
  return new URL(bankAisLandingPath(returnTo, flags), base);
}

/**
 * Bank redirects here after PSD2 consent.
 * Bounce back to the origin surface immediately — complete + first sync
 * run from the return sheet so the captain sees a spinner, not a blank tab.
 */
export async function GET(request: Request) {
  const userId = await getApiUserId();
  const requestUrl = new URL(request.url);
  const fromRef = parseBankAisRequisitionRef(
    requestUrl.searchParams.get("ref"),
  );
  const returnTo = isBankAisReturnTo(requestUrl.searchParams.get("returnTo"))
    ? parseBankAisReturnTo(requestUrl.searchParams.get("returnTo"))
    : fromRef.returnTo;
  const base =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    requestUrl.origin;

  if (!userId) {
    return NextResponse.redirect(
      landingUrl(base, returnTo, { bankais: "signin" }),
    );
  }

  try {
    const connections = await listBankAisConnections(userId);
    const webFormId = requestUrl.searchParams.get("webFormId");
    const baReentry = requestUrl.searchParams.get("baReentry");
    const targeted = fromRef.connectionId
      ? (connections.find((c) => c.id === fromRef.connectionId) ?? null)
      : webFormId
        ? (connections.find((c) => c.requisitionId === webFormId) ?? null)
        : null;
    if (isBanksapiBaReentryFailure(baReentry)) {
      const failed =
        targeted ?? connections.find((c) => bankAisNeedsCallbackComplete(c));
      if (failed) {
        try {
          await completeBankAisRequisition(userId, failed.id, {
            callbackError: baReentry,
            customerIp: getClientIp(request.headers),
          });
        } catch (err) {
          logger.warn("bank_ais.callback_ba_reentry_fail", {
            connectionId: failed.id.slice(0, 8),
            message: err instanceof Error ? err.message : "error",
          });
        }
      }
      return NextResponse.redirect(
        landingUrl(base, returnTo, {
          bankais: "error",
          connectionId: failed?.id,
        }),
      );
    }
    if (targeted && !bankAisNeedsCallbackComplete(targeted)) {
      return NextResponse.redirect(
        landingUrl(base, returnTo, {
          bankais: targeted.status === "linked" ? "ok" : "error",
          connectionId: targeted.id,
        }),
      );
    }
    const pending =
      targeted && bankAisNeedsCallbackComplete(targeted)
        ? targeted
        : connections.find((c) => bankAisNeedsCallbackComplete(c));
    if (pending) {
      return NextResponse.redirect(
        landingUrl(base, returnTo, {
          bankais: "pending",
          connectionId: pending.id,
        }),
      );
    }

    return NextResponse.redirect(landingUrl(base, returnTo, { bankais: "ok" }));
  } catch {
    return NextResponse.redirect(
      landingUrl(base, returnTo, { bankais: "error" }),
    );
  }
}

/**
 * Aggregator server callback (`callbacks.finalised`). No captain cookie.
 * Resolves the pending row from `ref` or the vendor web-form id, then completes.
 * Failure statuses need the signed `sig` from our callback URL (or the owner's
 * session) and are no-ops once the connection left its pending state.
 * Does not Holen. The return sheet reads the fresh vendor cache.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const requestUrl = new URL(request.url);
  const rawRef = requestUrl.searchParams.get("ref") ?? "";
  const fromRef = parseBankAisRequisitionRef(rawRef);
  const ip = getClientIp(request.headers) ?? "unknown";

  if (
    !(await consumeAuthAttemptBudget("bank_ais_callback", `${rawRef}|${ip}`))
  ) {
    return jsonError("Too many callbacks.", 429, {
      requestId,
      code: "RATE_LIMIT",
    });
  }

  let raw: unknown = null;
  try {
    raw = await request.json();
  } catch {
    raw = null;
  }
  const parsed = aggregationVendorCallbackBodySchema.safeParse(raw ?? {});
  const body = parsed.success ? parsed.data : {};

  try {
    await handleBankAisVendorCallback({
      connectionId: fromRef.connectionId,
      vendorSessionId: vendorSessionIdFromCallback(body),
      vendorStatus: vendorCallbackStatusFromPayload(body),
      signature: requestUrl.searchParams.get(BANK_AIS_CALLBACK_SIGNATURE_PARAM),
      sessionUserId: await getApiUserId(),
    });
    return jsonOk({ received: true }, requestId);
  } catch (err) {
    logger.error("bank_ais.vendor_callback_failed", {
      requestId,
      message: err instanceof Error ? err.message : "error",
    });
    return jsonError("Bank callback failed.", 500, { requestId });
  }
}
