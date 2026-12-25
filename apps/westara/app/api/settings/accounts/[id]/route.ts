import { NextResponse } from "next/server";
import { z } from "zod";

import { ACCOUNTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteAccountSettings,
  updateAccountSettings,
} from "@/lib/captain/accounts";
import { normalizeAccountColor } from "@/lib/captain/accounts/accounts-settings-shared";
import { revokeBankAisConnectionsForAccount } from "@/lib/captain/bank-ais/bank-ais-service";
import { ACCOUNT_ATTRIBUTIONS } from "@/lib/household/attribution-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

const accountTypeSchema = z.enum([
  "bank_cash",
  "credit_card",
  "bank_portfolio",
  "btc_wallet",
  "btc_exchange",
  "loan",
  "membership",
  "other",
  "home",
  "property",
  "vehicle",
  "valuable",
]);

const hexColorSchema = z
  .string()
  .transform((value) => normalizeAccountColor(value));

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);

const bodySchema = z
  .object({
    name: z.string().trim().min(1).max(128).optional(),
    accountType: accountTypeSchema.optional(),
    nativeCurrency: currencySchema.optional(),
    ownerLabel: z.string().max(64).nullable().optional(),
    attribution: z.enum(ACCOUNT_ATTRIBUTIONS).optional(),
    color: hexColorSchema.optional(),
    isActive: z.boolean().optional(),
    /** Full IBAN, or one to four characters for last4 only (no full IBAN kept). */
    iban: z.string().max(42).nullable().optional(),
    /** "Remove IBAN" on a manual account: clears the full IBAN, keeps last4. */
    removeFullIban: z.literal(true).optional(),
    ibanLast4: z
      .string()
      .trim()
      .toUpperCase()
      .max(4)
      .regex(/^[A-Z0-9]{1,4}$/)
      .nullable()
      .optional(),
    institutionName: z.string().max(120).nullable().optional(),
    externalRef: z.string().max(128).nullable().optional(),
    network: z.string().max(32).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    remainingPrincipal: z.number().finite().nonnegative().nullable().optional(),
    /** Darlehensbetrag — loans only, > 0; null clears. */
    originalPrincipal: z.number().finite().positive().nullable().optional(),
    remainingPrincipalAsOf: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    yourValue: z.number().finite().nonnegative().nullable().optional(),
    valueAsOf: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    purchaseAmount: z.number().finite().nonnegative().nullable().optional(),
    purchaseDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    includeInTotal: z.boolean().optional(),
    savingsAccount: z.boolean().nullable().optional(),
    statementBook: z.boolean().optional(),
    linkedLoanAccountId: z.string().uuid().nullable().optional(),
    illiquidMeta: z
      .object({
        livingSpaceM2: z.number().finite().nonnegative().optional(),
        yearBuilt: z.number().int().min(1800).max(2100).optional(),
        mileageKm: z.number().finite().nonnegative().optional(),
        metal: z
          .enum(["gold", "silver", "platinum", "palladium", "other"])
          .optional(),
        form: z.enum(["physical_coin", "physical_bar", "other"]).optional(),
        weightGrams: z.number().finite().nonnegative().optional(),
        fineness: z.number().int().min(1).max(1000).optional(),
        siteKind: z.literal("land").optional(),
        landUse: z
          .enum(["arable", "grass", "forest", "building_plot", "other"])
          .optional(),
        landAreaM2: z
          .number()
          .finite()
          .positive()
          .max(1_000_000_000)
          .optional(),
        itemKind: z.literal("misc").optional(),
        miscKind: z.enum(["art", "jewelry", "machinery", "other"]).optional(),
      })
      .nullable()
      .optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required",
  })
  .refine(
    (body) =>
      body.removeFullIban !== true ||
      (body.iban === undefined && body.ibanLast4 === undefined),
    { message: "removeFullIban cannot be combined with iban or ibanLast4" },
  );

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id: accountId } = await context.params;

  let patch: z.infer<typeof bodySchema>;
  try {
    const json: unknown = await request.json();
    patch = bodySchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "settings.accounts.update",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const updated = await updateAccountSettings(
      userId,
      accountId,
      { ...patch, ibanEntry: "manual" },
      personFilter,
    );
    if (!updated) {
      return jsonApiError(
        { error: "Account not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true, account: updated });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.accounts.update",
      userId,
      requestId,
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update account.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id: accountId } = await context.params;
  let deleteLinked = false;
  let reassignToAccountId: string | undefined;
  try {
    const json: unknown = await request.json();
    const parsed = z
      .object({
        deleteLinked: z.boolean().optional(),
        reassignToAccountId: z.string().uuid().optional(),
      })
      .strict()
      .safeParse(json);
    if (parsed.success) {
      deleteLinked = parsed.data.deleteLinked === true;
      reassignToAccountId = parsed.data.reassignToAccountId;
    }
  } catch {
    // empty body — empty-account delete
  }

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    let aisDisconnect: {
      leftoverLive: number;
      scheduled: boolean;
      originId: string | null;
    } | null = null;
    if (deleteLinked && !reassignToAccountId) {
      aisDisconnect = await revokeBankAisConnectionsForAccount(
        userId,
        accountId,
        personFilter,
      ).catch(() => null);
    }
    const result = await deleteAccountSettings(
      userId,
      accountId,
      {
        deleteLinked,
        reassignToAccountId,
      },
      personFilter,
    );

    if (!result.ok) {
      if (result.reason === "not_found") {
        return jsonApiError(
          { error: "Account not found", code: "NOT_FOUND", requestId },
          404,
        );
      }
      return NextResponse.json(
        {
          error:
            "This account still has linked records. Delete those records, move the bookings onto another account, or merge same-IBAN cash first.",
          code: "ACCOUNT_IN_USE",
          requestId,
          inventory: result.inventory,
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: true,
      ...(aisDisconnect
        ? {
            leftoverLive: aisDisconnect.leftoverLive,
            scheduled: aisDisconnect.scheduled,
            originId: aisDisconnect.originId,
          }
        : {}),
    });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.accounts.delete",
      userId,
      requestId,
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete account.",
    });
  }
}
