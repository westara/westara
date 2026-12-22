import type {
  DemoHouseholdId,
  DemoRole,
  DemoTotpState,
} from "@/fixtures/demo/types";
import { DEMO_HOUSEHOLD_IDS } from "@/fixtures/demo/types";
import {
  DemoTargetRefused,
  resolveDemoSeedTarget,
} from "@/lib/demo/demo-seed-guard-shared";

export const DEMO_CREATE_CONFIRM = "CREATE DEMO";
export const DEMO_RESET_CONFIRM = "RESET DEMO";
export const DEMO_PASSWORD_CONFIRM = "SET PASSWORD";

export type DemoTenantActionName =
  | "ops.tenant_demo_created"
  | "ops.tenant_demo_reset"
  | "ops.tenant_demo_password_set";

export type DemoTenantAction =
  | { action: "create-missing" }
  | { action: "reset-all" }
  | { action: "reset-one"; householdKey: DemoHouseholdId }
  | {
      action: "set-password";
      householdKey: DemoHouseholdId;
      password: string;
    };

const HOUSEHOLD_KEYS = new Set<string>(DEMO_HOUSEHOLD_IDS);

export function isDemoHouseholdKey(value: string): value is DemoHouseholdId {
  return HOUSEHOLD_KEYS.has(value);
}

/** Rejects anything that is not a catalog demo household, including a real id. */
export function parseDemoTenantAction(body: unknown): DemoTenantAction {
  if (!body || typeof body !== "object") {
    throw new DemoTargetRefused("Missing action.", 400);
  }
  const record = body as {
    action?: unknown;
    confirm?: unknown;
    householdKey?: unknown;
    password?: unknown;
  };
  const confirm = typeof record.confirm === "string" ? record.confirm : "";
  if (record.action === "create-missing") {
    if (record.householdKey != null && record.householdKey !== "") {
      throw new DemoTargetRefused(
        "Create missing does not take an existing household.",
        400,
      );
    }
    if (confirm !== DEMO_CREATE_CONFIRM) {
      throw new DemoTargetRefused(
        `Type ${DEMO_CREATE_CONFIRM} to confirm.`,
        400,
      );
    }
    return { action: "create-missing" };
  }
  if (record.action === "set-password") {
    if (confirm !== DEMO_PASSWORD_CONFIRM) {
      throw new DemoTargetRefused(
        `Type ${DEMO_PASSWORD_CONFIRM} to confirm.`,
        400,
      );
    }
    if (
      typeof record.householdKey !== "string" ||
      !isDemoHouseholdKey(record.householdKey)
    ) {
      throw new DemoTargetRefused(
        "A password can be set only for a demo tenant in the catalog.",
        400,
      );
    }
    if (typeof record.password !== "string" || record.password.length > 128) {
      throw new DemoTargetRefused(
        "Enter a password of at most 128 characters.",
        400,
      );
    }
    return {
      action: "set-password",
      householdKey: record.householdKey,
      password: record.password,
    };
  }
  if (confirm !== DEMO_RESET_CONFIRM) {
    throw new DemoTargetRefused(`Type ${DEMO_RESET_CONFIRM} to confirm.`, 400);
  }
  if (record.action === "reset-all") {
    if (record.householdKey != null && record.householdKey !== "") {
      throw new DemoTargetRefused(
        "Reset all does not take one household.",
        400,
      );
    }
    return { action: "reset-all" };
  }
  if (record.action === "reset-one") {
    if (
      typeof record.householdKey !== "string" ||
      !isDemoHouseholdKey(record.householdKey)
    ) {
      throw new DemoTargetRefused(
        "Reset only works for a demo tenant in the catalog.",
        400,
      );
    }
    return { action: "reset-one", householdKey: record.householdKey };
  }
  throw new DemoTargetRefused("Unknown demo tenant action.", 400);
}

export type DemoTenantSignIn = {
  email: string;
  role: DemoRole;
  totp: DemoTotpState;
};

export type DemoTenantWriteMode = "local" | "e2e" | "refused";

export type DemoTenantPosture = {
  writes: DemoTenantWriteMode;
  passwordSet: boolean;
  totpSet: boolean;
};

/** Whether this process may write demo tenants. Never includes a URL or secret. */
export function demoTenantPosture(env: {
  DATABASE_SERVICE_URL?: string;
  DATABASE_URL_UNPOOLED?: string;
  DATABASE_URL?: string;
  DEMO_SEED_PASSWORD?: string;
  DEMO_SEED_TOTP_SECRET?: string;
}): DemoTenantPosture {
  const target = resolveDemoSeedTarget(env);
  return {
    writes: target.ok ? target.mode : "refused",
    passwordSet: Boolean(env.DEMO_SEED_PASSWORD?.trim()),
    totpSet: Boolean(env.DEMO_SEED_TOTP_SECRET?.trim()),
  };
}

/**
 * One finding, or null when the list is the job.
 * A refused production host is not a finding. Missing secrets are, and only
 * on a host that is allowed to write.
 */
export function demoTenantFinding(input: {
  writes: DemoTenantWriteMode;
  passwordSet: boolean;
  totpSet: boolean;
  blocked: boolean;
}): string | null {
  if (input.blocked) {
    return "A catalog login belongs to a household that is not marked demo. Reset stays off.";
  }
  if (input.writes === "refused") return null;
  if (!input.passwordSet) {
    return "DEMO_SEED_PASSWORD is not set. Create missing and Reset will fail.";
  }
  if (!input.totpSet) {
    return "DEMO_SEED_TOTP_SECRET is not set. Solo paid and Solo trial need it to sign in or to be reset.";
  }
  return null;
}

export function demoPlanLabel(planId: string, key: DemoHouseholdId): string {
  if (key === "solo-trial") return "Solo · trial";
  if (key === "solo-canceled") return "Free · canceled";
  if (key === "edge-ai-off") return "Family · AI off";
  if (key === "family") return "Family · 6 seats";
  if (planId === "saas_family") return "Family";
  if (planId === "saas_pro") return "Solo";
  return "Free";
}

export function buildDemoTenantAuditRows(input: {
  actorUserId: string;
  action: DemoTenantActionName;
  scope: "missing" | "one" | "all" | "password";
  /** Set when a row password replaces the shared environment password. */
  mode?: "created" | "updated";
  households: readonly {
    householdId: string;
    email: string;
    planId: string;
    key: DemoHouseholdId;
  }[];
  createdAt: Date;
}): {
  userId: string;
  action: DemoTenantActionName;
  entityType: "household";
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}[] {
  return input.households.map((row) => ({
    userId: input.actorUserId,
    action: input.action,
    entityType: "household" as const,
    entityId: row.householdId,
    metadata: {
      scope: input.scope,
      email: row.email,
      planId: row.planId,
      householdKey: row.key,
      ...(input.mode ? { mode: input.mode } : {}),
    },
    createdAt: input.createdAt,
  }));
}
