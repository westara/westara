import "server-only";

import { staffHasPermission } from "@/lib/ops/staff-roles";

/** @deprecated Prefer staffHasPermission(userId, "platform:ai_usage") */
export async function isAiUsageAdmin(userId: string): Promise<boolean> {
  return staffHasPermission(userId, "platform:ai_usage");
}
