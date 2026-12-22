import { describe, expect, it } from "vitest";

import {
  hasOpsPermission,
  permissionsForRoles,
  roleGrantsPermission,
  staffRolesWithPermission,
} from "@/lib/ops/staff-permissions-shared";

describe("staff permissions", () => {
  it("super_admin grants all permissions", () => {
    const granted = permissionsForRoles(["super_admin"]);
    expect(granted.has("billing:comped")).toBe(true);
    expect(granted.has("platform:ai_usage")).toBe(true);
    expect(granted.has("tenant:search")).toBe(true);
    expect(granted.has("tenant:delete")).toBe(true);
    expect(granted.has("staff:manage")).toBe(true);
  });

  it("support can search tenants but not grant comped or delete tenants", () => {
    expect(hasOpsPermission(["support"], "tenant:search")).toBe(true);
    expect(hasOpsPermission(["support"], "billing:comped")).toBe(false);
    expect(hasOpsPermission(["support"], "tenant:delete")).toBe(false);
  });

  it("only super_admin can permanently delete tenants", () => {
    expect(hasOpsPermission(["platform"], "tenant:delete")).toBe(false);
    expect(hasOpsPermission(["billing"], "tenant:delete")).toBe(false);
    expect(hasOpsPermission(["super_admin"], "tenant:delete")).toBe(true);
  });

  it("billing can manage comped plans and draft GTM", () => {
    expect(roleGrantsPermission("billing", "billing:comped")).toBe(true);
    expect(roleGrantsPermission("billing", "billing:manage_gtm")).toBe(true);
    expect(roleGrantsPermission("billing", "billing:publish_gtm")).toBe(false);
    expect(hasOpsPermission(["billing"], "platform:ai_usage")).toBe(false);
  });

  it("super_admin can publish GTM offers and campaigns", () => {
    expect(hasOpsPermission(["super_admin"], "billing:publish_gtm")).toBe(true);
    expect(hasOpsPermission(["super_admin"], "billing:manage_gtm")).toBe(true);
  });

  it("platform can view AI usage", () => {
    expect(hasOpsPermission(["platform"], "platform:ai_usage")).toBe(true);
    expect(hasOpsPermission(["platform"], "billing:comped")).toBe(false);
  });

  it("support can view audit log scoped", () => {
    expect(hasOpsPermission(["support"], "audit:view")).toBe(true);
    expect(hasOpsPermission(["support"], "platform:health")).toBe(false);
  });

  it("feedback viewers are support, platform, and super_admin", () => {
    expect(staffRolesWithPermission("feedback:view")).toEqual([
      "support",
      "platform",
      "super_admin",
    ]);
  });

  it("support and platform can view feedback inbox", () => {
    expect(hasOpsPermission(["support"], "feedback:view")).toBe(true);
    expect(hasOpsPermission(["platform"], "feedback:view")).toBe(true);
    expect(hasOpsPermission(["billing"], "feedback:view")).toBe(false);
  });

  it("support can manage feedback triage; platform cannot", () => {
    expect(hasOpsPermission(["support"], "feedback:manage")).toBe(true);
    expect(hasOpsPermission(["platform"], "feedback:manage")).toBe(false);
    expect(hasOpsPermission(["super_admin"], "feedback:manage")).toBe(true);
  });
});
