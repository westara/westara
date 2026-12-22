import "server-only";

import { eq, inArray, or, sql } from "drizzle-orm";

import { buildDemoDataset } from "@/fixtures/demo/build-dataset";
import { sliceDemoDataset } from "@/fixtures/demo/slice";
import type {
  DemoDataset,
  DemoHouseholdId,
  DemoTotpState,
} from "@/fixtures/demo/types";
import { getPasswordPolicyError, hashPassword } from "@/lib/auth/password";
import { encryptIntegrationSecret } from "@/lib/crypto/integration-secrets-core";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households } from "@/lib/db/domain-schema";
import {
  assertDemoHouseholdForAction,
  DemoTargetRefused,
  resolveDemoSeedTarget,
} from "@/lib/demo/demo-seed-guard-shared";
import {
  type DemoTenantAction,
  type DemoTenantSignIn,
  demoPlanLabel,
} from "@/lib/demo/demo-tenant-ops-shared";
import { updateDemoTenantPassword } from "@/lib/demo/set-demo-tenant-password";
import { writeDemoDataset } from "@/lib/demo/write-demo-dataset";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";

export class DemoSeedSecretsError extends Error {
  readonly status = 503;

  constructor(message: string) {
    super(message);
    this.name = "DemoSeedSecretsError";
  }
}

export type DemoTenantListRow = {
  key: DemoHouseholdId;
  planLabel: string;
  email: string;
  present: boolean;
  blocked: boolean;
  lastResetAt: string | null;
  /** Set when a household row exists, including a blocked non-demo match. */
  householdId: string | null;
  /** Owner first, then other catalog logins. Same password for every login. */
  signIns: DemoTenantSignIn[];
  totp: DemoTotpState;
};

type LoadedHousehold = {
  id: string;
  isDemo: boolean;
  ownerEmail: string;
  demoResetAt: Date | null;
  memberEmails: string[];
};

async function loadKnownHouseholds(
  dataset: DemoDataset,
): Promise<LoadedHousehold[]> {
  const ids = dataset.households.map((row) => row.householdUuid);
  const emails = dataset.households.map((row) => row.ownerEmail.toLowerCase());
  return withServiceDb(async (db) => {
    const emailMatch = or(
      ...emails.map((email) => sql`lower(${users.email}) = ${email}`),
    );
    const rows = await db
      .select({
        id: households.id,
        isDemo: households.isDemo,
        ownerEmail: users.email,
        demoResetAt: households.demoResetAt,
      })
      .from(households)
      .innerJoin(users, eq(users.id, households.ownerId))
      .where(or(inArray(households.id, ids), emailMatch));
    if (rows.length === 0) return [];
    const memberRows = await db
      .select({
        householdId: householdMembers.householdId,
        email: users.email,
      })
      .from(householdMembers)
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .where(
        inArray(
          householdMembers.householdId,
          rows.map((row) => row.id),
        ),
      );
    const members = new Map<string, string[]>();
    for (const row of memberRows) {
      const list = members.get(row.householdId) ?? [];
      list.push(row.email);
      members.set(row.householdId, list);
    }
    return rows.map((row) => ({
      ...row,
      memberEmails: members.get(row.id) ?? [],
    }));
  });
}

function matchHousehold(
  dataset: DemoDataset,
  key: DemoHouseholdId,
  loaded: readonly LoadedHousehold[],
): LoadedHousehold | null {
  const household = dataset.households.find((row) => row.id === key);
  if (!household) return null;
  return (
    loaded.find(
      (row) =>
        row.id === household.householdUuid ||
        row.ownerEmail.toLowerCase() === household.ownerEmail.toLowerCase(),
    ) ?? null
  );
}

function assertPasswordAccepted(
  dataset: DemoDataset,
  password: string,
  source: "env" | "typed",
): void {
  for (const user of dataset.users) {
    const reason = getPasswordPolicyError(password, { email: user.email });
    if (!reason) continue;
    throw new DemoSeedSecretsError(
      source === "env"
        ? "DEMO_SEED_PASSWORD is missing or does not pass the product password policy."
        : reason,
    );
  }
}

async function credentialsFor(
  dataset: DemoDataset,
  passwordOverride?: string,
): Promise<{
  passwordHash: string;
  totpSecretEnc: string | null;
}> {
  const typed = passwordOverride !== undefined;
  const password = typed
    ? passwordOverride
    : (process.env.DEMO_SEED_PASSWORD ?? "");
  assertPasswordAccepted(dataset, password, typed ? "typed" : "env");
  let totpSecretEnc: string | null = null;
  if (dataset.users.some((user) => user.totp !== "off")) {
    const totp = process.env.DEMO_SEED_TOTP_SECRET?.trim() ?? "";
    if (!totp) {
      throw new DemoSeedSecretsError(
        "DEMO_SEED_TOTP_SECRET is required when a demo user has 2FA.",
      );
    }
    totpSecretEnc = encryptIntegrationSecret(totp);
    if (!totpSecretEnc?.startsWith("enc:v1:")) {
      throw new DemoSeedSecretsError(
        "INTEGRATION_SECRETS_KEY must be set so the TOTP secret is encrypted.",
      );
    }
  }
  return { passwordHash: await hashPassword(password), totpSecretEnc };
}

