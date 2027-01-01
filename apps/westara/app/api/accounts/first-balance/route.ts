import { NextResponse } from "next/server";
import { z } from "zod";

import { ACCOUNTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { normalizeAccountColor } from "@/lib/captain/accounts/accounts-settings-shared";
import { createFirstBalanceAccount } from "@/lib/captain/accounts/first-balance";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { formatImportCashSnapshotErrorForLocale } from "@/lib/captain/import/import-copy-server";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { mapHouseholdWriteError } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";

export const dynamic = "force-dynamic";

const firstBalanceBodySchema = z.object({
  name: z.string().trim().min(1).max(128),
  balanceEur: z.number().finite(),
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(96)
    .regex(/^[a-zA-Z0-9_-]+$/),
  color: z
    .string()
    .transform((value) => normalizeAccountColor(value))
    .optional(),
});

/**
 * POST /api/accounts/first-balance
 * Atomically creates the Day-0 EUR current account and saves today's balance
 * in a single DB transaction (idempotent on `idempotencyKey`).
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();

  let body: z.infer<typeof firstBalanceBodySchema>;
  try {
    const json: unknown = await request.json();
    body = firstBalanceBodySchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "accounts.first_balance.create",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    const outcome = await createFirstBalanceAccount(userId, body, {
      locale,
      personFilter: personFilterFromRequestUrl(request.url),
    });
    if (outcome.created) void recordRealDataActivation(userId, "account");
    return NextResponse.json(
      {
        ok: true,
        account: outcome.account,
        result: outcome.result,
        created: outcome.created,
      },
      { status: outcome.created ? 201 : 200 },
    );
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    if (isCashSnapshotError(err)) {
      const message = formatImportCashSnapshotErrorForLocale(locale, err);
      return NextResponse.json(
        { error: message, code: err.code },
        { status: err.code === "staleAsOf" ? 409 : 422 },
      );
    }
    return mapApiError(err, {
      route: "accounts.first_balance.create",
      userId,
      requestId,
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save first balance.",
    });
  }
}
