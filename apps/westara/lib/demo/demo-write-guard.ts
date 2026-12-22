import "server-only";

import { eq, inArray, or, sql } from "drizzle-orm";

import type { DemoDataset } from "@/fixtures/demo/types";
import type { CaptainDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households } from "@/lib/db/domain-schema";
import {
  assertDemoOnlyTargets,
  assertDemoTeardownHouseholds,
} from "@/lib/demo/demo-seed-guard-shared";

/**
 * Load every user and household this write would touch, then refuse the
 * transaction when any of them is not a demo tenant. Call this before deletes.
 */
export async function assertDemoWriteTargets(
  tx: CaptainDb,
  dataset: DemoDataset,
): Promise<{ userIds: string[] }> {
  const plannedEmails = dataset.users.map((row) => row.email.toLowerCase());
  const plannedUserIds = dataset.users.map((row) => row.id);
  const plannedHouseholdIds = dataset.households.map(
    (row) => row.householdUuid,
  );

  if (plannedEmails.length === 0 || plannedHouseholdIds.length === 0) {
    throw new Error("Demo seed scope is empty.");
  }

  const emailMatch = or(
    ...plannedEmails.map((email) => sql`lower(${users.email}) = ${email}`),
  );
  const people = await tx
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(or(inArray(users.id, plannedUserIds), emailMatch));

  const seen = new Map<string, string>();
  for (const row of people) {
    seen.set(row.id, row.email);
  }

  const peopleIds = [...seen.keys()];
  const householdIds = new Set(plannedHouseholdIds);
  if (peopleIds.length > 0) {
    const owned = await tx
      .select({ id: households.id })
      .from(households)
      .where(inArray(households.ownerId, peopleIds));
    const memberOf = await tx
      .select({ id: householdMembers.householdId })
      .from(householdMembers)
      .where(inArray(householdMembers.userId, peopleIds));
    for (const row of owned) householdIds.add(row.id);
    for (const row of memberOf) householdIds.add(row.id);
  }

  const ids = [...householdIds];
  const householdRows = await tx
    .select({
      id: households.id,
      isDemo: households.isDemo,
      ownerEmail: users.email,
    })
    .from(households)
    .innerJoin(users, eq(users.id, households.ownerId))
    .where(inArray(households.id, ids));

  const memberRows = await tx
    .select({
      householdId: householdMembers.householdId,
      email: users.email,
    })
    .from(householdMembers)
    .innerJoin(users, eq(users.id, householdMembers.userId))
    .where(inArray(householdMembers.householdId, ids));

  const members = new Map<string, string[]>();
  for (const row of memberRows) {
    const list = members.get(row.householdId) ?? [];
    list.push(row.email);
    members.set(row.householdId, list);
  }

  assertDemoOnlyTargets({
    plannedEmails,
    people: [...seen.values()].map((email) => ({ email })),
    households: [],
  });
  assertDemoTeardownHouseholds(
    householdRows.map((row) => ({
      isDemo: row.isDemo,
      ownerEmail: row.ownerEmail,
      memberEmails: members.get(row.id) ?? [],
    })),
  );

  return { userIds: peopleIds };
}
