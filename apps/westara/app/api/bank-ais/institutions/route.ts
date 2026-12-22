import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  aggregationCountrySchema,
  aggregationProviderSchema,
} from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { mapBankAisError } from "@/lib/captain/bank-ais/bank-ais-error-map-shared";
import {
  assertBankOpenBanking,
  listInstitutionsForCountry,
  listInstitutionVariety,
} from "@/lib/captain/bank-ais/bank-ais-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim().slice(0, 80) || null;
  const groupId = searchParams.get("group")?.trim() || null;
  const providerParsed = aggregationProviderSchema.safeParse(
    searchParams.get("provider"),
  );
  const provider = providerParsed.success ? providerParsed.data : null;
  const wideSearch = (query?.length ?? 0) >= 2;
  const countryParsed = aggregationCountrySchema.safeParse(
    searchParams.get("country") ?? "DE",
  );
  if (!wideSearch && !groupId && !countryParsed.success) {
    return NextResponse.json(
      { error: "country must be a 2-letter ISO code" },
      { status: 400 },
    );
  }
  const country = countryParsed.success ? countryParsed.data : "DE";

  try {
    await assertBankOpenBanking(userId);
    const institutions = groupId
      ? await listInstitutionsForCountry(null, null, groupId, provider)
      : wideSearch
        ? await listInstitutionsForCountry(country, query, null, provider)
        : await listInstitutionVariety(country, provider);
    return NextResponse.json({ ok: true, country, institutions });
  } catch (err) {
    const mapped = mapBankAisError(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