export async function listDemoTenants(): Promise<DemoTenantListRow[]> {
  const dataset = buildDemoDataset();
  const loaded = await loadKnownHouseholds(dataset);
  return dataset.households.map((household) => {
    const found = matchHousehold(dataset, household.id, loaded);
    const blocked = Boolean(found && !found.isDemo);
    const signIns = dataset.users
      .filter((user) => user.householdId === household.id)
      .map((user) => ({
        email: user.email,
        role: user.role,
        totp: user.totp,
      }));
    const owner = signIns.find((user) => user.role === "owner");
    return {
      key: household.id,
      planLabel: demoPlanLabel(household.planId, household.id),
      email: household.ownerEmail,
      present: Boolean(found?.isDemo),
      blocked,
      lastResetAt: found?.demoResetAt ? found.demoResetAt.toISOString() : null,
      householdId: found?.id ?? null,
      signIns,
      totp: owner?.totp ?? "off",
    };
  });
}

function requireDemoSeedUrl(): string {
  const target = resolveDemoSeedTarget(process.env);
  if (!target.ok) throw new DemoTargetRefused(target.message);
  return target.url;
}

export async function applyDemoTenantAction(input: {
  actorUserId: string;
  action: DemoTenantAction;
}): Promise<{ users: number }> {
  const dataset = buildDemoDataset();
  const loaded = await loadKnownHouseholds(dataset);

  if (input.action.action === "set-password") {
    const key = input.action.householdKey;
    const slice = sliceDemoDataset(dataset, [key]);
    const found = matchHousehold(dataset, key, loaded);
    if (found) {
      assertDemoHouseholdForAction({
        isDemo: found.isDemo,
        ownerEmail: found.ownerEmail,
        memberEmails: found.memberEmails,
      });
      assertPasswordAccepted(slice, input.action.password, "typed");
      return updateDemoTenantPassword({
        url: requireDemoSeedUrl(),
        dataset: slice,
        householdId: found.id,
        passwordHash: await hashPassword(input.action.password),
        actorUserId: input.actorUserId,
      });
    }
    const creds = await credentialsFor(slice, input.action.password);
    return writeDemoDataset(slice, {
      url: requireDemoSeedUrl(),
      ...creds,
      audit: {
        actorUserId: input.actorUserId,
        action: "ops.tenant_demo_password_set",
        scope: "password",
        mode: "created",
      },
    });
  }

  if (input.action.action === "reset-one") {
    const key = input.action.householdKey;
    const found = matchHousehold(dataset, key, loaded);
    if (found) {
      assertDemoHouseholdForAction({
        isDemo: found.isDemo,
        ownerEmail: found.ownerEmail,
        memberEmails: found.memberEmails,
      });
    }
    const slice = sliceDemoDataset(dataset, [key]);
    const creds = await credentialsFor(slice);
    return writeDemoDataset(slice, {
      url: requireDemoSeedUrl(),
      ...creds,
      audit: {
        actorUserId: input.actorUserId,
        action: "ops.tenant_demo_reset",
        scope: "one",
      },
    });
  }

  if (input.action.action === "reset-all") {
    for (const household of dataset.households) {
      const found = matchHousehold(dataset, household.id, loaded);
      if (!found) continue;
      assertDemoHouseholdForAction({
        isDemo: found.isDemo,
        ownerEmail: found.ownerEmail,
        memberEmails: found.memberEmails,
      });
    }
    const creds = await credentialsFor(dataset);
    return writeDemoDataset(dataset, {
      url: requireDemoSeedUrl(),
      ...creds,
      audit: {
        actorUserId: input.actorUserId,
        action: "ops.tenant_demo_reset",
        scope: "all",
      },
    });
  }

  const missing: DemoHouseholdId[] = [];
  for (const household of dataset.households) {
    const found = matchHousehold(dataset, household.id, loaded);
    if (!found) {
      missing.push(household.id);
      continue;
    }
    assertDemoHouseholdForAction({
      isDemo: found.isDemo,
      ownerEmail: found.ownerEmail,
      memberEmails: found.memberEmails,
    });
  }
  if (missing.length === 0) {
    await recordOperatorAudit({
      actorUserId: input.actorUserId,
      action: "ops.tenant_demo_created",
      metadata: { scope: "missing", created: 0 },
    });
    return { users: 0 };
  }
  const slice = sliceDemoDataset(dataset, missing);
  const creds = await credentialsFor(slice);
  return writeDemoDataset(slice, {
    url: requireDemoSeedUrl(),
    ...creds,
    audit: {
      actorUserId: input.actorUserId,
      action: "ops.tenant_demo_created",
      scope: "missing",
    },
  });
}

export function demoActionErrorStatus(err: unknown): number | null {
  if (err instanceof DemoTargetRefused) return err.status;
  if (err instanceof DemoSeedSecretsError) return err.status;
  return null;
}
