import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildDemoDataset } from "@/fixtures/demo/build-dataset";
import { sliceDemoDataset } from "@/fixtures/demo/slice";
import {
  assertDemoHouseholdForAction,
  DEMO_WRITER_TABLES,
} from "@/lib/demo/demo-seed-guard-shared";
import {
  buildDemoTenantAuditRows,
  demoTenantFinding,
  demoTenantPosture,
  parseDemoTenantAction,
} from "@/lib/demo/demo-tenant-ops-shared";

describe("demo tenant posture", () => {
  const local = "postgres://u:p@localhost:5432/westara";
  const secret = "demo-password-must-not-leak";

  it("reports write mode and whether secrets exist, without the values", () => {
    const posture = demoTenantPosture({
      DATABASE_URL: local,
      DEMO_SEED_PASSWORD: secret,
      DEMO_SEED_TOTP_SECRET: "  ",
    });
    expect(posture).toEqual({
      writes: "local",
      passwordSet: true,
      totpSet: false,
    });
    expect(JSON.stringify(posture)).not.toContain(secret);
    expect(JSON.stringify(posture)).not.toContain("localhost");
  });

  it("refuses production without naming the host", () => {
    const posture = demoTenantPosture({
      DATABASE_URL:
        "postgres://captain_app:secret@ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech/neondb",
      DEMO_SEED_PASSWORD: secret,
    });
    expect(posture.writes).toBe("refused");
    expect(JSON.stringify(posture)).not.toContain("ep-misty");
    expect(JSON.stringify(posture)).not.toContain(secret);
  });

  it("warns only when a write would fail for a missing secret or a blocked household", () => {
    expect(
      demoTenantFinding({
        writes: "refused",
        passwordSet: false,
        totpSet: false,
        blocked: false,
      }),
    ).toBeNull();
    expect(
      demoTenantFinding({
        writes: "local",
        passwordSet: false,
        totpSet: true,
        blocked: false,
      }),
    ).toMatch(/DEMO_SEED_PASSWORD/);
    expect(
      demoTenantFinding({
        writes: "e2e",
        passwordSet: true,
        totpSet: false,
        blocked: false,
      }),
    ).toMatch(/DEMO_SEED_TOTP_SECRET/);
    expect(
      demoTenantFinding({
        writes: "local",
        passwordSet: true,
        totpSet: true,
        blocked: true,
      }),
    ).toMatch(/not marked demo/);
    expect(
      demoTenantFinding({
        writes: "local",
        passwordSet: true,
        totpSet: true,
        blocked: false,
      }),
    ).toBeNull();
  });
});

describe("demo tenant ops actions", () => {
  it("rejects a real household id and a missing confirm", () => {
    expect(() =>
      parseDemoTenantAction({
        action: "reset-one",
        householdKey: "6f0e8c2a-1b2c-4d3e-8f90-123456789abc",
        confirm: "RESET DEMO",
      }),
    ).toThrow(/catalog/);
    expect(() =>
      parseDemoTenantAction({
        action: "create-missing",
        householdKey: "family",
        confirm: "CREATE DEMO",
      }),
    ).toThrow(/does not take an existing household/);
    expect(() =>
      parseDemoTenantAction({
        action: "reset-one",
        householdKey: "family",
        confirm: "yes",
      }),
    ).toThrow(/RESET DEMO/);
    expect(
      parseDemoTenantAction({
        action: "reset-one",
        householdKey: "family",
        confirm: "RESET DEMO",
      }),
    ).toEqual({ action: "reset-one", householdKey: "family" });
  });

  it("accepts a catalog password and does not echo it in a refusal", () => {
    const secret = "not-the-stored-password";
    expect(
      parseDemoTenantAction({
        action: "set-password",
        householdKey: "family",
        confirm: "SET PASSWORD",
        password: secret,
      }),
    ).toEqual({
      action: "set-password",
      householdKey: "family",
      password: secret,
    });
    expect(() =>
      parseDemoTenantAction({
        action: "set-password",
        householdKey: "family",
        confirm: "RESET DEMO",
        password: secret,
      }),
    ).toThrow(/SET PASSWORD/);
    try {
      parseDemoTenantAction({
        action: "set-password",
        householdKey: "not-a-catalog",
        confirm: "SET PASSWORD",
        password: secret,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it("rejects a non-demo household before any write", () => {
    expect(() => assertDemoHouseholdForAction(null)).toThrow(/not a demo/);
    expect(() =>
      assertDemoHouseholdForAction({
        isDemo: false,
        ownerEmail: "demo-family@example.com",
        memberEmails: ["demo-family@example.com"],
      }),
    ).toThrow(/not marked demo/);
    expect(() =>
      assertDemoHouseholdForAction({
        isDemo: true,
        ownerEmail: "person@example.net",
        memberEmails: ["person@example.net"],
      }),
    ).toThrow(/not a demo email/);
  });

  it("writes an audit row with actor, household, and email", () => {
    const createdAt = new Date("2026-10-03T12:00:00.000Z");
    const rows = buildDemoTenantAuditRows({
      actorUserId: "staff-1",
      action: "ops.tenant_demo_reset",
      scope: "one",
      households: [
        {
          householdId: "11111111-1111-4111-8111-111111111111",
          email: "demo-family@example.com",
          planId: "saas_family",
          key: "family",
        },
      ],
      createdAt,
    });
    expect(rows).toEqual([
      {
        userId: "staff-1",
        action: "ops.tenant_demo_reset",
        entityType: "household",
        entityId: "11111111-1111-4111-8111-111111111111",
        metadata: {
          scope: "one",
          email: "demo-family@example.com",
          planId: "saas_family",
          householdKey: "family",
        },
        createdAt,
      },
    ]);
  });

  it("slices one household and leaves price_cache out of the writer", () => {
    const dataset = buildDemoDataset();
    const family = sliceDemoDataset(dataset, ["family"]);
    expect(family.households.map((row) => row.id)).toEqual(["family"]);
    expect(family.users.every((row) => row.householdId === "family")).toBe(
      true,
    );
    expect(family.users.length).toBe(6);
    expect(DEMO_WRITER_TABLES).not.toContain("price_cache");
    const source = readFileSync(
      new URL("./write-demo-dataset.ts", import.meta.url),
      "utf8",
    );
    expect(source).not.toContain("price_cache");
    expect(source).toContain("isDemo: true");
    expect(source).toContain("buildDemoTenantAuditRows");
    const ops = readFileSync(
      new URL("./demo-tenant-ops.ts", import.meta.url),
      "utf8",
    );
    expect(ops).toContain("ops.tenant_demo_reset");
    expect(ops).toContain("ops.tenant_demo_created");
    expect(ops).toContain("ops.tenant_demo_password_set");
    expect(ops).toContain("assertDemoHouseholdForAction");
    const passwordUpdate = readFileSync(
      new URL("./set-demo-tenant-password.ts", import.meta.url),
      "utf8",
    );
    expect(passwordUpdate).toContain("passwordHash");
    expect(passwordUpdate).not.toContain("DEMO_SEED_PASSWORD");
    expect(passwordUpdate).toContain("assertDemoHouseholdForAction");
    const route = readFileSync(
      new URL("../../app/api/ops/demo-tenants/route.ts", import.meta.url),
      "utf8",
    );
    expect(route).toContain("parseDemoTenantAction");
    expect(route).toContain("requireSuperAdminApiAccess");
  });
});
