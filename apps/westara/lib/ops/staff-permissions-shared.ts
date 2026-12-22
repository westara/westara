import {
  isStaffRole,
  STAFF_ROLES,
  type StaffRole,
} from "@/lib/ops/staff-roles-shared";

/** Fine-grained ops capabilities checked in API routes and pages. */
export const OPS_PERMISSIONS = [
  "ops:access",
  "tenant:search",
  "tenant:view",
  /** Permanent household / owner wipe — super_admin only. */
  "tenant:delete",
  "billing:comped",
  "billing:manage_gtm",
  "billing:publish_gtm",
  "platform:ai_usage",
  "platform:health",
  "feedback:view",
  "feedback:manage",
  /** In-app "Hilfe & Kontakt" tickets. Shows the requester's name and e-mail. */
  "support:view",
  /** § 312k / § 356a declaration queue. */
  "contracts:view",
  "contracts:manage",
  "audit:view",
  "staff:manage",
] as const;

export type OpsPermission = (typeof OPS_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<StaffRole, readonly OpsPermission[]> = {
  support: [
    "ops:access",
    "tenant:search",
    "tenant:view",
    "feedback:view",
    "feedback:manage",
    "support:view",
    "contracts:view",
    "contracts:manage",
    "audit:view",
  ],
  billing: [
    "ops:access",
    "tenant:search",
    "tenant:view",
    "billing:comped",
    "billing:manage_gtm",
    "contracts:view",
    "contracts:manage",
    "audit:view",
  ],
  platform: [
    "ops:access",
    "tenant:search",
    "tenant:view",
    "platform:ai_usage",
    "platform:health",
    "feedback:view",
    "audit:view",
  ],
  super_admin: OPS_PERMISSIONS,
};

export function permissionsForRoles(
  roles: Iterable<StaffRole>,
): Set<OpsPermission> {
  const granted = new Set<OpsPermission>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role]) {
      granted.add(permission);
    }
  }
  return granted;
}

export function roleGrantsPermission(
  role: StaffRole,
  permission: OpsPermission,
): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasOpsPermission(
  roles: Iterable<StaffRole>,
  permission: OpsPermission,
): boolean {
  return permissionsForRoles(roles).has(permission);
}

export function staffRolesWithPermission(
  permission: OpsPermission,
): StaffRole[] {
  return STAFF_ROLES.filter((role) => roleGrantsPermission(role, permission));
}

export function normalizeStaffRoles(raw: Iterable<string>): StaffRole[] {
  const seen = new Set<StaffRole>();
  for (const value of raw) {
    if (isStaffRole(value)) {
      seen.add(value);
    }
  }
  return STAFF_ROLES.filter((role) => seen.has(role));
}
