import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdServiceError } from "@/lib/household/invites";
import { listHouseholdMembers } from "@/lib/household/members";

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const household = await getHouseholdForDataScope(userId);
  if (!household) {
    return NextResponse.json({ error: "No household found." }, { status: 404 });
  }

  try {
    const members = await listHouseholdMembers(userId, household.id);
    return NextResponse.json({ ok: true, members });
  } catch (error) {
    const mapped = mapHouseholdServiceError(error);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status },
    );
  }
}
