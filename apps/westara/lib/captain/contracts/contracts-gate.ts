import "server-only";

import { eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { normalizeCaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { resolveContractsModuleEnabled } from "@/lib/captain/core/contracts-preference-shared";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { EntitlementError } from "@/lib/entitlements/access";
import { assertPrimaryHouseholdFeature } from "@/lib/entitlements/enforce";

export class ContractsGateError extends DomainError {
  constructor(code: "CONTRACTS_DISABLED" | "CONTRACTS_FEATURE_LOCKED") {
    super(code, {
      httpStatus: 403,
      message:
        code === "CONTRACTS_FEATURE_LOCKED"
          ? "Contracts are not on this tarif."
          : "Contracts are off for this app focus or plan.",
    });
  }
}

export async function getContractsEnabled(userId: string): Promise<boolean> {
  const focus = await withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ captainFocus: userSettings.captainFocus })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return normalizeCaptainFocus(row?.captainFocus);
  });
  const entitled = await hasContractsFeature(userId);
  return resolveContractsModuleEnabled({ focus, entitled });
}

/** Tarif check without throwing: true when the tarif includes `household_contracts`. */
export async function hasContractsFeature(userId: string): Promise<boolean> {
  try {
    await assertContractsFeature(userId);
    return true;
  } catch (error) {
    if (error instanceof ContractsGateError) return false;
    throw error;
  }
}

export async function assertContractsFeature(userId: string): Promise<void> {
  try {
    await assertPrimaryHouseholdFeature(userId, "household_contracts");
  } catch (error) {
    if (error instanceof EntitlementError) {
      throw new ContractsGateError("CONTRACTS_FEATURE_LOCKED");
    }
    throw error;
  }
}

export async function assertContractsModule(userId: string): Promise<void> {
  await assertContractsFeature(userId);
  if (!(await getContractsEnabled(userId))) {
    throw new ContractsGateError("CONTRACTS_DISABLED");
  }
}

export async function assertContractsBookEnabled(
  writeUserId: string,
): Promise<void> {
  if (!(await getContractsEnabled(writeUserId))) {
    throw new ContractsGateError("CONTRACTS_DISABLED");
  }
}
