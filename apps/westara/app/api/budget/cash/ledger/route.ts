import { NextResponse } from "next/server";
import { z } from "zod";
import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isRealIsoDate } from "@/lib/captain/accounts/account-statement-shared";
import {
  addCashOpening,
  deleteCashLedgerEntry,
  updateCashLedgerEntry,
} from "@/lib/captain/budget/budget-cash-ledger";
import { syncWithdrawalDepositToBooking } from "@/lib/captain/budget/budget-cash-withdrawal-booking";
import { isFxRateMissingError } from "@/lib/captain/fx/fx-shared";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

const amount = z.number().finite().nonnegative().max(1_000_000_000);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealIsoDate);
const postSchema = z.strictObject({ walletAccountId: z.uuid(), amount, date });
const patchSchema = z.strictObject({ entryId: z.uuid(), amount, date });
const putSchema = z.strictObject({ budgetTransactionId: z.uuid() });
const deleteSchema = z.strictObject({ entryId: z.uuid() });

async function write(
  request: Request,
  route: string,
  run: (userId: string, body: unknown) => Promise<void>,
) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body: unknown = await request.json();
    await assertCanWriteCaptainData(userId);
    await run(userId, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const noRate =
      isFxRateMissingError(error) ||
      (isCashSnapshotError(error) && error.code === "fxRateMissing");
    return mapApiError(noRate ? new DomainError("FX_RATE_MISSING") : error, {
      route,
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save that wallet entry.",
    });
  }
}

/** Opening balance of a Portemonnaie that has none. */
export async function POST(request: Request) {
  return write(request, "budget.cash.ledger.create", async (userId, body) =>
    addCashOpening(
      userId,
      postSchema.parse(body),
      personFilterFromRequestUrl(request.url),
      { locale: await resolveRequestLocale() },
    ),
  );
}

/** Amount and day of an opening or a hand-typed movement. */
export async function PATCH(request: Request) {
  return write(request, "budget.cash.ledger.update", (userId, body) =>
    updateCashLedgerEntry(
      userId,
      patchSchema.parse(body),
      personFilterFromRequestUrl(request.url),
    ),
  );
}

/** After a rule was undone or repeated: the deposit follows its withdrawal. */
export async function PUT(request: Request) {
  return write(request, "budget.cash.ledger.sync", (userId, body) =>
    syncWithdrawalDepositToBooking(
      userId,
      putSchema.parse(body).budgetTransactionId,
      personFilterFromRequestUrl(request.url),
    ),
  );
}

export async function DELETE(request: Request) {
  return write(request, "budget.cash.ledger.delete", (userId, body) =>
    deleteCashLedgerEntry(
      userId,
      deleteSchema.parse(body).entryId,
      personFilterFromRequestUrl(request.url),
    ),
  );
}
