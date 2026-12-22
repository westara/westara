import {
  hasOpsPermission,
  type OpsPermission,
} from "@/lib/ops/staff-permissions-shared";
import type { StaffRole } from "@/lib/ops/staff-roles-shared";

/**
 * Fallback home when a staff member lacks permission for a specific section.
 * Prefer the monitoring cockpit for anyone with ops access.
 */
const OPS_HOME_CANDIDATES: { permission: OpsPermission; href: string }[] = [
  { permission: "ops:access", href: "/ops" },
  { permission: "tenant:search", href: "/ops/search" },
  { permission: "billing:comped", href: "/ops/marketing" },
  { permission: "platform:health", href: "/ops" },
  { permission: "platform:ai_usage", href: "/ops/ai" },
  { permission: "audit:view", href: "/ops/audit" },
  { permission: "staff:manage", href: "/ops/staff" },
];

export function resolveOpsHomePath(roles: Iterable<StaffRole>): string {
  for (const candidate of OPS_HOME_CANDIDATES) {
    if (hasOpsPermission(roles, candidate.permission)) {
      return candidate.href;
    }
  }
  return "/bridge";
}
