import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import { findFullIbanMatchAccountIds } from "@/lib/captain/accounts/accounts-iban-match";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ iban: z.string().max(64) }).strict();

/**
 * POST /api/settings/accounts/iban-match — bank import CLBD default
 * (card 353242427). Body: the statement's full IBAN (body, never the URL).
 * Returns only the ids of listable accounts whose stored full IBAN equals
 * it; the stored IBANs never leave the server. Same auth and household
 * scope as GET /api/settings/accounts. Read-only.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }
  if (!isValidIbanFormat(parsed.data.iban)) {
    return NextResponse.json({ ok: true, accountIds: [] });
  }

  try {
    const accountIds = await findFullIbanMatchAccountIds(
      userId,
      parsed.data.iban,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, accountIds });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.accounts.iban_match",
      userId,
      requestId,
      fallbackMessage: "Could not match the IBAN",
    });
  }
}
