import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { DemoDataset } from "@/fixtures/demo/types";
import { users } from "@/lib/db/auth-schema";
import {
  createCaptainDb,
  getOrCreatePool,
  invalidatePoolForConnectionString,
} from "@/lib/db/connection";
import { withDbConnectionRetry } from "@/lib/db/connection-retry";
import { auditLog, householdMembers, households } from "@/lib/db/domain-schema";
import { applyTenantTransactionGuards } from "@/lib/db/with-user";
import {
  assertDemoSeedDatabase,
  assertRealTenantFingerprintUnchanged,
  readRealTenantFingerprint,
} from "@/lib/demo/demo-seed-connect";
import {
  assertDemoHouseholdForAction,
  type DemoSeedHostMode,
  DemoTargetRefused,
  demoTable,
  evaluateDemoSeedHost,
} from "@/lib/demo/demo-seed-guard-shared";
import { buildDemoTenantAuditRows } from "@/lib/demo/demo-tenant-ops-shared";
import { DEMO_TENANT_EMAIL_PATTERN } from "@/lib/ops/fixture-tenant-shared";

function allowedMode(mode: DemoSeedHostMode): "local" | "e2e" {
  if (mode === "production") {
    throw new DemoTargetRefused("Production is refused. There is no override.");
  }
  return mode;
}

/**
 * Replace password hashes for one existing demo household.
 * The plaintext is never written. A missing household is not created here.
 */
export async function updateDemoTenantPassword(input: {
  url: string;
  dataset: DemoDataset;
  householdId: string;
  passwordHash: string;
  actorUserId: string;
}): Promise<{ users: number }> {
  const host = evaluateDemoSeedHost(input.url);
  if (!host.ok) throw new DemoTargetRefused(host.message);
  const mode = allowedMode(host.mode);
  const catalog = input.dataset.households[0];
  if (!catalog || input.dataset.households.length !== 1) {
    throw new DemoTargetRefused("A password can be set for one demo tenant.");
  }
  const emails = input.dataset.users.map((user) => user.email.toLowerCase());
  if (emails.length === 0) {
    throw new DemoTargetRefused("This demo tenant has no catalog logins.");
  }

  let updated = 0;
  await withDbConnectionRetry(
    async () => {
      const pool = getOrCreatePool(input.url, {});
      const db = createCaptainDb(pool);
      await db.transaction(async (tx) => {
        await applyTenantTransactionGuards(tx);
        await assertDemoSeedDatabase(tx, mode);
        const realBefore = await readRealTenantFingerprint(tx);

        const [row] = await tx
          .select({
            id: households.id,
            isDemo: households.isDemo,
            ownerId: households.ownerId,
            ownerEmail: users.email,
          })
          .from(households)
          .innerJoin(users, eq(users.id, households.ownerId))
          .where(eq(households.id, input.householdId))
          .limit(1);
        if (!row) {
          throw new DemoTargetRefused("Household is not a demo tenant.");
        }

        const memberRows = await tx
          .select({ email: users.email, id: users.id })
          .from(householdMembers)
          .innerJoin(users, eq(users.id, householdMembers.userId))
          .where(eq(householdMembers.householdId, row.id));

        assertDemoHouseholdForAction({
          isDemo: row.isDemo,
          ownerEmail: row.ownerEmail,
          memberEmails: memberRows.map((member) => member.email),
        });

        const byEmail = new Map(
          memberRows.map((member) => [member.email.toLowerCase(), member.id]),
        );
        byEmail.set(row.ownerEmail.toLowerCase(), row.ownerId);
        const ids: string[] = [];
        for (const email of emails) {
          const id = byEmail.get(email);
          if (!id) {
            throw new DemoTargetRefused(
              "A catalog login is missing. Reset the tenant, then set the password.",
            );
          }
          ids.push(id);
        }

        const written = await tx
          .update(demoTable(users))
          .set({ passwordHash: input.passwordHash })
          .where(
            and(
              inArray(users.id, ids),
              sql`lower(${users.email}) ~* ${DEMO_TENANT_EMAIL_PATTERN}`,
            ),
          )
          .returning({ id: users.id });
        if (written.length !== emails.length) {
          throw new DemoTargetRefused(
            "Refusing the password: a catalog login did not match.",
          );
        }

        await tx.insert(demoTable(auditLog)).values(
          buildDemoTenantAuditRows({
            actorUserId: input.actorUserId,
            action: "ops.tenant_demo_password_set",
            scope: "password",
            mode: "updated",
            households: [
              {
                householdId: row.id,
                email: catalog.ownerEmail,
                planId: catalog.planId,
                key: catalog.id,
              },
            ],
            createdAt: new Date(),
          }),
        );

        assertRealTenantFingerprintUnchanged(
          realBefore,
          await readRealTenantFingerprint(tx),
        );
        updated = written.length;
      });
    },
    {
      label: "updateDemoTenantPassword",
      onRetry: () => invalidatePoolForConnectionString(input.url),
    },
  );
  return { users: updated };
}
