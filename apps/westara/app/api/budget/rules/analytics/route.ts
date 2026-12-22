import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { currentBudgetCalendarPeriod } from "@/lib/captain/budget/budget-period-shared";
import {
  getBudgetRulesAnalytics,
  getBudgetRulesRecentAnalytics,
} from "@/lib/captain/budget/budget-rules";
import { isoDateInTimeZone } from "@/lib/captain/budget/savings-goals-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { searchParams } = new URL(request.url);
  const personFilter = parseHouseholdPersonFilter(
    searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
  );

  // Rules page status: rolling last 90 days ending today (captain TZ).
  if (searchParams.get("window") === "recent") {
    const profile = await getCaptainProfile(userId);
    const todayIso = isoDateInTimeZone(new Date(), profile.timezone);
    const analytics = await getBudgetRulesRecentAnalytics(
      userId,
      todayIso,
      personFilter,
    );
    return NextResponse.json({ ok: true, analytics, requestId });
  }

  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");

  let year: number;
  let month: number;
  if (yearRaw || monthRaw) {
    year = yearRaw ? Number(yearRaw) : Number.NaN;
    month = monthRaw ? Number(monthRaw) : Number.NaN;
  } else {
    // Default period in captain IANA TZ (not Vercel UTC).
    const profile = await getCaptainProfile(userId);
    const calendar = currentBudgetCalendarPeriod(new Date(), profile.timezone);
    year = calendar.year;
    month = calendar.month;
  }

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return NextResponse.json(
      { error: "Invalid year or month", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }

  const analytics = await getBudgetRulesAnalytics(
    userId,
    year,
    month,
    personFilter,
  );
  return NextResponse.json({ ok: true, analytics, requestId });
}
