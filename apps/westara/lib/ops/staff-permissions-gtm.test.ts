import { describe, expect, it } from "vitest";

import {
  hasOpsPermission,
  permissionsForRoles,
} from "@/lib/ops/staff-permissions-shared";

/**
 * Publish dual-control: billing drafts, only super_admin publishes.
 * Guards the GTM money-path permission contract used by API routes.
 */
describe("GTM staff permissions", () => {
  it("billing can manage drafts but not publish", () => {
    expect(hasOpsPermission(["billing"], "billing:manage_gtm")).toBe(true);
    expect(hasOpsPermission(["billing"], "billing:publish_gtm")).toBe(false);
    expect(hasOpsPermission(["billing"], "billing:comped")).toBe(true);
  });

  it("super_admin can manage and publish", () => {
    const granted = permissionsForRoles(["super_admin"]);
    expect(granted.has("billing:manage_gtm")).toBe(true);
    expect(granted.has("billing:publish_gtm")).toBe(true);
  });

  it("support cannot touch GTM or comped", () => {
    expect(hasOpsPermission(["support"], "billing:manage_gtm")).toBe(false);
    expect(hasOpsPermission(["support"], "billing:publish_gtm")).toBe(false);
    expect(hasOpsPermission(["support"], "billing:comped")).toBe(false);
  });
});
