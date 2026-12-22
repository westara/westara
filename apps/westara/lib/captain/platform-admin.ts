import "server-only";

import { staffHasPermission } from "@/lib/ops/staff-roles";

/** @deprecated Prefer staffHasPermission(userId, "billing:comped") */
export async function isPlatformAdmin(userId: string): Promise<boolean> {
  return staffHasPermission(userId, "billing:comped");
}
