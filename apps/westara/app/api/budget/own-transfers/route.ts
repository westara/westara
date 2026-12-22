import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  acceptOwnAccountTransferPair,
  acceptSavingsTransferSuggestion,
  dismissOwnAccountTransferPair,
  listOwnTransferInbox,
  readOwnAccountTransferProposal,
} from "@/lib/captain/budget/own-account-transfer-proposal";
import { parseOwnTransferPairKey } from "@/lib/captain/budget/own-account-transfer-proposal-shared";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  pairKey: z.string().trim().min(1).max(80),
  action: z.enum(["accept", "dismiss", "accept-one", "accept-similar"]),
});

function personFilterOf(request: Request) {
  return parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
}

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const personFilter = personFilterOf(request);
  const pair = new URL(request.url).searchParams.get("pair");
  try {
    if (pair != null) {
      if (!parseOwnTransferPairKey(pair)) {
        return NextResponse.json(
          { error: "Invalid pair.", code: "VALIDATION_ERROR", requestId },
          { status: 400 },
        );
      }
      const detail = await readOwnAccountTransferProposal(
        userId,
        personFilter,
        pair,
      );
      if (!detail) {
        return NextResponse.json(
          { error: "Not found.", code: "NOT_FOUND", requestId },
          { status: 404 },
        );
      }
      return NextResponse.json(detail);
    }
    const inbox = await listOwnTransferInbox(userId, personFilter);
    return NextResponse.json(inbox);
  } catch (err) {
    return mapApiError(err, {
      route: "budget.own_transfers",
      userId,
      requestId,
      event: "budget.own_transfers_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not check transfers.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(json);
  const body = parsed.success ? parsed.data : null;
  if (!body || !parseOwnTransferPairKey(body.pairKey)) {
    return NextResponse.json(
      { error: "Invalid pair.", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }
  const personFilter = personFilterOf(request);
  try {
    if (body.action === "dismiss") {
      await dismissOwnAccountTransferPair(userId, personFilter, body.pairKey);
      return NextResponse.json({ ok: true, dismissed: true });
    }
    if (body.action === "accept-one" || body.action === "accept-similar") {
      const result = await acceptSavingsTransferSuggestion(
        userId,
        personFilter,
        body.pairKey,
        body.action === "accept-one" ? "one" : "similar",
      );
      return NextResponse.json({ ok: true, ...result });
    }
    const result = await acceptOwnAccountTransferPair(
      userId,
      personFilter,
      body.pairKey,
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.own_transfers",
      userId,
      requestId,
      event: "budget.own_transfers_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update transfers.",
    });
  }
}
