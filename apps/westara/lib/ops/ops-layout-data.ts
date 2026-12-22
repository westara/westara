import "server-only";

import { getCaptainDisplayIdentity } from "@/lib/captain/profile";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";

export type OpsLayoutData = {
  userId: string;
  userEmail: string | null;
  permissions: OpsPermission[];
};

export async function loadOpsLayoutData(): Promise<OpsLayoutData> {
  const { requireOpsPageAccess } = await import("@/lib/ops/saas-ops-guard");
  const access = await requireOpsPageAccess("ops:access");
  const identity = await getCaptainDisplayIdentity(access.userId);

  return {
    userId: access.userId,
    userEmail: identity?.email ?? null,
    permissions: access.permissions,
  };
}
