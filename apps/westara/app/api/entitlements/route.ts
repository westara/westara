import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getPrimaryHouseholdForUser,
  listHouseholdsForUser,
} from "@/lib/entitlements/household";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const [entitlements, household, households] = await Promise.all([
    getEntitlementsForUser(userId),
    getPrimaryHouseholdForUser(userId),
    listHouseholdsForUser(userId),
  ]);

  return NextResponse.json({
    entitlements,
    household,
    households,
    isHouseholdOwner: household?.role === "owner",
  });
}
