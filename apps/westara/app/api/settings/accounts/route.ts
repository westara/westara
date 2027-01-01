import { NextResponse } from "next/server";
import { z } from "zod";

import { ACCOUNTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  createAccountSettings,
  getAccountsSettings,
} from "@/lib/captain/accounts";
import { normalizeAccountColor } from "@/lib/captain/accounts/accounts-settings-shared";
import { ACCOUNT_ATTRIBUTIONS } from "@/lib/household/attribution-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";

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

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(128),
  accountType: accountTypeSchema.default("bank_portfolio"),
  asPortemonnaie: z.boolean().optional(),
  nativeCurrency: currencySchema.optional(),
  ownerLabel: z.string().max(64).nullable().optional(),
  attribution: z.enum(ACCOUNT_ATTRIBUTIONS).optional(),
  color: hexColorSchema.optional(),
  iban: z.string().max(42).nullable().optional(),
  institutionName: z.string().max(120).nullable().optional(),
  externalRef: z.string().max(128).nullable().optional(),
  network: z.string().max(32).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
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
      landAreaM2: z.number().finite().positive().max(1_000_000_000).optional(),
      itemKind: z.literal("misc").optional(),
      miscKind: z.enum(["art", "jewelry", "machinery", "other"]).optional(),
    })
    .nullable()
    .optional(),
  remainingPrincipal: z.number().finite().nonnegative().nullable().optional(),
  /** Darlehensbetrag — loans only, > 0; null clears. */
  originalPrincipal: z.number().finite().positive().nullable().optional(),
  remainingPrincipalAsOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  // Full settings rows (incl. IBAN / institution) — used by Accounts hub + bank import.
  try {
    const accounts = await getAccountsSettings(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, accounts });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.accounts.list",
      userId,
      requestId,
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load accounts.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    const json: unknown = await request.json();
    body = bodySchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "settings.accounts.create",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const account = await createAccountSettings(
      userId,
      // Account form: one to four characters store last4 only.
      { ...body, ibanEntry: "manual" },
      personFilterFromRequestUrl(request.url),
    );
    void recordRealDataActivation(userId, "account");
    return NextResponse.json({ ok: true, account }, { status: 201 });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.accounts.create",
      userId,
      requestId,
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not create account.",
    });
  }
}
